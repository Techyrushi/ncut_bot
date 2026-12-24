import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import type { ApiResponse, DashboardStats } from '../types/api';

const metrics: Array<{
  key: keyof DashboardStats;
  label: string;
  note: string;
  iconPath: string;
}> = [
  {
    key: 'totalCustomers',
    label: 'Total customers',
    note: 'Customer directory',
    iconPath: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  },
  {
    key: 'totalConversations',
    label: 'Conversations',
    note: 'Unique customer threads',
    iconPath: 'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z',
  },
  {
    key: 'totalProductSelections',
    label: 'Product selections',
    note: 'Catalogue items explored',
    iconPath: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  },
  {
    key: 'totalLeads',
    label: 'Sales leads',
    note: 'Created from handovers',
    iconPath: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  },
  {
    key: 'pendingLeads',
    label: 'Pending leads',
    note: 'Awaiting first contact',
    iconPath: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    key: 'humanHandovers',
    label: 'Human handovers',
    note: 'Active sales threads',
    iconPath: 'M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4',
  },
];

function AnimatedNumber({ value, loading }: { value: number; loading: boolean }) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (loading) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(value);
      return;
    }
    const start = display;
    const diff = value - start;
    if (diff === 0) return;
    const duration = 360;
    const startTime = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + diff * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, loading]);

  if (loading) return <>—</>;
  return <>{display.toLocaleString()}</>;
}

