import { model, Schema } from 'mongoose';

const metaBusinessConnectionSchema = new Schema(
  {
    workspaceKey: { type: String, required: true, default: 'workspace', unique: true, index: true },
    status: {
      type: String,
      enum: ['DISCONNECTED', 'CONNECTED', 'EXPIRED', 'ERROR'],
      default: 'DISCONNECTED',
    },
    authMethod: {
      type: String,
      enum: ['OAUTH_FACEBOOK_LOGIN', 'SYSTEM_USER_TOKEN'],
      default: 'OAUTH_FACEBOOK_LOGIN',
    },
    encryptedAccessToken: { type: String, default: '' },
    tokenType: { type: String, default: 'USER' },
    tokenExpiresAt: { type: Date },
    tokenLastValidatedAt: { type: Date },
    tokenValid: { type: Boolean, default: false },
    metaUserId: { type: String, default: '' },
    metaUserName: { type: String, default: '' },
    grantedScopes: { type: [String], default: [] },
    declinedScopes: { type: [String], default: [] },
    selectedBusinessId: { type: String, default: '' },
    selectedBusinessName: { type: String, default: '' },
    lastSyncAt: { type: Date },
    lastSyncStatus: { type: String, enum: ['NEVER', 'SUCCESS', 'FAILED'], default: 'NEVER' },
    lastSyncError: { type: String, default: '' },
    connectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    connectedAt: { type: Date },
    disconnectedAt: { type: Date },
  },
  { timestamps: true },
);

const metaBusinessPortfolioSchema = new Schema(
  {
    workspaceKey: { type: String, required: true, default: 'workspace', index: true },
    businessId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    verificationStatus: { type: String, default: '' },
    vertical: { type: String, default: '' },
    isSelected: { type: Boolean, default: false },
    status: { type: String, enum: ['ACTIVE', 'REVOKED'], default: 'ACTIVE' },
    lastSyncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
metaBusinessPortfolioSchema.index({ workspaceKey: 1, businessId: 1 }, { unique: true });

const metaBusinessAssetSchema = new Schema(
  {
    workspaceKey: { type: String, required: true, default: 'workspace', index: true },
    businessId: { type: String, required: true, index: true },
    assetType: {
      type: String,
      enum: ['OWNED_WABA', 'CLIENT_WABA', 'WHATSAPP_PHONE_NUMBER'],
      required: true,
    },
    assetId: { type: String, required: true, trim: true },
    parentAssetId: { type: String, default: '' },
    name: { type: String, default: '' },
    displayPhoneNumber: { type: String, default: '' },
    verifiedName: { type: String, default: '' },
    qualityRating: { type: String, default: '' },
    codeVerificationStatus: { type: String, default: '' },
    status: { type: String, default: '' },
    currency: { type: String, default: '' },
    timezoneId: { type: String, default: '' },
    lastSyncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
metaBusinessAssetSchema.index({ workspaceKey: 1, assetType: 1, assetId: 1 }, { unique: true });

const metaIntegrationLogSchema = new Schema(
  {
    workspaceKey: { type: String, required: true, default: 'workspace', index: true },
    eventType: {
      type: String,
      enum: [
        'ACCOUNT_CONNECTED',
        'PORTFOLIO_SELECTED',
        'BUSINESS_INFO_RETRIEVED',
        'ASSETS_SYNCHRONIZED',
        'PERMISSIONS_VALIDATED',
        'TOKEN_EXPIRED_OR_REVOKED',
        'SYNC_FAILED',
        'ACCOUNT_DISCONNECTED',
      ],
      required: true,
      index: true,
    },
    status: { type: String, enum: ['SUCCESS', 'WARNING', 'ERROR'], required: true, index: true },
    description: { type: String, required: true, maxlength: 500 },
    errorDetails: { type: String, default: '', maxlength: 500 },
    metadata: { type: Schema.Types.Mixed, default: {} },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorEmail: { type: String, default: '' },
  },
  { timestamps: true },
);
metaIntegrationLogSchema.index({ workspaceKey: 1, createdAt: -1 });

export const MetaBusinessConnection = model('MetaBusinessConnection', metaBusinessConnectionSchema);
export const MetaBusinessPortfolio = model('MetaBusinessPortfolio', metaBusinessPortfolioSchema);
export const MetaBusinessAsset = model('MetaBusinessAsset', metaBusinessAssetSchema);
export const MetaIntegrationLog = model('MetaIntegrationLog', metaIntegrationLogSchema);
