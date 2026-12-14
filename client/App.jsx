import React, { useCallback, useEffect, useRef, useState } from 'react';
import Sidebar, { ALL_NAV_ITEMS } from './components/Sidebar';
import Navbar from './components/Navbar';
import CommandPalette from './components/CommandPalette';
import ToastContainer from './components/ToastContainer';
import useTheme from './hooks/useTheme';
import { getDefaultTab, hasPermission } from './utils/rbac';

import LoginView from './views/LoginView';
import DashboardView from './views/DashboardView';
import InstitutesView from './views/InstitutesView';
import SubscriptionsView from './views/SubscriptionsView';
import PlansView from './views/PlansView';
import FeaturesView from './views/FeaturesView';
import AppConfigView from './views/AppConfigView';
import AnnouncementsView from './views/AnnouncementsView';
import DataTransferView from './views/DataTransferView';
import SupportView from './views/SupportView';
import AuditView from './views/AuditView';
import AdminsView from './views/AdminsView';

const TAB_PATH_MAP = {
  dashboard: '/',
  institutes: '/institutes',
  subscriptions: '/subscriptions',
  plans: '/plans',
  features: '/features',
  'app-config': '/app-config',
  announcements: '/announcements',
  'data-transfer': '/data-transfer',
  support: '/support',
  audit: '/audit',
  admins: '/admins',
};

function resolveTabFromPath(pathname) {
  const clean = String(pathname || '/')
    .replace(/^\/(console|app)(\/|$)/, '/')
    .replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/dashboard') return 'dashboard';
  const segment = clean.slice(1).split('/')[0];
  if (TAB_PATH_MAP[segment]) return segment;
  return 'dashboard';
}

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [sessionLoading, setSessionLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState('');
  const [firebaseConfig, setFirebaseConfig] = useState(null);

  const [activeTab, setActiveTab] = useState(() => resolveTabFromPath(window.location.pathname));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('ryubreed-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [workerStatus, setWorkerStatus] = useState(null);
  const [toasts, setToasts] = useState([]);
  const toastIdRef = useRef(0);

  const refreshWorkerHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/worker/health', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = await res.json();
      setWorkerStatus({
        connected: Boolean(data.connected ?? data.workerHealthy),
        status: data.status || (data.connected ? 'ok' : 'offline'),
        latencyMs: data.latencyMs,
        error: data.error || null,
      });
    } catch {
      setWorkerStatus({ connected: false, status: 'offline', error: 'Worker health check failed' });
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return undefined;
    refreshWorkerHealth();
    const timer = setInterval(refreshWorkerHealth, 30000);
    return () => clearInterval(timer);
  }, [authenticated, refreshWorkerHealth]);

  const notify = useCallback((message, type = 'info', title = '') => {
    if (!message) return;
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, message: String(message), type, title }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, type === 'error' ? 6000 : 4000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch('/api/session', { credentials: 'same-origin' });
      const data = await res.json();
      setAuthenticated(Boolean(data.authenticated));
      setUser(data.user || null);
      setCsrfToken(data.csrfToken || '');
      setFirebaseConfig(data.firebaseConfig || null);

      if (data.authenticated && data.user) {
        setActiveTab((prev) => {
          const navItem = ALL_NAV_ITEMS.find((item) => item.id === prev);
          if (navItem && hasPermission(data.user, navItem.permission)) {
            return prev;
          }
          return getDefaultTab(data.user) || 'dashboard';
        });
      }
    } catch {
      setAuthenticated(false);
    } finally {
      setSessionLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // Global Cmd+K / Ctrl+K shortcut for command palette
  useEffect(() => {
    if (!authenticated) return undefined;
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authenticated]);

  // Sync browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = resolveTabFromPath(window.location.pathname);
      setActiveTab(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Poll lightweight worker connectivity once authenticated
  useEffect(() => {
    if (!authenticated || !hasPermission(user, 'dashboard.view')) return undefined;
    let active = true;
    fetch('/api/monitoring', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const mon = data.monitoring || data;
        const w = mon.workerHealth || mon.worker;
        if (w) setWorkerStatus(w);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authenticated, user]);

  const handleSelectTab = useCallback(
    (tabId) => {
      const navItem = ALL_NAV_ITEMS.find((item) => item.id === tabId);
      if (navItem && user && !hasPermission(user, navItem.permission)) {
        notify('You do not have permission to access this section.', 'warning');
        return;
      }
      setActiveTab(tabId);
      const basePrefix = window.location.pathname.startsWith('/console')
        ? '/console'
        : window.location.pathname.startsWith('/app')
        ? '/app'
        : '';
      const suffix = TAB_PATH_MAP[tabId] || '/';
      const targetUrl = basePrefix
        ? suffix === '/'
          ? basePrefix
          : `${basePrefix}${suffix}`
        : suffix;
      if (window.location.pathname !== targetUrl) {
        window.history.pushState({ tab: tabId }, '', targetUrl);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [user, notify]
  );

  const handleToggleCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ryubreed-sidebar-collapsed', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await fetch('/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        body: JSON.stringify({ _csrf: csrfToken }),
        credentials: 'same-origin',
      });
    } catch {
      // Proceed to clear client state regardless
    }
    setAuthenticated(false);
    setUser(null);
    setWorkerStatus(null);
    await loadSession();
    notify('Signed out of RyuBreed Admin Console.', 'info');
  }, [csrfToken, loadSession, notify]);

  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/public/images/app_icon.png"
            alt="RyuBreed"
            className="w-10 h-10 rounded-xl border border-line"
          />
          <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
            <span className="w-3.5 h-3.5 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
            <span>Loading operations console...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <>
        <LoginView
          csrfToken={csrfToken}
          firebaseConfig={firebaseConfig}
          theme={theme}
          onToggleTheme={toggleTheme}
          onLoginSuccess={async () => {
            await loadSession();
            notify('Signed in successfully.', 'success');
          }}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const sharedProps = {
    user,
    csrfToken,
    onNavigate: handleSelectTab,
    onNotify: notify,
    onWorkerStatus: setWorkerStatus,
  };

  const renderView = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView {...sharedProps} />;
      case 'institutes':
        return <InstitutesView {...sharedProps} />;
      case 'subscriptions':
        return <SubscriptionsView {...sharedProps} />;
      case 'plans':
        return <PlansView {...sharedProps} />;
      case 'features':
        return <FeaturesView {...sharedProps} />;
      case 'app-config':
        return <AppConfigView {...sharedProps} />;
      case 'announcements':
        return <AnnouncementsView {...sharedProps} />;
      case 'data-transfer':
        return <DataTransferView {...sharedProps} />;
      case 'support':
        return <SupportView {...sharedProps} />;
      case 'audit':
        return <AuditView {...sharedProps} />;
      case 'admins':
        return <AdminsView {...sharedProps} />;
      default:
        return <DashboardView {...sharedProps} />;
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        user={user}
        onLogout={handleLogout}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Navbar
          activeTab={activeTab}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenCommandPalette={() => setCommandOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
          workerStatus={workerStatus}
          onRefreshWorker={refreshWorkerHealth}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div key={activeTab} className="console-page">
            {renderView()}
          </div>
        </main>
      </div>

      <CommandPalette
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        user={user}
        onSelectTab={handleSelectTab}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
