import crypto from 'node:crypto';
import { env, hasWhatsAppConfig } from '../../config/env';
import {
  MetaBusinessAsset,
  MetaBusinessConnection,
  MetaBusinessPortfolio,
  MetaIntegrationLog,
} from '../../database/models/meta-integration.model';
import { User } from '../../database/models/user.model';
import { ApiError } from '../../utils/api-error';
import { decryptSecret, encryptSecret } from './meta-crypto';
import { metaGraphClient } from './meta-graph.client';

const WORKSPACE_KEY = 'workspace';

export const REQUESTED_META_SCOPES = [
  'business_management',
  'whatsapp_business_management',
  'whatsapp_business_messaging',
] as const;

type OAuthStatePayload = {
  workspaceKey: string;
  actorId: string;
  nonce: string;
  exp: number;
};

type MetaPermissionRecord = {
  permission: string;
  status: 'granted' | 'declined' | 'expired';
};

type MetaBusinessRecord = {
  id: string;
  name: string;
  verification_status?: string;
  vertical?: string;
};

type MetaWabaRecord = {
  id: string;
  name?: string;
  currency?: string;
  timezone_id?: string;
};

type MetaPhoneNumberRecord = {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  code_verification_status?: string;
  status?: string;
};

function signState(payload: OAuthStatePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', env.JWT_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyState(state: string): OAuthStatePayload {
  const parts = state.split('.');
  if (parts.length !== 2) {
    throw new ApiError(400, 'Invalid Meta OAuth state parameter', 'INVALID_OAUTH_STATE');
  }
  const [encoded, sig] = parts;
  if (!encoded || !sig) {
    throw new ApiError(400, 'Invalid Meta OAuth state parameter', 'INVALID_OAUTH_STATE');
  }
  const expected = crypto.createHmac('sha256', env.JWT_SECRET).update(encoded).digest('base64url');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    throw new ApiError(400, 'Meta OAuth state signature mismatch', 'INVALID_OAUTH_STATE');
  }
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as OAuthStatePayload;
  if (!payload.exp || Date.now() > payload.exp) {
    throw new ApiError(400, 'Meta OAuth state has expired. Please try connecting again.', 'EXPIRED_OAUTH_STATE');
  }
  return payload;
}

function getRedirectUri(): string {
  return env.META_REDIRECT_URI || new URL('/api/v1/meta/auth/callback', env.APP_URL).toString();
}

function getAppSecret(): string {
  return env.META_APP_SECRET || env.WHATSAPP_APP_SECRET;
}

async function resolveActorEmail(actorId?: string): Promise<string> {
  if (!actorId) return '';
  const user = await User.findById(actorId).select('email').lean();
  return user?.email ?? '';
}

async function logMetaEvent(input: {
  eventType:
    | 'ACCOUNT_CONNECTED'
    | 'PORTFOLIO_SELECTED'
    | 'BUSINESS_INFO_RETRIEVED'
    | 'ASSETS_SYNCHRONIZED'
    | 'PERMISSIONS_VALIDATED'
    | 'TOKEN_EXPIRED_OR_REVOKED'
    | 'SYNC_FAILED'
    | 'ACCOUNT_DISCONNECTED';
  status: 'SUCCESS' | 'WARNING' | 'ERROR';
  description: string;
  errorDetails?: string;
  metadata?: Record<string, unknown>;
  actorId?: string;
}): Promise<void> {
  const actorEmail = await resolveActorEmail(input.actorId);
  await MetaIntegrationLog.create({
    workspaceKey: WORKSPACE_KEY,
    eventType: input.eventType,
    status: input.status,
    description: input.description,
    errorDetails: input.errorDetails ?? '',
    metadata: input.metadata ?? {},
    actorId: input.actorId,
    actorEmail,
  });
}

async function getActiveConnectionWithToken() {
  const connection = await MetaBusinessConnection.findOne({ workspaceKey: WORKSPACE_KEY });
  if (!connection || connection.status === 'DISCONNECTED' || !connection.encryptedAccessToken) {
    throw new ApiError(400, 'Meta Business account is not connected. Connect an account first.', 'META_NOT_CONNECTED');
  }
  const accessToken = decryptSecret(connection.encryptedAccessToken);
  return { connection, accessToken };
}

