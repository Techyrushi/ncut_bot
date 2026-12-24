import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import type { ApiResponse } from '../types/api';

type TabKey =
  | 'overview'
  | 'portfolios'
  | 'assets'
  | 'whatsapp'
  | 'permissions'
  | 'logs'
  | 'settings';

type MetaOverview = {
  connection: {
    status: 'DISCONNECTED' | 'CONNECTED' | 'EXPIRED' | 'ERROR';
    authMethod: 'OAUTH_FACEBOOK_LOGIN' | 'SYSTEM_USER_TOKEN';
    tokenType: string;
    tokenValid: boolean;
    tokenExpiresAt?: string;
    tokenLastValidatedAt?: string;
    metaUserId: string;
    metaUserName: string;
    selectedBusinessId: string;
    selectedBusinessName: string;
    grantedScopes: string[];
    declinedScopes: string[];
    lastSyncAt?: string;
    lastSyncStatus: 'NEVER' | 'SUCCESS' | 'FAILED';
    lastSyncError: string;
    connectedAt?: string;
    connectedBy?: { name?: string; email?: string; role?: string } | null;
  } | null;
  health: 'NOT_CONNECTED' | 'HEALTHY' | 'DEGRADED' | 'ACTION_REQUIRED';
  counts: {
    portfolios: number;
    whatsappBusinessAccounts: number;
    whatsappPhoneNumbers: number;
    grantedPermissions: number;
  };
  existingWhatsAppIntegration: {
    configured: boolean;
    wabaId: string | null;
    phoneNumberId: string | null;
    graphApiVersion: string;
  };
  oauthConfig: {
    oauthConfigured: boolean;
    metaAppIdConfigured: boolean;
    metaAppSecretConfigured: boolean;
    configIdConfigured: boolean;
    systemUserTokenConfigured: boolean;
    graphApiVersion: string;
    redirectUri: string;
    requestedScopes: string[];
  };
};

type MetaPortfolio = {
  _id: string;
  businessId: string;
  name: string;
  verificationStatus?: string;
  vertical?: string;
  isSelected: boolean;
  status: 'ACTIVE' | 'REVOKED';
  lastSyncedAt?: string;
};

type MetaAsset = {
  _id: string;
  businessId: string;
  assetType: 'OWNED_WABA' | 'CLIENT_WABA' | 'WHATSAPP_PHONE_NUMBER';
  assetId: string;
  parentAssetId?: string;
  name: string;
  displayPhoneNumber?: string;
  verifiedName?: string;
  qualityRating?: string;
  codeVerificationStatus?: string;
  status?: string;
  currency?: string;
  timezoneId?: string;
  lastSyncedAt?: string;
};

type MetaWhatsAppData = {
  activeMessagingConfig: {
    configured: boolean;
    wabaId: string | null;
    phoneNumberId: string | null;
    coexistenceSupported: boolean;
  };
  wabas: Array<
    MetaAsset & {
      matchesActiveCrmWaba: boolean;
      phoneNumbers: Array<MetaAsset & { matchesActiveCrmPhone: boolean }>;
    }
  >;
};

type MetaPermissionsData = {
  connectionStatus: string;
  tokenType: string | null;
  tokenValid: boolean;
  tokenLastValidatedAt?: string | null;
  disclaimer: string;
  permissions: Array<{
    permission: string;
    required: boolean;
    businessPurpose: string;
    relatedFunctionality: string;
    endpoints: string[];
    tokenScopeStatus: 'GRANTED' | 'DECLINED' | 'UNAVAILABLE' | 'NOT_REQUIRED';
    requiredAction: string;
  }>;
};

type MetaLog = {
  _id: string;
  eventType: string;
  status: 'SUCCESS' | 'WARNING' | 'ERROR';
  description: string;
  errorDetails?: string;
  actorEmail?: string;
  createdAt: string;
};

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'portfolios', label: 'Business Portfolios' },
  { key: 'assets', label: 'Business Assets' },
  { key: 'whatsapp', label: 'WhatsApp Accounts' },
  { key: 'permissions', label: 'Permissions & Access' },
  { key: 'logs', label: 'Activity Logs' },
  { key: 'settings', label: 'Connection Settings' },
];

function formatDate(value?: string | null): string {
  if (!value) return 'Never';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'Never' : d.toLocaleString();
}