export function DashboardPage() {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const query = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: async () => (await api.get<ApiResponse<DashboardStats>>('/dashboard/stats')).data.data,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await api.get<ApiResponse<{ status: string }>>('/health')).data.data,
  });
  const config = useQuery({
    queryKey: ['whatsapp-config'],
    queryFn: async () =>
      (
        await api.get<
          ApiResponse<{
            configured: boolean;
            sendConfigured?: boolean;
            webhookConfigured?: boolean;
            graphApiVersion: string;
          }>
        >('/whatsapp/configuration')
      ).data.data,
  });

  const stats = query.data;
  const maxFunnel = Math.max(
    stats?.totalCustomers ?? 0,
    stats?.totalConversations ?? 0,
    stats?.totalProductSelections ?? 0,
    stats?.totalLeads ?? 0,
    1,
  );
  const leadRate =
    stats && stats.totalConversations > 0
      ? Math.round((stats.totalLeads / stats.totalConversations) * 100)
      : 0;

  const funnelStages = [
    { label: 'Total customers', value: stats?.totalCustomers ?? 0, color: '#475569' },
    { label: 'Active conversations', value: stats?.totalConversations ?? 0, color: '#2563eb' },
    { label: 'Product selections', value: stats?.totalProductSelections ?? 0, color: '#c25e2a' },
    { label: 'Qualified sales leads', value: stats?.totalLeads ?? 0, color: '#059669' },
  ];

  const isZeroActivity =
    !query.isLoading &&
    (stats?.totalCustomers ?? 0) === 0 &&
    (stats?.totalConversations ?? 0) === 0 &&
    (stats?.totalLeads ?? 0) === 0;

  return (
    <div className="page-stack">
      <section className="dashboard-welcome-compact">
        <div>
          <div className="eyebrow">
            {new Date()
              .toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
              .toUpperCase()}
          </div>
          <h1>{greeting}</h1>
          <p>N-CUT Abrasives catalogue enquiries, WhatsApp conversations, and sales pipeline overview.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className={`status-pill ${health.data?.status !== 'ok' ? 'warning' : ''}`}>
            <i />
            {health.data?.status === 'ok'
              ? 'System healthy'
              : health.isError
                ? 'Database unavailable'
                : 'Checking system'}
          </span>
          <Link to="/conversations" className="secondary-button">
            Open customer inbox <span aria-hidden="true">→</span>
          </Link>
          <Link to="/products" className="primary-button">
            Manage products <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {query.isError && (
        <div className="alert error">
          {query.error instanceof Error ? query.error.message : 'Unable to load dashboard metrics.'}
        </div>
      )}

      <section className="kpi-grid-6" aria-label="Key performance metrics">
        {metrics.map((metric) => (
          <article className="kpi-card-compact" key={metric.key}>
            <div className="kpi-card-head">
              <span className="kpi-card-label">{metric.label}</span>
              <span className="kpi-card-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d={metric.iconPath} />
                </svg>
              </span>
            </div>
            <strong className="kpi-card-value">
              <AnimatedNumber value={stats?.[metric.key] ?? 0} loading={query.isLoading} />
            </strong>
            <span className="kpi-card-note">{metric.note}</span>
          </article>
        ))}
      </section>

      <section className="content-grid">
        <article className="panel pipeline-panel space-y-4">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">ENGAGEMENT FUNNEL</div>
              <h2>Conversion &amp; lead attention</h2>
            </div>
            <span className="panel-tag">{leadRate}% LEAD RATE</span>
          </div>

          {isZeroActivity ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
              No customer enquiries recorded yet. Once customers message your WhatsApp Business number, funnel stages
              and conversion rates will populate automatically.
            </div>
          ) : (
            <div className="space-y-3">
              {funnelStages.map((stage) => {
                const pct = Math.max(Math.round((stage.value / maxFunnel) * 100), stage.value > 0 ? 4 : 0);
                return (
                  <div key={stage.label} className="space-y-1" title={`${stage.label}: ${stage.value} (${pct}%)`}>
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{stage.label}</span>
                      <span>
                        {query.isLoading ? '—' : `${stage.value.toLocaleString()} (${pct}%)`}
                      </span>
                    </div>
                    <div className="funnel-bar-track">
                      <div className="funnel-bar-fill" style={{ width: `${pct}%`, background: stage.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pipeline-row">
            <div className="pipeline-icon amber">↗</div>
            <div className="pipeline-copy">
              <strong>New leads</strong>
              <span>Ready for a first response</span>
            </div>
            <strong>{stats?.pendingLeads ?? '—'}</strong>
          </div>
          <div className="pipeline-row">
            <div className="pipeline-icon blue">◌</div>
            <div className="pipeline-copy">
              <strong>Human handovers</strong>
              <span>Customers waiting with your team</span>
            </div>
            <strong>{stats?.humanHandovers ?? '—'}</strong>
          </div>
          <div className="panel-foot">Assign N-CUT customer enquiries promptly to keep conversations moving.</div>
        </article>

        <article className="panel readiness-panel space-y-3">
          <div>
            <div className="eyebrow">INTEGRATION HEALTH</div>
            <h2>WhatsApp &amp; Meta channel</h2>
            <p>
              Environment credential presence is checked below. Run a live connection test in WhatsApp Setup or sync
              assets in Meta Business to verify live Meta connectivity.
            </p>
          </div>
          <div className="readiness-line">
            <span>
              <i className={config.data?.sendConfigured ? 'ready' : 'warning'} /> Messaging credentials
            </span>
            <b>{config.data?.sendConfigured ? 'CONFIGURED' : config.isLoading ? 'CHECKING' : 'MISSING'}</b>
          </div>
          <div className="readiness-line">
            <span>
              <i className={config.data?.webhookConfigured ? 'ready' : 'warning'} /> Webhook verification config
            </span>
            <b>{config.data?.webhookConfigured ? 'CONFIGURED' : config.isLoading ? 'CHECKING' : 'MISSING'}</b>
          </div>
          <div className="readiness-line">
            <span>
              <i /> Graph API version
            </span>
            <b>{config.data?.graphApiVersion ?? '—'}</b>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link to="/whatsapp" className="secondary-button">
              WhatsApp setup <span aria-hidden="true">→</span>
            </Link>
            <Link to="/settings/integrations/meta-business" className="secondary-button">
              Meta Business <span aria-hidden="true">→</span>
            </Link>
          </div>
        </article>
      </section>

      <div className="dashboard-bottom">
        <span>N-CUT ABRASIVES · SALES OVERVIEW</span>
        <span>Metrics refresh automatically every 30 seconds</span>
      </div>
    </div>
  );
}