export class MetaBusinessService {
  getOAuthConfigStatus() {
    const oauthConfigured = Boolean(env.META_APP_ID && getAppSecret());
    return {
      oauthConfigured,
      metaAppIdConfigured: Boolean(env.META_APP_ID),
      metaAppSecretConfigured: Boolean(getAppSecret()),
      configIdConfigured: Boolean(env.META_CONFIG_ID),
      systemUserTokenConfigured: Boolean(env.WHATSAPP_ACCESS_TOKEN),
      graphApiVersion: env.META_GRAPH_API_VERSION,
      redirectUri: getRedirectUri(),
      requestedScopes: [...REQUESTED_META_SCOPES],
    };
  }

  getAuthUrl(actorId: string): { authUrl: string; redirectUri: string; scopes: string[] } {
    if (!env.META_APP_ID || !getAppSecret()) {
      throw new ApiError(
        503,
        'Meta OAuth is not configured. Set META_APP_ID and META_APP_SECRET (or WHATSAPP_APP_SECRET) in the backend environment.',
        'META_OAUTH_NOT_CONFIGURED',
      );
    }

    const state = signState({
      workspaceKey: WORKSPACE_KEY,
      actorId,
      nonce: crypto.randomBytes(16).toString('hex'),
      exp: Date.now() + 10 * 60 * 1000,
    });

    const redirectUri = getRedirectUri();
    const url = new URL(`https://www.facebook.com/${env.META_GRAPH_API_VERSION}/dialog/oauth`);
    url.searchParams.set('client_id', env.META_APP_ID);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    url.searchParams.set('response_type', 'code');
    if (env.META_CONFIG_ID) {
      url.searchParams.set('config_id', env.META_CONFIG_ID);
    } else {
      url.searchParams.set('scope', REQUESTED_META_SCOPES.join(','));
    }

    return {
      authUrl: url.toString(),
      redirectUri,
      scopes: [...REQUESTED_META_SCOPES],
    };
  }

  async handleOAuthCallback(code: string, state: string): Promise<{
    connected: boolean;
    metaUserName: string;
    portfolioCount: number;
  }> {
    const statePayload = verifyState(state);
    if (statePayload.workspaceKey !== WORKSPACE_KEY) {
      throw new ApiError(403, 'Workspace mismatch during Meta OAuth callback', 'WORKSPACE_MISMATCH');
    }

    const appSecret = getAppSecret();
    if (!env.META_APP_ID || !appSecret) {
      throw new ApiError(503, 'Meta OAuth credentials are not configured on the server', 'META_OAUTH_NOT_CONFIGURED');
    }

    const tokenUrl = metaGraphClient.buildUrl('/oauth/access_token', {
      client_id: env.META_APP_ID,
      redirect_uri: getRedirectUri(),
      client_secret: appSecret,
      code,
    });
    const tokenRes = await metaGraphClient.request<{ access_token?: string; token_type?: string; expires_in?: number }>(
      tokenUrl,
    );
    if (!tokenRes.access_token) {
      throw new ApiError(502, 'Meta did not return an access token', 'META_TOKEN_EXCHANGE_FAILED');
    }

    let accessToken = tokenRes.access_token;
    let expiresIn = tokenRes.expires_in;

    // Attempt exchange for a long-lived user token (non-fatal if already long-lived)
    try {
      const longLivedUrl = metaGraphClient.buildUrl('/oauth/access_token', {
        grant_type: 'fb_exchange_token',
        client_id: env.META_APP_ID,
        client_secret: appSecret,
        fb_exchange_token: accessToken,
      });
      const longLived = await metaGraphClient.request<{ access_token?: string; expires_in?: number }>(longLivedUrl);
      if (longLived.access_token) {
        accessToken = longLived.access_token;
        expiresIn = longLived.expires_in ?? expiresIn;
      }
    } catch {
      // Keep original token if long-lived exchange is not applicable
    }

    return this.persistAndInitializeConnection({
      accessToken,
      authMethod: 'OAUTH_FACEBOOK_LOGIN',
      tokenType: 'USER',
      expiresIn,
      actorId: statePayload.actorId,
    });
  }