function badgeClass(status: string): string {
  if (['CONNECTED', 'HEALTHY', 'ACTIVE', 'GRANTED', 'SUCCESS', 'GREEN'].includes(status)) {
    return 'inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200';
  }
  if (['WARNING', 'DEGRADED', 'YELLOW', 'NOT_REQUIRED'].includes(status)) {
    return 'inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200';
  }
  if (['EXPIRED', 'ERROR', 'FAILED', 'DECLINED', 'ACTION_REQUIRED', 'REVOKED', 'RED'].includes(status)) {
    return 'inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 border border-rose-200';
  }
  return 'inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 border border-slate-200';
}

export function MetaBusinessPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logStatus, setLogStatus] = useState('');
  const [logEventType, setLogEventType] = useState('');

  const invalidateMetaQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['meta-overview'] });
    void queryClient.invalidateQueries({ queryKey: ['meta-portfolios'] });
    void queryClient.invalidateQueries({ queryKey: ['meta-assets'] });
    void queryClient.invalidateQueries({ queryKey: ['meta-whatsapp'] });
    void queryClient.invalidateQueries({ queryKey: ['meta-permissions'] });
    void queryClient.invalidateQueries({ queryKey: ['meta-logs'] });
  };

  useEffect(() => {
    const status = searchParams.get('meta_status');
    const message = searchParams.get('meta_message');
    if (status === 'connected') {
      setBanner({ type: 'success', text: 'Meta Business account connected successfully.' });
      invalidateMetaQueries();
      searchParams.delete('meta_status');
      searchParams.delete('meta_message');
      setSearchParams(searchParams, { replace: true });
    } else if (status === 'error') {
      setBanner({ type: 'error', text: message || 'Meta authentication failed.' });
      searchParams.delete('meta_status');
      searchParams.delete('meta_message');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; status?: string; message?: string; metaUserName?: string } | null;
      if (data?.type !== 'META_OAUTH_RESULT') return;
      if (data.status === 'connected') {
        setBanner({
          type: 'success',
          text: `Connected Meta account${data.metaUserName ? ` (${data.metaUserName})` : ''}.`,
        });
        invalidateMetaQueries();
      } else {
        setBanner({ type: 'error', text: data.message || 'Meta authorization failed.' });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const overviewQuery = useQuery({
    queryKey: ['meta-overview'],
    queryFn: async () => (await api.get<ApiResponse<MetaOverview>>('/meta/overview')).data.data,
  });

  const portfoliosQuery = useQuery({
    queryKey: ['meta-portfolios'],
    enabled: activeTab === 'portfolios' || activeTab === 'overview',
    queryFn: async () => (await api.get<ApiResponse<{ items: MetaPortfolio[] }>>('/meta/portfolios')).data.data.items,
  });

  const assetsQuery = useQuery({
    queryKey: ['meta-assets'],
    enabled: activeTab === 'assets',
    queryFn: async () => (await api.get<ApiResponse<{ items: MetaAsset[] }>>('/meta/assets')).data.data.items,
  });

  const whatsappQuery = useQuery({
    queryKey: ['meta-whatsapp'],
    enabled: activeTab === 'whatsapp',
    queryFn: async () => (await api.get<ApiResponse<MetaWhatsAppData>>('/meta/whatsapp-accounts')).data.data,
  });

  const permissionsQuery = useQuery({
    queryKey: ['meta-permissions'],
    enabled: activeTab === 'permissions',
    queryFn: async () => (await api.get<ApiResponse<MetaPermissionsData>>('/meta/permissions')).data.data,
  });

  const logsQuery = useQuery({
    queryKey: ['meta-logs', logSearch, logStatus, logEventType],
    enabled: activeTab === 'logs',
    queryFn: async () => {
      const params = new URLSearchParams();
      if (logSearch.trim()) params.set('search', logSearch.trim());
      if (logStatus) params.set('status', logStatus);
      if (logEventType) params.set('eventType', logEventType);
      const qs = params.toString();
      return (await api.get<ApiResponse<{ items: MetaLog[] }>>(`/meta/logs${qs ? `?${qs}` : ''}`)).data.data.items;
    },
  });

  const startOAuthMutation = useMutation({
    mutationFn: async () => (await api.get<ApiResponse<{ authUrl: string }>>('/meta/auth/url')).data.data,
    onSuccess: ({ authUrl }) => {
      const popup = window.open(authUrl, 'meta-business-oauth', 'width=640,height=760,noopener=no');
      if (!popup) {
        window.location.href = authUrl;
      }
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const connectSystemTokenMutation = useMutation({
    mutationFn: async () => (await api.post<ApiResponse<{ metaUserName: string; portfolioCount: number }>>('/meta/auth/connect-system-token')).data.data,
    onSuccess: (data) => {
      setBanner({
        type: 'success',
        text: `Connected using System User Token${data.metaUserName ? ` (${data.metaUserName})` : ''}. Retrieved ${data.portfolioCount} business portfolio(s).`,
      });
      invalidateMetaQueries();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const syncPortfoliosMutation = useMutation({
    mutationFn: async () => (await api.post<ApiResponse<{ items: MetaPortfolio[] }>>('/meta/portfolios/sync')).data.data.items,
    onSuccess: (items) => {
      setBanner({ type: 'success', text: `Synchronized ${items.length} authorized business portfolio(s) from Meta.` });
      invalidateMetaQueries();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const selectPortfolioMutation = useMutation({
    mutationFn: async (businessId: string) =>
      (await api.post<ApiResponse<{ businessName: string; assetsSynced: number }>>(`/meta/portfolios/${businessId}/select`)).data.data,
    onSuccess: (data) => {
      setBanner({
        type: 'success',
        text: `Selected business portfolio "${data.businessName}" and synchronized ${data.assetsSynced} authorized asset(s).`,
      });
      invalidateMetaQueries();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const syncAssetsMutation = useMutation({
    mutationFn: async () => (await api.post<ApiResponse<{ items: MetaAsset[] }>>('/meta/assets/sync', {})).data.data.items,
    onSuccess: (items) => {
      setBanner({ type: 'success', text: `Synchronized ${items.length} authorized business asset(s) from Meta Graph API.` });
      invalidateMetaQueries();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const validatePermissionsMutation = useMutation({
    mutationFn: async () => (await api.post<ApiResponse<MetaPermissionsData>>('/meta/permissions/validate')).data.data,
    onSuccess: () => {
      setBanner({ type: 'success', text: 'Meta token permissions validated against Graph API.' });
      invalidateMetaQueries();
    },
    onError: (err: Error) => setBanner({ type: 'error', text: err.message }),
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => (await api.post('/meta/disconnect')).data,
    onSuccess: () => {
      setConfirmDisconnect(false);
      setBanner({
        type: 'success',
        text: 'Disconnected Meta Business integration. Existing WhatsApp Cloud API credentials were preserved.',
      });
      invalidateMetaQueries();
    },
    onError: (err: Error) => {
      setConfirmDisconnect(false);
      setBanner({ type: 'error', text: err.message });
    },
  });

  const overview = overviewQuery.data;
  const conn = overview?.connection;
  const isConnected = conn?.status === 'CONNECTED';

  return (
    <div className="page-stack">
      <section className="dashboard-welcome-compact">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fdf2ec] text-[#c25e2a] border border-[#f5d0bc]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#c25e2a]">
              SETTINGS / INTEGRATIONS / META BUSINESS
            </div>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">Meta Business Integration</h1>
            <p className="mt-1 text-sm text-slate-600">
              Connect your Meta Business Portfolio, synchronize authorized WhatsApp Business Accounts, inspect granted
              permissions, and review integration audit logs.
            </p>
          </div>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={badgeClass(conn?.status ?? 'DISCONNECTED')}>
              {conn?.status ?? 'DISCONNECTED'}
            </span>
            <button
              type="button"
              className="primary-button px-4 py-2 text-sm font-semibold disabled:opacity-50"
              disabled={startOAuthMutation.isPending}
              onClick={() => startOAuthMutation.mutate()}
            >
              {isConnected ? 'Reconnect Meta Business' : 'Connect Meta Business'}
            </button>
            {overview?.oauthConfig.systemUserTokenConfigured && !isConnected && (
              <button
                type="button"
                className="secondary-button px-4 py-2 text-sm font-semibold disabled:opacity-50"
                disabled={connectSystemTokenMutation.isPending}
                onClick={() => connectSystemTokenMutation.mutate()}
              >
                {connectSystemTokenMutation.isPending ? 'Connecting...' : 'Connect System Token'}
              </button>
            )}
          </div>
        )}
      </section>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" className="ml-4 font-semibold underline" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-lg px-3.5 py-2 text-[13px] font-semibold transition ${
              activeTab === tab.key
                ? 'bg-[#c25e2a] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {overviewQuery.isLoading ? (
            <section className="panel">Loading Meta Business integration status...</section>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <section className="panel">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Connection Status</div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className={badgeClass(conn?.status ?? 'DISCONNECTED')}>
                      {conn?.status ?? 'DISCONNECTED'}
                    </span>
                    <span className={badgeClass(overview?.health ?? 'NOT_CONNECTED')}>
                      {overview?.health ?? 'NOT_CONNECTED'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Token valid: {conn?.tokenValid ? 'Yes' : 'No'}
                  </p>
                </section>

                <section className="panel">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Selected Portfolio</div>
                  <div className="mt-2 text-base font-bold text-slate-900">
                    {conn?.selectedBusinessName || 'None selected'}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    ID: {conn?.selectedBusinessId || '—'}
                  </p>
                </section>

                <section className="panel">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Authorized Assets</div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {overview?.counts.whatsappBusinessAccounts ?? 0} WABA · {overview?.counts.whatsappPhoneNumbers ?? 0} Numbers
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {overview?.counts.portfolios ?? 0} authorized business portfolio(s)
                  </p>
                </section>

                <section className="panel">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Last Synchronization</div>
                  <div className="mt-2 text-sm font-semibold text-slate-900">{formatDate(conn?.lastSyncAt)}</div>
                  <p className="mt-1 text-xs text-slate-500">
                    Granted scopes: {overview?.counts.grantedPermissions ?? 0}
                  </p>
                </section>
              </div>

              <section className="panel space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="eyebrow">CONNECTED ACCOUNT</div>
                    <h2 className="text-lg font-bold text-slate-900">Meta Business Summary</h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
                      onClick={() => setActiveTab('portfolios')}
                    >
                      View Business Portfolios
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
                      onClick={() => setActiveTab('assets')}
                    >
                      View Authorized Assets
                    </button>
                    {isAdmin && isConnected && (
                      <>
                        <button
                          type="button"
                          className="rounded-lg bg-[#111b31] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1e2c4f] disabled:opacity-50"
                          disabled={syncPortfoliosMutation.isPending}
                          onClick={() => syncPortfoliosMutation.mutate()}
                        >
                          {syncPortfoliosMutation.isPending ? 'Syncing...' : 'Sync Business Information'}
                        </button>
                        <button
                          type="button"
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-100"
                          onClick={() => setConfirmDisconnect(true)}
                        >
                          Disconnect Account
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <dt className="text-slate-500">Connected Meta User</dt>
                    <dd className="font-semibold text-slate-900">{conn?.metaUserName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">CRM Administrator</dt>
                    <dd className="font-semibold text-slate-900">{conn?.connectedBy?.email || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Authentication Method</dt>
                    <dd className="font-semibold text-slate-900">
                      {conn?.authMethod === 'OAUTH_FACEBOOK_LOGIN'
                        ? 'Facebook Login for Business (OAuth 2.0)'
                        : conn?.authMethod === 'SYSTEM_USER_TOKEN'
                          ? 'System User Token (Server-to-Server)'
                          : 'Not connected'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Graph API Version</dt>
                    <dd className="font-semibold text-slate-900">{overview?.existingWhatsAppIntegration.graphApiVersion}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Active WhatsApp WABA ID (.env)</dt>
                    <dd className="font-mono text-xs font-semibold text-slate-900">
                      {overview?.existingWhatsAppIntegration.wabaId || 'Not configured'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Token Validated At</dt>
                    <dd className="font-semibold text-slate-900">{formatDate(conn?.tokenLastValidatedAt)}</dd>
                  </div>
                </dl>

                {conn?.lastSyncError && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <strong>Last sync note:</strong> {conn.lastSyncError}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* TAB 2: BUSINESS PORTFOLIOS */}
      {activeTab === 'portfolios' && (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow">BUSINESS_MANAGEMENT</div>
              <h2 className="text-lg font-bold text-slate-900">Authorized Business Portfolios</h2>
              <p className="text-sm text-slate-500">
                Retrieved via <code>GET /me/businesses</code>. Select a portfolio to associate it with this CRM workspace.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                className="rounded-lg bg-[#111b31] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e2c4f] disabled:opacity-50"
                disabled={!isConnected || syncPortfoliosMutation.isPending}
                onClick={() => syncPortfoliosMutation.mutate()}
              >
                {syncPortfoliosMutation.isPending ? 'Syncing Portfolios...' : 'Sync Business Portfolios'}
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Business Name</th>
                  <th className="py-2.5 pr-4">Business ID</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Last Synchronized</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(portfoliosQuery.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No authorized business portfolios found. Connect Meta Business and click &ldquo;Sync Business Portfolios&rdquo;.
                    </td>
                  </tr>
                ) : (
                  (portfoliosQuery.data ?? []).map((p) => (
                    <tr key={p._id} className="border-b border-slate-100">
                      <td className="py-3 pr-4 font-semibold text-slate-900">
                        {p.name}
                        {p.isSelected && (
                          <span className="ml-2 rounded bg-[#d5fa68] px-2 py-0.5 text-xs font-bold text-[#111b31]">
                            Selected
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-700">{p.businessId}</td>
                      <td className="py-3 pr-4">
                        <span className={badgeClass(p.status)}>{p.status}</span>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{formatDate(p.lastSyncedAt)}</td>
                      <td className="py-3 text-right">
                        {isAdmin && p.status === 'ACTIVE' && (
                          <button
                            type="button"
                            disabled={p.isSelected || selectPortfolioMutation.isPending}
                            onClick={() => selectPortfolioMutation.mutate(p.businessId)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {p.isSelected ? 'Active Portfolio' : 'Select Portfolio'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: BUSINESS ASSETS */}
      {activeTab === 'assets' && (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow">AUTHORIZED ASSETS</div>
              <h2 className="text-lg font-bold text-slate-900">Business Assets</h2>
              <p className="text-sm text-slate-500">
                Owned &amp; client WhatsApp Business Accounts and registered phone numbers for the selected portfolio.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                className="rounded-lg bg-[#111b31] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e2c4f] disabled:opacity-50"
                disabled={!isConnected || !conn?.selectedBusinessId || syncAssetsMutation.isPending}
                onClick={() => syncAssetsMutation.mutate()}
              >
                {syncAssetsMutation.isPending ? 'Syncing Assets...' : 'Sync Business Assets'}
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Asset Type</th>
                  <th className="py-2.5 pr-4">Name / Number</th>
                  <th className="py-2.5 pr-4">Asset ID</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5">Last Synced</th>
                </tr>
              </thead>
              <tbody>
                {(assetsQuery.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No authorized business assets synced yet. Select a business portfolio and click &ldquo;Sync Business Assets&rdquo;.
                    </td>
                  </tr>
                ) : (
                  (assetsQuery.data ?? []).map((asset) => (
                    <tr key={asset._id} className="border-b border-slate-100">
                      <td className="py-3 pr-4">
                        <span className={badgeClass('INFO')}>{asset.assetType.replace(/_/g, ' ')}</span>
                      </td>
                      <td className="py-3 pr-4 font-semibold text-slate-900">
                        {asset.displayPhoneNumber ? `${asset.displayPhoneNumber} (${asset.verifiedName || asset.name})` : asset.name}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-700">{asset.assetId}</td>
                      <td className="py-3 pr-4">
                        <span className={badgeClass(asset.status || 'ACTIVE')}>{asset.status || 'ACTIVE'}</span>
                      </td>
                      <td className="py-3 text-slate-600">{formatDate(asset.lastSyncedAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: WHATSAPP ACCOUNTS */}
      {activeTab === 'whatsapp' && (
        <div className="space-y-4">
          <section className="panel space-y-2">
            <div className="eyebrow">EXISTING WHATSAPP CLOUD API &amp; COEXISTENCE</div>
            <h2 className="text-lg font-bold text-slate-900">Active CRM Messaging Integration</h2>
            <p className="text-sm text-slate-600">
              Existing WhatsApp Cloud API messaging, automated replies, approved templates, webhooks, and WhatsApp
              Business App Coexistence remain active and are never modified without explicit administrator action.
            </p>
            <div className="flex flex-wrap gap-4 pt-2 text-sm">
              <span>
                Status:{' '}
                <span className={badgeClass(whatsappQuery.data?.activeMessagingConfig.configured ? 'CONNECTED' : 'DISCONNECTED')}>
                  {whatsappQuery.data?.activeMessagingConfig.configured ? 'Configured' : 'Not Configured'}
                </span>
              </span>
              <span>
                Active WABA ID: <code>{whatsappQuery.data?.activeMessagingConfig.wabaId || '—'}</code>
              </span>
              <span>
                Active Phone Number ID: <code>{whatsappQuery.data?.activeMessagingConfig.phoneNumberId || '—'}</code>
              </span>
            </div>
          </section>

          <section className="panel space-y-4">
            <h3 className="text-base font-bold text-slate-900">Synchronized WhatsApp Business Accounts</h3>
            {(whatsappQuery.data?.wabas ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">
                No WhatsApp Business Accounts synchronized yet. Sync assets from your selected Business Portfolio.
              </p>
            ) : (
              (whatsappQuery.data?.wabas ?? []).map((waba) => (
                <div key={waba._id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{waba.name}</div>
                      <div className="font-mono text-xs text-slate-500">WABA ID: {waba.assetId}</div>
                    </div>
                    <div className="flex gap-2">
                      <span className={badgeClass('ACTIVE')}>{waba.assetType.replace(/_/g, ' ')}</span>
                      {waba.matchesActiveCrmWaba && (
                        <span className="rounded-full bg-[#d5fa68] px-2.5 py-0.5 text-xs font-bold text-[#111b31]">
                          Active in CRM
                        </span>
                      )}
                    </div>
                  </div>
                  {waba.phoneNumbers.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 uppercase text-slate-500">
                            <th className="py-2 pr-3">Phone Number</th>
                            <th className="py-2 pr-3">Display Name</th>
                            <th className="py-2 pr-3">Phone Number ID</th>
                            <th className="py-2 pr-3">Quality Rating</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {waba.phoneNumbers.map((phone) => (
                            <tr key={phone._id} className="border-b border-slate-100">
                              <td className="py-2 pr-3 font-semibold text-slate-900">
                                {phone.displayPhoneNumber || '—'}
                                {phone.matchesActiveCrmPhone && (
                                  <span className="ml-2 rounded bg-[#d5fa68] px-1.5 py-0.5 text-[10px] font-bold text-[#111b31]">
                                    CRM Active
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pr-3 text-slate-700">{phone.verifiedName || phone.name}</td>
                              <td className="py-2 pr-3 font-mono text-slate-600">{phone.assetId}</td>
                              <td className="py-2 pr-3">
                                {phone.qualityRating ? (
                                  <span className={badgeClass(phone.qualityRating)}>{phone.qualityRating}</span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-2">
                                <span className={badgeClass(phone.status || 'CONNECTED')}>{phone.status || 'CONNECTED'}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* TAB 5: PERMISSIONS & ACCESS */}
      {activeTab === 'permissions' && (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow">PERMISSIONS &amp; TOKEN SCOPES</div>
              <h2 className="text-lg font-bold text-slate-900">Meta Permissions &amp; Access</h2>
            </div>
            {isAdmin && (
              <button
                type="button"
                className="rounded-lg bg-[#111b31] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e2c4f] disabled:opacity-50"
                disabled={!isConnected || validatePermissionsMutation.isPending}
                onClick={() => validatePermissionsMutation.mutate()}
              >
                {validatePermissionsMutation.isPending ? 'Validating...' : 'Validate Permissions'}
              </button>
            )}
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
            <strong>Important:</strong> {permissionsQuery.data?.disclaimer}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Permission</th>
                  <th className="py-2.5 pr-4">Token Scope Status</th>
                  <th className="py-2.5 pr-4">Business Purpose</th>
                  <th className="py-2.5 pr-4">Related CRM Feature</th>
                  <th className="py-2.5">Required Action</th>
                </tr>
              </thead>
              <tbody>
                {(permissionsQuery.data?.permissions ?? []).map((perm) => (
                  <tr key={perm.permission} className="border-b border-slate-100 align-top">
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-900">{perm.permission}</td>
                    <td className="py-3 pr-4">
                      <span className={badgeClass(perm.tokenScopeStatus)}>{perm.tokenScopeStatus}</span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-700">{perm.businessPurpose}</td>
                    <td className="py-3 pr-4 text-xs text-slate-700">{perm.relatedFunctionality}</td>
                    <td className="py-3 text-xs text-slate-600">{perm.requiredAction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 6: ACTIVITY LOGS */}
      {activeTab === 'logs' && (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow">AUDIT TRAIL</div>
              <h2 className="text-lg font-bold text-slate-900">Meta Integration Activity Logs</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search logs..."
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <select
                value={logStatus}
                onChange={(e) => setLogStatus(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              >
                <option value="">All statuses</option>
                <option value="SUCCESS">Success</option>
                <option value="WARNING">Warning</option>
                <option value="ERROR">Error</option>
              </select>
              <select
                value={logEventType}
                onChange={(e) => setLogEventType(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              >
                <option value="">All events</option>
                <option value="ACCOUNT_CONNECTED">Account Connected</option>
                <option value="PORTFOLIO_SELECTED">Portfolio Selected</option>
                <option value="BUSINESS_INFO_RETRIEVED">Business Info Retrieved</option>
                <option value="ASSETS_SYNCHRONIZED">Assets Synchronized</option>
                <option value="PERMISSIONS_VALIDATED">Permissions Validated</option>
                <option value="TOKEN_EXPIRED_OR_REVOKED">Token Expired/Revoked</option>
                <option value="SYNC_FAILED">Sync Failed</option>
                <option value="ACCOUNT_DISCONNECTED">Account Disconnected</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Timestamp</th>
                  <th className="py-2.5 pr-4">Event</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">User</th>
                  <th className="py-2.5">Description</th>
                </tr>
              </thead>
              <tbody>
                {(logsQuery.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No Meta integration activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  (logsQuery.data ?? []).map((log) => (
                    <tr key={log._id} className="border-b border-slate-100 align-top">
                      <td className="py-3 pr-4 whitespace-nowrap text-xs text-slate-600">{formatDate(log.createdAt)}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-800">{log.eventType}</td>
                      <td className="py-3 pr-4">
                        <span className={badgeClass(log.status)}>{log.status}</span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">{log.actorEmail || 'System'}</td>
                      <td className="py-3 text-xs text-slate-800">
                        <div>{log.description}</div>
                        {log.errorDetails && <div className="mt-1 text-rose-700">{log.errorDetails}</div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 7: CONNECTION SETTINGS */}
      {activeTab === 'settings' && (
        <section className="panel space-y-4">
          <div className="eyebrow">CONFIGURATION</div>
          <h2 className="text-lg font-bold text-slate-900">Connection Settings</h2>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Meta OAuth App Configured</dt>
              <dd className="font-semibold text-slate-900">
                {overview?.oauthConfig.oauthConfigured ? 'Yes (META_APP_ID & Secret set)' : 'Not configured in .env'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Graph API Version</dt>
              <dd className="font-semibold text-slate-900">{overview?.oauthConfig.graphApiVersion}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">OAuth Callback Redirect URI (register in Meta Developer Dashboard)</dt>
              <dd className="mt-1 rounded bg-slate-100 px-3 py-1.5 font-mono text-xs text-slate-800">
                {overview?.oauthConfig.redirectUri}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Requested OAuth Scopes</dt>
              <dd className="mt-1 font-mono text-xs text-slate-800">
                {overview?.oauthConfig.requestedScopes.join(', ')}
              </dd>
            </div>
          </dl>

          {isAdmin && (
            <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                className="rounded-lg bg-[#111b31] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e2c4f]"
                onClick={() => startOAuthMutation.mutate()}
              >
                {isConnected ? 'Reconnect via Meta OAuth' : 'Connect via Meta OAuth'}
              </button>
              {isConnected && (
                <button
                  type="button"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
                  onClick={() => setConfirmDisconnect(true)}
                >
                  Disconnect Meta Business
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {confirmDisconnect && (
        <ConfirmDialog
          title="Disconnect Meta Business?"
          message="This removes the stored Meta Business access token from this CRM workspace. Your existing WhatsApp Cloud API environment credentials and active conversations will NOT be affected."
          confirmLabel="Disconnect"
          pendingLabel="Disconnecting..."
          isPending={disconnectMutation.isPending}
          onCancel={() => setConfirmDisconnect(false)}
          onConfirm={() => disconnectMutation.mutate()}
        />
      )}
    </div>
  );
}
