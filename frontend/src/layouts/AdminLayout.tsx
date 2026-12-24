import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../services/api';
import type { ApiResponse, PageResult } from '../types/api';

type NotificationConversation = Record<string, unknown> & { _id: string };

type NavGroup = {
  label: string;
  items: Array<{ path: string; label: string; iconPath: string; adminOnly?: boolean }>;
};

const navGroups: NavGroup[] = [
  {
    label: 'Core CRM',
    items: [
      { path: '/', label: 'Overview', iconPath: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
      { path: '/products', label: 'Products', iconPath: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' },
      { path: '/customers', label: 'Customers', iconPath: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z' },
      { path: '/conversations', label: 'Conversations', iconPath: 'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z' },
      { path: '/leads', label: 'Leads', iconPath: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
    ],
  },
  {
    label: 'Automation',
    items: [
      { path: '/bulk-campaigns', label: 'Bulk messages', iconPath: 'M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z', adminOnly: true },
    ],
  },
  {
    label: 'Integrations & Admin',
    items: [
      { path: '/whatsapp', label: 'WhatsApp setup', iconPath: 'M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z' },
      { path: '/settings/integrations/meta-business', label: 'Meta Business', iconPath: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4' },
      { path: '/account-security', label: 'Account security', iconPath: 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z' },
      { path: '/logs', label: 'System logs', iconPath: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z', adminOnly: true },
    ],
  },
];

function getBreadcrumb(pathname: string): string {
  const map: Record<string, string> = {
    '/': 'Overview',
    '/products': 'Products',
    '/customers': 'Customers',
    '/conversations': 'Conversations',
    '/bulk-campaigns': 'Bulk Messages',
    '/leads': 'Leads',
    '/whatsapp': 'WhatsApp Setup',
    '/settings/integrations/meta-business': 'Integrations / Meta Business',
    '/account-security': 'Account Security',
    '/logs': 'System Logs',
  };
  if (pathname.startsWith('/leads/')) return 'Leads / Detail';
  return map[pathname] ?? 'Overview';
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('ncut-sidebar-collapsed') === 'true');
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('ncut-theme') === 'dark' ? 'dark' : 'light',
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationFlash, setNotificationFlash] = useState(false);
  const [pushState, setPushState] = useState<
    'checking' | 'ready' | 'subscribed' | 'unsupported' | 'disabled' | 'error' | 'install-required'
  >('checking');
  const [pushBusy, setPushBusy] = useState(false);
  const [pushHelpOpen, setPushHelpOpen] = useState(false);
  const pushRegistration = useRef<ServiceWorkerRegistration | null>(null);
  const pushPublicKey = useRef('');
  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const previousUnread = useRef<number | null>(null);
  const channel = useQuery({
    queryKey: ['whatsapp-config'],
    queryFn: async () => (await api.get<ApiResponse<{ configured: boolean }>>('/whatsapp/configuration')).data.data,
  });
  const conversations = useQuery({
    queryKey: ['conversations'],
    queryFn: async () =>
      (await api.get<ApiResponse<PageResult<NotificationConversation>>>('/conversations?limit=100')).data.data.items,
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
  });
  const unreadLeads = useQuery({
    queryKey: ['unread-leads-count'],
    enabled: user?.role === 'ADMIN' || user?.role === 'SALES',
    queryFn: async () =>
      (await api.get<ApiResponse<PageResult<NotificationConversation>>>('/leads?unread=true&page=1&limit=1')).data.data.total,
    refetchInterval: 10000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ncut-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('ncut-sidebar-collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setPushHelpOpen(false);
    setNotificationsOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    if (!('serviceWorker' in navigator)) {
      setPushState('unsupported');
      return;
    }

    let active = true;
    void navigator.serviceWorker
      .register('/service-worker.js', { updateViaCache: 'none' })
      .then(async (registration) => {
        await registration.update();
        const { data } = await api.get<ApiResponse<{ enabled: boolean; publicKey: string }>>('/push/configuration');
        if (!active) return;
        if (!data.data.enabled) {
          setPushState('disabled');
          return;
        }
        pushRegistration.current = registration;
        pushPublicKey.current = data.data.publicKey;
        if (isIos && !isStandalone) {
          setPushState('install-required');
          return;
        }
        if (!('PushManager' in window) || !('Notification' in window)) {
          setPushState('unsupported');
          return;
        }
        const subscription = await registration.pushManager.getSubscription();
        setPushState(subscription ? 'subscribed' : 'ready');
      })
      .catch(() => {
        if (active) setPushState('error');
      });

    return () => {
      active = false;
    };
  }, [isIos, isStandalone, user?.role]);

  async function togglePushNotifications(event: MouseEvent<HTMLButtonElement>): Promise<void> {
    event.preventDefault();
    if (pushBusy) return;
    if (pushState === 'install-required') {
      setPushHelpOpen((open) => !open);
      return;
    }
    try {
      const permissionRequest =
        pushState !== 'subscribed' && 'Notification' in window ? Notification.requestPermission() : undefined;
      setPushBusy(true);
      const registration = pushRegistration.current;
      const publicKey = pushPublicKey.current;
      if (!registration || !publicKey) {
        throw new Error('Push notifications are not ready. Reload the page and try again.');
      }
      const current = await registration.pushManager.getSubscription();
      if (current) {
        await api.delete('/push/subscriptions', { data: { endpoint: current.endpoint } });
        await current.unsubscribe();
        setPushState('ready');
        return;
      }
      const permission = permissionRequest
        ? await permissionRequest
        : 'Notification' in window
          ? Notification.permission
          : 'denied';
      if (permission !== 'granted') {
        setPushState(permission === 'denied' ? 'error' : 'ready');
        return;
      }
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidPublicKey(publicKey),
      });
      await api.post('/push/subscriptions', subscription.toJSON());
      setPushState('subscribed');
    } catch {
      setPushState('error');
    } finally {
      setPushBusy(false);
    }
  }
  const unread = (conversations.data ?? []).filter((item) => Number(item.unreadCount ?? 0) > 0);
  const unreadTotal = unread.reduce((sum, item) => sum + Number(item.unreadCount ?? 0), 0);
  useEffect(() => {
    if (previousUnread.current !== null && unreadTotal > previousUnread.current) {
      setNotificationFlash(true);
      const timer = window.setTimeout(() => setNotificationFlash(false), 1800);
      previousUnread.current = unreadTotal;
      return () => window.clearTimeout(timer);
    }
    previousUnread.current = unreadTotal;
  }, [unreadTotal]);
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'mobile-menu-open' : ''} ${sidebarCollapsed ? 'is-collapsed' : ''}`}>
        <div className="sidebar-top-row">
          <div className="brand">
            <img className="brand-logo" src="/ncut_logo.jpeg" alt="N-CUT Abrasives" />
            <div>
              <strong>N-CUT</strong>
              <span>ABRASIVES SALES</span>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((c) => !c)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {sidebarCollapsed ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              )}
            </svg>
          </button>
        </div>
        <button
          type="button"
          className="mobile-menu-toggle"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMobileMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>
        <div className="sidebar-navigation">
          <nav id="primary-navigation" className="nav-list">
            {navGroups.map((group) => {
              const visibleItems = group.items.filter((item) => !item.adminOnly || user?.role === 'ADMIN');
              if (!visibleItems.length) return null;
              return (
                <div key={group.label}>
                  <div className="nav-group-label">{group.label}</div>
                  {visibleItems.map((item) => (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      title={sidebarCollapsed ? item.label : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                    >
                      <svg
                        className="nav-icon-svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d={item.iconPath} />
                      </svg>
                      <span className="nav-item-label">{item.label}</span>
                      {item.label === 'Leads' && Number(unreadLeads.data ?? 0) > 0 && (
                        <span className="nav-badge" aria-label={`${unreadLeads.data} unread leads`}>
                          {Number(unreadLeads.data) > 99 ? '99+' : unreadLeads.data}
                        </span>
                      )}
                    </NavLink>
                  ))}
                </div>
              );
            })}
          </nav>
          <div className="sidebar-footer">
            <div className="avatar">{user?.name.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <strong>{user?.name}</strong>
              <span>{user?.role === 'ADMIN' ? 'Administrator' : 'Sales representative'}</span>
            </div>
            <button
              type="button"
              className="logout-button"
              aria-label="Log out"
              title="Log out"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              <span aria-hidden="true">↗</span>
              <span className="logout-label">Logout</span>
            </button>
          </div>
        </div>
      </aside>
      <main className="main-panel">
        <header className="topbar">
          <div>
            <div className="topbar-breadcrumbs">
              <span>N-CUT CRM</span>
              <span aria-hidden="true">/</span>
              <strong>{getBreadcrumb(location.pathname)}</strong>
            </div>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="theme-toggle-btn"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" />
                  <path strokeLinecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
                </svg>
              )}
            </button>
            <span className={`live-indicator ${channel.data?.configured ? 'ready' : 'warning'}`} />
            {channel.isLoading
              ? 'Checking WhatsApp'
              : channel.data?.configured
                ? 'WhatsApp configured'
                : 'Setup needed'}
            <span className="topbar-separator">•</span>{' '}
            {new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            {user?.role === 'ADMIN' && pushState !== 'unsupported' && pushState !== 'disabled' && (
              <button
                type="button"
                className="push-notification-toggle"
                onClick={togglePushNotifications}
                disabled={pushBusy || pushState === 'checking'}
                title={
                  pushState === 'error'
                    ? 'Push notifications need browser permission and HTTPS'
                    : pushState === 'install-required'
                      ? 'Install N-CUT on the Home Screen, then enable notifications'
                    : pushState === 'subscribed'
                      ? 'Turn off background notifications'
                      : 'Enable background notifications'
                }
              >
                {pushBusy || pushState === 'checking'
                  ? 'Checking alerts…'
                  : pushState === 'subscribed'
                    ? 'Alerts on'
                    : pushState === 'error'
                      ? 'Alerts unavailable'
                      : pushState === 'install-required'
                        ? 'Install for alerts'
                      : 'Enable alerts'}
              </button>
            )}
            {pushHelpOpen && pushState === 'install-required' && (
              <div className="push-install-help" role="status">
                <strong>Enable iPhone/iPad alerts</strong>
                <p>
                  In Safari, tap Share → Add to Home Screen. Open N-CUT from the Home Screen, then enable alerts here.
                  Web Push requires iOS/iPadOS 16.4 or later.
                </p>
              </div>
            )}
            <div className="notification-menu">
              <button
                type="button"
                className={`notification-bell ${notificationFlash ? 'is-flashing' : ''}`}
                aria-label={
                  conversations.isError
                    ? 'Message notifications unavailable'
                    : `Notifications${unreadTotal ? `, ${unreadTotal} unread messages` : ''}`
                }
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((open) => !open)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
                {unreadTotal > 0 && <span className="notification-count">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
              </button>
              {notificationsOpen && (
                <div className="notification-dropdown">
                  <div className="notification-dropdown-heading">
                    <strong>Messages</strong>
                    <span>{unreadTotal ? `${unreadTotal} unread` : 'All caught up'}</span>
                  </div>
                  {conversations.isError ? (
                    <p className="notification-empty" role="alert">
                      {conversations.error instanceof Error
                        ? conversations.error.message
                        : 'Unable to load message notifications.'}
                    </p>
                  ) : unread.length ? (
                    unread.slice(0, 8).map((conversation) => {
                      const customer = conversation.customerId;
                      const customerRecord =
                        customer && typeof customer === 'object' ? (customer as Record<string, unknown>) : {};
                      const name = String(
                        customerRecord.profileName ??
                          customerRecord.name ??
                          customerRecord.phoneNumber ??
                          'Customer',
                      );
                      return (
                        <button
                          key={conversation._id}
                          className="notification-item"
                          onClick={() => {
                            setNotificationsOpen(false);
                            navigate(`/conversations?conversation=${encodeURIComponent(conversation._id)}`);
                          }}
                        >
                          <span className="notification-item-avatar">{name.slice(0, 1).toUpperCase()}</span>
                          <span>
                            <strong>{name}</strong>
                            <small>
                              {Number(conversation.unreadCount)} new message
                              {Number(conversation.unreadCount) === 1 ? '' : 's'}
                            </small>
                          </span>
                          <span className="notification-unread-dot" />
                        </button>
                      );
                    })
                  ) : (
                    <p className="notification-empty">New customer messages will appear here.</p>
                  )}
                  <button
                    className="notification-footer"
                    onClick={() => {
                      setNotificationsOpen(false);
                      navigate('/conversations');
                    }}
                  >
                    Open conversations
                  </button>
                </div>
              )}
            </div>
            <div className="profile-menu">
              <button
                type="button"
                className="profile-trigger"
                aria-expanded={profileOpen}
                onClick={() => setProfileOpen((open) => !open)}
              >
                <span className="profile-avatar-sm">{user?.name.slice(0, 1).toUpperCase()}</span>
                <span className="hidden sm:inline">{user?.name}</span>
              </button>
              {profileOpen && (
                <div className="profile-dropdown">
                  <div className="profile-dropdown-header">
                    <strong>{user?.name}</strong>
                    <span>{user?.role === 'ADMIN' ? 'Administrator' : 'Sales Representative'}</span>
                  </div>
                  <button
                    type="button"
                    className="profile-dropdown-item"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/account-security');
                    }}
                  >
                    Account security
                  </button>
                  <button
                    type="button"
                    className="profile-dropdown-item"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings/integrations/meta-business');
                    }}
                  >
                    Meta Business integration
                  </button>
                  <button
                    type="button"
                    className="profile-dropdown-item danger"
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                      navigate('/login');
                    }}
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function decodeVapidPublicKey(value: string): ArrayBuffer {
  const padded = value + '='.repeat((4 - (value.length % 4)) % 4);
  const decoded = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const buffer = new ArrayBuffer(decoded.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return buffer;
}