  async connectSystemUserToken(actorId: string): Promise<{
    connected: boolean;
    metaUserName: string;
    portfolioCount: number;
  }> {
    if (!env.WHATSAPP_ACCESS_TOKEN) {
      throw new ApiError(
        503,
        'WHATSAPP_ACCESS_TOKEN is not configured in the backend environment.',
        'SYSTEM_TOKEN_NOT_CONFIGURED',
      );
    }

    return this.persistAndInitializeConnection({
      accessToken: env.WHATSAPP_ACCESS_TOKEN,
      authMethod: 'SYSTEM_USER_TOKEN',
      tokenType: 'SYSTEM_USER',
      actorId,
    });
  }

  private async persistAndInitializeConnection(input: {
    accessToken: string;
    authMethod: 'OAUTH_FACEBOOK_LOGIN' | 'SYSTEM_USER_TOKEN';
    tokenType: string;
    expiresIn?: number;
    actorId: string;
  }): Promise<{ connected: boolean; metaUserName: string; portfolioCount: number }> {
    const me = await metaGraphClient.get<{ id?: string; name?: string }>('/me', input.accessToken, {
      fields: 'id,name',
    });

    const { grantedScopes, declinedScopes } = await this.fetchPermissions(input.accessToken);

    const tokenExpiresAt =
      typeof input.expiresIn === 'number' && input.expiresIn > 0
        ? new Date(Date.now() + input.expiresIn * 1000)
        : undefined;

    await MetaBusinessConnection.findOneAndUpdate(
      { workspaceKey: WORKSPACE_KEY },
      {
        $set: {
          status: 'CONNECTED',
          authMethod: input.authMethod,
          encryptedAccessToken: encryptSecret(input.accessToken),
          tokenType: input.tokenType,
          tokenExpiresAt,
          tokenLastValidatedAt: new Date(),
          tokenValid: true,
          metaUserId: me.id ?? '',
          metaUserName: me.name ?? '',
          grantedScopes,
          declinedScopes,
          connectedBy: input.actorId,
          connectedAt: new Date(),
          disconnectedAt: null,
          lastSyncError: '',
        },
      },
      { upsert: true, new: true },
    );

    await logMetaEvent({
      eventType: 'ACCOUNT_CONNECTED',
      status: 'SUCCESS',
      description: `Connected Meta account${me.name ? ` (${me.name})` : ''} via ${
        input.authMethod === 'OAUTH_FACEBOOK_LOGIN' ? 'Facebook Login for Business' : 'System User Token'
      }.`,
      metadata: { authMethod: input.authMethod, grantedScopes },
      actorId: input.actorId,
    });

    await logMetaEvent({
      eventType: 'PERMISSIONS_VALIDATED',
      status: grantedScopes.includes('business_management') ? 'SUCCESS' : 'WARNING',
      description: `Validated Meta token permissions (${grantedScopes.length} granted).`,
      metadata: { grantedScopes, declinedScopes },
      actorId: input.actorId,
    });

    let portfolioCount = 0;
    if (grantedScopes.includes('business_management') || input.authMethod === 'SYSTEM_USER_TOKEN') {
      try {
        const portfolios = await this.syncBusinessPortfolios(input.actorId);
        portfolioCount = portfolios.length;
      } catch {
        // Non-fatal during initial connect; error is already logged
      }
    }

    return {
      connected: true,
      metaUserName: me.name ?? '',
      portfolioCount,
    };
  }

  private async fetchPermissions(
    accessToken: string,
  ): Promise<{ grantedScopes: string[]; declinedScopes: string[] }> {
    try {
      const perms = await metaGraphClient.getAllPages<MetaPermissionRecord>('/me/permissions', accessToken);
      const grantedScopes = perms.filter((p) => p.status === 'granted').map((p) => p.permission);
      const declinedScopes = perms.filter((p) => p.status !== 'granted').map((p) => p.permission);
      return { grantedScopes, declinedScopes };
    } catch {
      return { grantedScopes: [], declinedScopes: [] };
    }
  }

  async validatePermissions(actorId: string) {
    const { connection, accessToken } = await getActiveConnectionWithToken();
    try {
      const { grantedScopes, declinedScopes } = await this.fetchPermissions(accessToken);
      connection!.grantedScopes = grantedScopes;
      connection!.declinedScopes = declinedScopes;
      connection!.tokenValid = true;
      connection!.tokenLastValidatedAt = new Date();
      connection!.status = 'CONNECTED';
      await connection!.save();

      await logMetaEvent({
        eventType: 'PERMISSIONS_VALIDATED',
        status: grantedScopes.includes('business_management') ? 'SUCCESS' : 'WARNING',
        description: `Permission validation completed (${grantedScopes.length} granted).`,
        metadata: { grantedScopes, declinedScopes },
        actorId,
      });

      return this.getPermissionsMatrix();
    } catch (error) {
      await this.handleTokenOrSyncFailure(connection!, error, actorId, 'Permission validation failed');
      throw error;
    }
  }

  async syncBusinessPortfolios(actorId: string) {
    const { connection, accessToken } = await getActiveConnectionWithToken();
    try {
      let businesses: MetaBusinessRecord[];
      try {
        businesses = await metaGraphClient.getAllPages<MetaBusinessRecord>('/me/businesses', accessToken, {
          fields: 'id,name,verification_status,vertical',
        });
      } catch (err) {
        if (err instanceof ApiError && err.code === 'META_GRAPH_API_ERROR') {
          businesses = await metaGraphClient.getAllPages<MetaBusinessRecord>('/me/businesses', accessToken, {
            fields: 'id,name',
          });
        } else {
          throw err;
        }
      }

      const now = new Date();
      const activeIds = businesses.map((b) => b.id);

      for (const b of businesses) {
        await MetaBusinessPortfolio.findOneAndUpdate(
          { workspaceKey: WORKSPACE_KEY, businessId: b.id },
          {
            $set: {
              name: b.name,
              verificationStatus: b.verification_status ?? '',
              vertical: b.vertical ?? '',
              status: 'ACTIVE',
              lastSyncedAt: now,
              isSelected: connection!.selectedBusinessId === b.id,
            },
          },
          { upsert: true, new: true },
        );
      }

      if (activeIds.length > 0) {
        await MetaBusinessPortfolio.updateMany(
          { workspaceKey: WORKSPACE_KEY, businessId: { $nin: activeIds } },
          { $set: { status: 'REVOKED', isSelected: false } },
        );
      }

      connection!.lastSyncAt = now;
      connection!.lastSyncStatus = 'SUCCESS';
      connection!.lastSyncError = '';
      connection!.tokenValid = true;
      connection!.tokenLastValidatedAt = now;
      await connection!.save();

      await logMetaEvent({
        eventType: 'BUSINESS_INFO_RETRIEVED',
        status: 'SUCCESS',
        description: `Retrieved ${businesses.length} authorized business portfolio(s) from Meta Graph API.`,
        metadata: { count: businesses.length, businessIds: activeIds },
        actorId,
      });

      return MetaBusinessPortfolio.find({ workspaceKey: WORKSPACE_KEY, status: 'ACTIVE' })
        .sort({ isSelected: -1, name: 1 })
        .lean();
    } catch (error) {
      await this.handleTokenOrSyncFailure(connection!, error, actorId, 'Failed to retrieve business portfolios');
      throw error;
    }
  }

  async selectBusinessPortfolio(businessId: string, actorId: string) {
    const { connection, accessToken } = await getActiveConnectionWithToken();

    const portfolio = await MetaBusinessPortfolio.findOne({
      workspaceKey: WORKSPACE_KEY,
      businessId,
      status: 'ACTIVE',
    });
    if (!portfolio) {
      throw new ApiError(
        404,
        'Authorized business portfolio not found for this workspace. Sync portfolios first.',
        'PORTFOLIO_NOT_FOUND',
      );
    }

    try {
      const details = await metaGraphClient.get<MetaBusinessRecord>(`/${businessId}`, accessToken, {
        fields: 'id,name',
      });
      const resolvedName = details.name || portfolio.name;

      await MetaBusinessPortfolio.updateMany({ workspaceKey: WORKSPACE_KEY }, { $set: { isSelected: false } });
      await MetaBusinessPortfolio.updateOne(
        { _id: portfolio._id },
        { $set: { name: resolvedName, isSelected: true, lastSyncedAt: new Date() } },
      );

      connection!.selectedBusinessId = businessId;
      connection!.selectedBusinessName = resolvedName;
      await connection!.save();

      await logMetaEvent({
        eventType: 'PORTFOLIO_SELECTED',
        status: 'SUCCESS',
        description: `Selected business portfolio "${resolvedName}" (${businessId}) for this CRM workspace.`,
        metadata: { businessId, businessName: resolvedName },
        actorId,
      });

      // Automatically sync assets for the newly selected business portfolio
      let assetsSynced = 0;
      try {
        const assets = await this.syncBusinessAssets(actorId, businessId);
        assetsSynced = assets.length;
      } catch {
        // Asset sync failure is logged separately; portfolio selection still succeeded
      }

      return {
        businessId,
        businessName: resolvedName,
        assetsSynced,
      };
    } catch (error) {
      await this.handleTokenOrSyncFailure(connection!, error, actorId, `Failed to select business portfolio ${businessId}`);
      throw error;
    }
  }

  async syncBusinessAssets(actorId: string, requestedBusinessId?: string) {
    const { connection, accessToken } = await getActiveConnectionWithToken();
    const businessId = requestedBusinessId || connection!.selectedBusinessId;
    if (!businessId) {
      throw new ApiError(
        400,
        'No business portfolio is selected. Select a business portfolio before syncing assets.',
        'NO_PORTFOLIO_SELECTED',
      );
    }

    const authorizedPortfolio = await MetaBusinessPortfolio.findOne({
      workspaceKey: WORKSPACE_KEY,
      businessId,
      status: 'ACTIVE',
    }).lean();
    if (!authorizedPortfolio) {
      throw new ApiError(403, 'Business portfolio is not authorized for this workspace.', 'FORBIDDEN_PORTFOLIO');
    }

    try {
      const now = new Date();
      const warnings: string[] = [];

      let ownedWabas: MetaWabaRecord[] = [];
      let clientWabas: MetaWabaRecord[] = [];

      try {
        ownedWabas = await metaGraphClient.getAllPages<MetaWabaRecord>(
          `/${businessId}/owned_whatsapp_business_accounts`,
          accessToken,
          { fields: 'id,name,currency,timezone_id' },
        );
      } catch (err) {
        if (err instanceof ApiError && err.code === 'META_TOKEN_EXPIRED') throw err;
        warnings.push(`owned_whatsapp_business_accounts: ${err instanceof Error ? err.message : 'unavailable'}`);
      }

      try {
        clientWabas = await metaGraphClient.getAllPages<MetaWabaRecord>(
          `/${businessId}/client_whatsapp_business_accounts`,
          accessToken,
          { fields: 'id,name,currency,timezone_id' },
        );
      } catch (err) {
        if (err instanceof ApiError && err.code === 'META_TOKEN_EXPIRED') throw err;
        warnings.push(`client_whatsapp_business_accounts: ${err instanceof Error ? err.message : 'unavailable'}`);
      }

      const upsertedAssetKeys: Array<{ assetType: string; assetId: string }> = [];

      const persistWabas = async (wabas: MetaWabaRecord[], assetType: 'OWNED_WABA' | 'CLIENT_WABA') => {
        for (const waba of wabas) {
          await MetaBusinessAsset.findOneAndUpdate(
            { workspaceKey: WORKSPACE_KEY, assetType, assetId: waba.id },
            {
              $set: {
                businessId,
                parentAssetId: businessId,
                name: waba.name ?? `WABA ${waba.id}`,
                currency: waba.currency ?? '',
                timezoneId: waba.timezone_id ?? '',
                status: 'ACTIVE',
                lastSyncedAt: now,
              },
            },
            { upsert: true, new: true },
          );
          upsertedAssetKeys.push({ assetType, assetId: waba.id });

          try {
            const phones = await metaGraphClient.getAllPages<MetaPhoneNumberRecord>(
              `/${waba.id}/phone_numbers`,
              accessToken,
              { fields: 'id,display_phone_number,verified_name,quality_rating,code_verification_status,status' },
            );
            for (const phone of phones) {
              await MetaBusinessAsset.findOneAndUpdate(
                { workspaceKey: WORKSPACE_KEY, assetType: 'WHATSAPP_PHONE_NUMBER', assetId: phone.id },
                {
                  $set: {
                    businessId,
                    parentAssetId: waba.id,
                    name: phone.verified_name || phone.display_phone_number || phone.id,
                    displayPhoneNumber: phone.display_phone_number ?? '',
                    verifiedName: phone.verified_name ?? '',
                    qualityRating: phone.quality_rating ?? '',
                    codeVerificationStatus: phone.code_verification_status ?? '',
                    status: phone.status ?? 'CONNECTED',
                    lastSyncedAt: now,
                  },
                },
                { upsert: true, new: true },
              );
              upsertedAssetKeys.push({ assetType: 'WHATSAPP_PHONE_NUMBER', assetId: phone.id });
            }
          } catch (err) {
            if (err instanceof ApiError && err.code === 'META_TOKEN_EXPIRED') throw err;
            warnings.push(`WABA ${waba.id} phone_numbers: ${err instanceof Error ? err.message : 'unavailable'}`);
          }
        }
      };

      await persistWabas(ownedWabas, 'OWNED_WABA');
      await persistWabas(clientWabas, 'CLIENT_WABA');

      // Remove stale assets for this business that were not returned in this sync
      const activeIds = upsertedAssetKeys.map((k) => k.assetId);
      await MetaBusinessAsset.deleteMany({
        workspaceKey: WORKSPACE_KEY,
        businessId,
        assetId: { $nin: activeIds },
      });

      connection!.lastSyncAt = now;
      connection!.lastSyncStatus = 'SUCCESS';
      connection!.lastSyncError = warnings.length ? warnings.join(' | ').slice(0, 400) : '';
      connection!.tokenValid = true;
      connection!.tokenLastValidatedAt = now;
      await connection!.save();

      await logMetaEvent({
        eventType: 'ASSETS_SYNCHRONIZED',
        status: warnings.length ? 'WARNING' : 'SUCCESS',
        description: `Synchronized ${ownedWabas.length} owned WABA(s), ${clientWabas.length} client WABA(s), and ${
          upsertedAssetKeys.filter((k) => k.assetType === 'WHATSAPP_PHONE_NUMBER').length
        } WhatsApp phone number(s) for business ${businessId}.`,
        errorDetails: warnings.join(' | ').slice(0, 450),
        metadata: { businessId, totalAssets: upsertedAssetKeys.length },
        actorId,
      });

      return MetaBusinessAsset.find({ workspaceKey: WORKSPACE_KEY, businessId })
        .sort({ assetType: 1, name: 1 })
        .lean();
    } catch (error) {
      await this.handleTokenOrSyncFailure(connection!, error, actorId, `Asset synchronization failed for business ${businessId}`);
      throw error;
    }
  }

  async disconnect(actorId: string) {
    const connection = await MetaBusinessConnection.findOne({ workspaceKey: WORKSPACE_KEY });
    if (connection) {
      connection.status = 'DISCONNECTED';
      connection.encryptedAccessToken = '';
      connection.tokenValid = false;
      connection.disconnectedAt = new Date();
      await connection.save();
    }

    await logMetaEvent({
      eventType: 'ACCOUNT_DISCONNECTED',
      status: 'SUCCESS',
      description: 'Disconnected Meta Business integration. Existing WhatsApp Cloud API environment credentials were preserved.',
      actorId,
    });

    return { disconnected: true };
  }

  private async handleTokenOrSyncFailure(
    connection: Awaited<ReturnType<typeof getActiveConnectionWithToken>>['connection'],
    error: unknown,
    actorId: string,
    contextMessage: string,
  ): Promise<void> {
    const isExpired = error instanceof ApiError && error.code === 'META_TOKEN_EXPIRED';
    const safeError = error instanceof Error ? error.message.slice(0, 450) : 'Unknown Meta API error';

    connection.lastSyncStatus = 'FAILED';
    connection.lastSyncError = safeError;
    if (isExpired) {
      connection.status = 'EXPIRED';
      connection.tokenValid = false;
    }
    await connection.save();

    await logMetaEvent({
      eventType: isExpired ? 'TOKEN_EXPIRED_OR_REVOKED' : 'SYNC_FAILED',
      status: 'ERROR',
      description: contextMessage,
      errorDetails: safeError,
      actorId,
    });
  }

  async getOverview() {
    const [connection, portfolios, assets] = await Promise.all([
      MetaBusinessConnection.findOne({ workspaceKey: WORKSPACE_KEY })
        .select('-encryptedAccessToken')
        .populate('connectedBy', 'name email role')
        .lean(),
      MetaBusinessPortfolio.find({ workspaceKey: WORKSPACE_KEY, status: 'ACTIVE' })
        .sort({ isSelected: -1, name: 1 })
        .lean(),
      MetaBusinessAsset.find({ workspaceKey: WORKSPACE_KEY }).lean(),
    ]);

    const wabas = assets.filter((a) => a.assetType === 'OWNED_WABA' || a.assetType === 'CLIENT_WABA');
    const phoneNumbers = assets.filter((a) => a.assetType === 'WHATSAPP_PHONE_NUMBER');

    const health =
      !connection || connection.status === 'DISCONNECTED'
        ? 'NOT_CONNECTED'
        : connection.status === 'EXPIRED' || !connection.tokenValid
          ? 'ACTION_REQUIRED'
          : connection.lastSyncStatus === 'FAILED'
            ? 'DEGRADED'
            : 'HEALTHY';

    return {
      connection: connection
        ? {
            status: connection.status,
            authMethod: connection.authMethod,
            tokenType: connection.tokenType,
            tokenValid: connection.tokenValid,
            tokenExpiresAt: connection.tokenExpiresAt,
            tokenLastValidatedAt: connection.tokenLastValidatedAt,
            metaUserId: connection.metaUserId,
            metaUserName: connection.metaUserName,
            selectedBusinessId: connection.selectedBusinessId,
            selectedBusinessName: connection.selectedBusinessName,
            grantedScopes: connection.grantedScopes ?? [],
            declinedScopes: connection.declinedScopes ?? [],
            lastSyncAt: connection.lastSyncAt,
            lastSyncStatus: connection.lastSyncStatus,
            lastSyncError: connection.lastSyncError,
            connectedAt: connection.connectedAt,
            connectedBy: connection.connectedBy,
          }
        : null,
      health,
      counts: {
        portfolios: portfolios.length,
        whatsappBusinessAccounts: wabas.length,
        whatsappPhoneNumbers: phoneNumbers.length,
        grantedPermissions: connection?.grantedScopes?.length ?? 0,
      },
      existingWhatsAppIntegration: {
        configured: hasWhatsAppConfig(),
        wabaId: env.WHATSAPP_BUSINESS_ACCOUNT_ID || null,
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || null,
        graphApiVersion: env.META_GRAPH_API_VERSION,
      },
      oauthConfig: this.getOAuthConfigStatus(),
    };
  }

  async getPortfolios() {
    return MetaBusinessPortfolio.find({ workspaceKey: WORKSPACE_KEY })
      .sort({ status: 1, isSelected: -1, name: 1 })
      .lean();
  }

  async getAssets(businessId?: string) {
    const filter: Record<string, unknown> = { workspaceKey: WORKSPACE_KEY };
    if (businessId) filter.businessId = businessId;
    return MetaBusinessAsset.find(filter).sort({ assetType: 1, name: 1 }).lean();
  }

  async getWhatsAppAccounts() {
    const assets = await MetaBusinessAsset.find({ workspaceKey: WORKSPACE_KEY }).lean();
    const wabas = assets.filter((a) => a.assetType === 'OWNED_WABA' || a.assetType === 'CLIENT_WABA');
    const phones = assets.filter((a) => a.assetType === 'WHATSAPP_PHONE_NUMBER');

    const activeEnvWabaId = env.WHATSAPP_BUSINESS_ACCOUNT_ID || '';
    const activeEnvPhoneId = env.WHATSAPP_PHONE_NUMBER_ID || '';

    return {
      activeMessagingConfig: {
        configured: hasWhatsAppConfig(),
        wabaId: activeEnvWabaId || null,
        phoneNumberId: activeEnvPhoneId || null,
        coexistenceSupported: true,
      },
      wabas: wabas.map((w) => ({
        ...w,
        matchesActiveCrmWaba: Boolean(activeEnvWabaId && w.assetId === activeEnvWabaId),
        phoneNumbers: phones
          .filter((p) => p.parentAssetId === w.assetId)
          .map((p) => ({
            ...p,
            matchesActiveCrmPhone: Boolean(activeEnvPhoneId && p.assetId === activeEnvPhoneId),
          })),
      })),
    };
  }

  async getPermissionsMatrix() {
    const connection = await MetaBusinessConnection.findOne({ workspaceKey: WORKSPACE_KEY })
      .select('status grantedScopes declinedScopes tokenType tokenValid tokenLastValidatedAt')
      .lean();

    const granted = new Set(connection?.grantedScopes ?? []);
    const declined = new Set(connection?.declinedScopes ?? []);

    const definitions = [
      {
        permission: 'business_management',
        required: true,
        businessPurpose:
          'Retrieve authorized Meta Business Portfolios (/me/businesses) and discover owned/client WhatsApp Business Accounts for CRM workspace association.',
        relatedFunctionality: 'Business Portfolios tab, Business Portfolio selection, WABA discovery',
        endpoints: [
          'GET /me/businesses',
          'GET /{business-id}?fields=id,name',
          'GET /{business-id}/owned_whatsapp_business_accounts',
          'GET /{business-id}/client_whatsapp_business_accounts',
        ],
      },
      {
        permission: 'whatsapp_business_management',
        required: true,
        businessPurpose:
          'Read WhatsApp Business Account metadata, registered phone numbers, quality ratings, and manage approved message templates.',
        relatedFunctionality: 'WhatsApp Accounts tab, Phone Number sync, Template management',
        endpoints: ['GET /{waba-id}/phone_numbers', 'GET /{waba-id}/message_templates'],
      },
      {
        permission: 'whatsapp_business_messaging',
        required: true,
        businessPurpose:
          'Send and receive WhatsApp Cloud API messages, interactive product catalogues, and automated replies within the 24-hour service window.',
        relatedFunctionality: 'Conversations, Bulk Campaigns, Automated Replies, Webhooks',
        endpoints: ['POST /{phone-number-id}/messages'],
      },
      {
        permission: 'leads_retrieval',
        required: false,
        businessPurpose:
          'Not required by this CRM. Leads are created internally from WhatsApp conversations rather than Facebook Lead Ads.',
        relatedFunctionality: 'Not used — not requested in OAuth flow',
        endpoints: [],
      },
    ];

    return {
      connectionStatus: connection?.status ?? 'DISCONNECTED',
      tokenType: connection?.tokenType ?? null,
      tokenValid: connection?.tokenValid ?? false,
      tokenLastValidatedAt: connection?.tokenLastValidatedAt ?? null,
      disclaimer:
        'Token scopes reflect permissions granted by the authorizing Meta user during login. They are distinct from Meta App Review approval (Standard vs. Advanced Access), which is managed in the Meta Developer Dashboard.',
      permissions: definitions.map((def) => {
        const status = !def.required
          ? 'NOT_REQUIRED'
          : granted.has(def.permission)
            ? 'GRANTED'
            : declined.has(def.permission)
              ? 'DECLINED'
              : 'UNAVAILABLE';
        const requiredAction =
          status === 'GRANTED' || status === 'NOT_REQUIRED'
            ? 'None'
            : 'Reconnect Meta Business and grant this permission in the Meta consent dialog (or assign it to the System User).';
        return {
          ...def,
          tokenScopeStatus: status,
          requiredAction,
        };
      }),
    };
  }

  async getLogs(query: { search?: string; eventType?: string; status?: string; limit?: number }) {
    const filter: Record<string, unknown> = { workspaceKey: WORKSPACE_KEY };
    if (query.eventType) filter.eventType = query.eventType;
    if (query.status) filter.status = query.status;
    if (query.search?.trim()) {
      const regex = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ description: regex }, { errorDetails: regex }, { actorEmail: regex }];
    }
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    return MetaIntegrationLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  }
}

export const metaBusinessService = new MetaBusinessService();
