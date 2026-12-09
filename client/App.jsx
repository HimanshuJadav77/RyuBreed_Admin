import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar.jsx';
import Sidebar from './components/Sidebar.jsx';
import DashboardView from './views/DashboardView.jsx';
import InstitutesView from './views/InstitutesView.jsx';
import SubscriptionsView from './views/SubscriptionsView.jsx';
import PlansView from './views/PlansView.jsx';
import FeaturesView from './views/FeaturesView.jsx';
import AppConfigView from './views/AppConfigView.jsx';
import AnnouncementsView from './views/AnnouncementsView.jsx';
import DataTransferView from './views/DataTransferView.jsx';
import SupportView from './views/SupportView.jsx';
import AuditView from './views/AuditView.jsx';
import AdminsView from './views/AdminsView.jsx';
import LoginView from './views/LoginView.jsx';
import { PERMISSIONS, hasPermission } from './utils/rbac.js';

export default function App() {
  const [session, setSession] = useState(null); // { authenticated, user, csrfToken, firebaseConfig }
  const [checkingSession, setCheckingSession] = useState(true);
  const getInitialTab = () => {
    const p = window.location.pathname.replace(/^\//, '').toLowerCase();
    if (['institutes', 'subscriptions', 'plans', 'features', 'app-config', 'announcements', 'data-transfer', 'support', 'audit', 'admins'].includes(p)) {
      return p;
    }
    return 'dashboard';
  };

  const [currentTab, setCurrentTabState] = useState(getInitialTab);

  const setCurrentTab = (tab) => {
    setCurrentTabState(tab);
    const targetUrl = tab === 'dashboard' ? '/' : `/${tab}`;
    if (window.location.pathname !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      const p = window.location.pathname.replace(/^\//, '').toLowerCase();
      setCurrentTabState(['institutes', 'subscriptions', 'plans', 'features', 'app-config', 'announcements', 'data-transfer', 'support', 'audit', 'admins'].includes(p) ? p : 'dashboard');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [workerHealthy, setWorkerHealthy] = useState(true);

  // Tab data states
  const [tabLoading, setTabLoading] = useState(false);
  const [tabError, setTabError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [dashboardData, setDashboardData] = useState(null);
  const [monitoringData, setMonitoringData] = useState(null);
  const [operationalJobs, setOperationalJobs] = useState([]);
  const [institutes, setInstitutes] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [trials, setTrials] = useState([]);
  const [plans, setPlans] = useState([]);
  const [features, setFeatures] = useState([]);
  const [appConfig, setAppConfig] = useState({});
  const [announcements, setAnnouncements] = useState([]);
  const [dataTransferMeta, setDataTransferMeta] = useState(null);
  const [alwaysAccessibleRoutes, setAlwaysAccessibleRoutes] = useState(['/profile', '/subscription']);
  const [auditLogs, setAuditLogs] = useState([]);
  const [admins, setAdmins] = useState([]);

  // Clear messages after 5 seconds
  useEffect(() => {
    if (successMsg || tabError) {
      const timer = setTimeout(() => {
        setSuccessMsg(null);
        setTabError(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [successMsg, tabError]);

  // Fetch initial session
  const checkSession = useCallback(async () => {
    try {
      const res = await fetch('/api/session', {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        setSession(data);
      }
    } catch {
      // Offline or network error
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  // Load data for active tab
  const loadTabData = useCallback(async (tab = currentTab) => {
    setTabLoading(true);
    setTabError(null);
    try {
      if (tab === 'dashboard') {
        const [res, monRes] = await Promise.all([
          fetch('/api/', { headers: { Accept: 'application/json' } }),
          fetch('/api/monitoring', { headers: { Accept: 'application/json' } }),
        ]);
        if (res.status === 401 || monRes.status === 401) {
          await checkSession();
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setDashboardData(json.data || {});
          if (typeof json.data?.workerHealthy === 'boolean') {
            setWorkerHealthy(json.data.workerHealthy);
          }
        }
        if (monRes.ok) {
          const monJson = await monRes.json();
          setMonitoringData(monJson.monitoring || null);
        }
      } else if (tab === 'institutes') {
        const [instRes, plansRes, featRes, subRes, payRes, trialRes] = await Promise.all([
          fetch('/api/institutes', { headers: { Accept: 'application/json' } }),
          fetch('/api/plans', { headers: { Accept: 'application/json' } }),
          fetch('/api/features', { headers: { Accept: 'application/json' } }),
          fetch('/api/subscriptions', { headers: { Accept: 'application/json' } }),
          fetch('/api/payments', { headers: { Accept: 'application/json' } }),
          fetch('/api/trials', { headers: { Accept: 'application/json' } }),
        ]);
        if (
          instRes.status === 401 ||
          plansRes.status === 401 ||
          featRes.status === 401 ||
          subRes.status === 401 ||
          payRes.status === 401 ||
          trialRes.status === 401
        ) {
          await checkSession();
          return;
        }
        if (instRes.ok) {
          const json = await instRes.json();
          setInstitutes(json.institutes || []);
        }
        if (plansRes.ok) {
          const pJson = await plansRes.json();
          setPlans(pJson.plans || []);
        }
        if (featRes.ok) {
          const fJson = await featRes.json();
          setFeatures(fJson.features || []);
          if (Array.isArray(fJson.alwaysAccessibleRoutes)) {
            setAlwaysAccessibleRoutes(fJson.alwaysAccessibleRoutes);
          }
        }
        if (subRes.ok) {
          const subJson = await subRes.json();
          setSubscriptions(subJson.subscriptions || []);
        }
        if (payRes.ok) {
          const payJson = await payRes.json();
          setPayments(payJson.payments || []);
        }
        if (trialRes.ok) {
          const trialJson = await trialRes.json();
          setTrials(trialJson.trials || []);
        }
      } else if (tab === 'subscriptions') {
        const [subRes, plansRes, payRes, trialRes, instRes] = await Promise.all([
          fetch('/api/subscriptions', { headers: { Accept: 'application/json' } }),
          fetch('/api/plans', { headers: { Accept: 'application/json' } }),
          fetch('/api/payments', { headers: { Accept: 'application/json' } }),
          fetch('/api/trials', { headers: { Accept: 'application/json' } }),
          fetch('/api/institutes', { headers: { Accept: 'application/json' } }),
        ]);
        if (subRes.status === 401 || plansRes.status === 401) {
          await checkSession();
          return;
        }
        if (subRes.ok) {
          const json = await subRes.json();
          setSubscriptions(json.subscriptions || []);
        }
        if (plansRes.ok) {
          const pJson = await plansRes.json();
          setPlans(pJson.plans || []);
        }
        if (payRes.ok) {
          const payJson = await payRes.json();
          setPayments(payJson.payments || []);
        }
        if (trialRes.ok) {
          const trJson = await trialRes.json();
          setTrials(trJson.trials || []);
        }
        if (instRes.ok) {
          const iJson = await instRes.json();
          setInstitutes(iJson.institutes || []);
        }
      } else if (tab === 'plans') {
        const res = await fetch('/api/plans', { headers: { Accept: 'application/json' } });
        if (res.status === 401) {
          await checkSession();
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setPlans(json.plans || []);
        }
      } else if (tab === 'features') {
        const res = await fetch('/api/features', { headers: { Accept: 'application/json' } });
        if (res.status === 401) {
          await checkSession();
          return;
        }
        if (res.status === 403) {
          const errJson = await res.json().catch(() => ({}));
          setTabError(errJson.error || 'Access denied.');
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setFeatures(json.features || []);
          if (Array.isArray(json.alwaysAccessibleRoutes)) {
            setAlwaysAccessibleRoutes(json.alwaysAccessibleRoutes);
          }
        }
      } else if (tab === 'app-config') {
        const res = await fetch('/api/app-config', { headers: { Accept: 'application/json' } });
        if (res.status === 401) {
          await checkSession();
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setAppConfig(json.config || {});
        }
      } else if (tab === 'announcements') {
        const [annRes, instRes, planRes] = await Promise.all([
          fetch('/api/announcements', { headers: { Accept: 'application/json' } }),
          fetch('/api/institutes', { headers: { Accept: 'application/json' } }),
          fetch('/api/plans', { headers: { Accept: 'application/json' } }),
        ]);
        if (annRes.status === 401 || instRes.status === 401 || planRes.status === 401) {
          await checkSession();
          return;
        }
        if (annRes.ok) {
          const json = await annRes.json();
          setAnnouncements(json.announcements || []);
        }
        if (instRes.ok) {
          const iJson = await instRes.json();
          setInstitutes(iJson.institutes || []);
        }
        if (planRes.ok) {
          const pJson = await planRes.json();
          setPlans(pJson.plans || []);
        }
      } else if (tab === 'data-transfer') {
        const [metaRes, instRes] = await Promise.all([
          fetch('/api/data-transfer', { headers: { Accept: 'application/json' } }),
          fetch('/api/institutes', { headers: { Accept: 'application/json' } }),
        ]);
        if (metaRes.status === 401 || instRes.status === 401) {
          await checkSession();
          return;
        }
        if (metaRes.ok) {
          const metaJson = await metaRes.json();
          setDataTransferMeta(metaJson);
        }
        if (instRes.ok) {
          const instJson = await instRes.json();
          setInstitutes(instJson.institutes || []);
        }
      } else if (tab === 'support') {
        const [instRes, jobsRes] = await Promise.all([
          fetch('/api/institutes', { headers: { Accept: 'application/json' } }),
          fetch('/api/jobs', { headers: { Accept: 'application/json' } }),
        ]);
        if (instRes.status === 401 || jobsRes.status === 401) {
          await checkSession();
          return;
        }
        if (instRes.ok) {
          const instJson = await instRes.json();
          setInstitutes(instJson.institutes || []);
        }
        if (jobsRes.ok) {
          const jJson = await jobsRes.json();
          setOperationalJobs(jJson.jobs || []);
        }
      } else if (tab === 'audit') {
        const [res, instRes, adminsRes] = await Promise.all([
          fetch('/api/audit', { headers: { Accept: 'application/json' } }),
          fetch('/api/institutes', { headers: { Accept: 'application/json' } }),
          fetch('/api/admins', { headers: { Accept: 'application/json' } }),
        ]);
        if (res.status === 401) {
          await checkSession();
          return;
        }
        if (res.status === 403) {
          const errJson = await res.json().catch(() => ({}));
          setTabError(errJson.error || 'Access denied.');
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setAuditLogs(json.logs || []);
        }
        // Optional lookups: name resolution for institute/actor columns.
        if (instRes.ok) {
          const iJson = await instRes.json().catch(() => ({}));
          if (Array.isArray(iJson.institutes)) setInstitutes(iJson.institutes);
        }
        if (adminsRes.ok) {
          const aJson = await adminsRes.json().catch(() => ({}));
          if (Array.isArray(aJson.admins)) setAdmins(aJson.admins);
        }
      } else if (tab === 'admins') {
        const res = await fetch('/api/admins', { headers: { Accept: 'application/json' } });
        if (res.status === 401) {
          await checkSession();
          return;
        }
        if (res.status === 403) {
          const errJson = await res.json().catch(() => ({}));
          setTabError(errJson.error || 'Super Admin privileges required.');
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setAdmins(json.admins || []);
        }
      }
    } catch (e) {
      setTabError('Failed to fetch data: ' + e.message);
    } finally {
      setTabLoading(false);
    }
  }, [currentTab, checkSession]);

  useEffect(() => {
    if (session?.authenticated) {
      loadTabData(currentTab);
    }
  }, [session?.authenticated, currentTab, loadTabData]);

  // Handle Login via Firebase REST Auth -> /auth/login
  const handleLogin = async ({ email, password }) => {
    const apiKey = session?.firebaseConfig?.apiKey;
    if (!apiKey) {
      throw new Error('Firebase configuration not available. Please refresh.');
    }

    // Authenticate with Firebase REST API
    const authUrl = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`;
    const fbRes = await fetch(authUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    });

    const fbData = await fbRes.json();
    if (!fbRes.ok || !fbData.idToken) {
      const msg = fbData.error?.message || 'Invalid email or password.';
      throw new Error(msg.replace(/_/g, ' '));
    }

    // Exchange ID token with session
    const csrfToken = session?.csrfToken;
    const loginRes = await fetch('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': csrfToken,
        Accept: 'application/json',
      },
      body: JSON.stringify({
        idToken: fbData.idToken,
        _csrf: csrfToken,
      }),
    });

    const loginData = await loginRes.json();
    if (!loginRes.ok) {
      throw new Error(loginData.error || 'Authentication denied. You may lack administrative privileges.');
    }

    await checkSession();
    setCurrentTab('dashboard');
  };

  // Handle Logout
  const handleLogout = async () => {
    try {
      const csrfToken = session?.csrfToken;
      await fetch('/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken || '',
          Accept: 'application/json',
        },
        body: JSON.stringify({ _csrf: csrfToken || '' }),
      });
    } finally {
      setSession(null);
      await checkSession();
    }
  };

  // Perform Mutation Action
  const handleAction = async (endpoint, payload, method = 'POST') => {
    setTabError(null);
    setSuccessMsg(null);
    const csrfToken = session?.csrfToken;

    const upperMethod = (method || 'POST').toUpperCase();
    const res = await fetch(endpoint, {
      method: upperMethod,
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': csrfToken,
        Accept: 'application/json',
      },
      body: upperMethod === 'GET' || upperMethod === 'HEAD'
        ? undefined
        : JSON.stringify({
            ...(payload || {}),
            _csrf: csrfToken,
          }),
    });

    const data = await res.json();
    if (!res.ok || data.success === false) {
      const err = data.error || 'Operation failed.';
      setTabError(err);
      throw new Error(err);
    }

    setSuccessMsg(data.message || 'Operation executed successfully.');
    await loadTabData(currentTab);
    return data;
  };

  // Initial loading state
  if (checkingSession) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-zinc-500 font-mono">Initializing console...</span>
        </div>
      </div>
    );
  }

  // Unauthenticated view
  if (!session?.authenticated) {
    return (
      <LoginView
        onLogin={handleLogin}
        error={tabError}
      />
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      {/* Top Navbar */}
      <Navbar
        user={session.user}
        onLogout={handleLogout}
        workerHealthy={workerHealthy}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
      />

      {/* Main Shell (Sidebar + Content) */}
      <div className="flex-1 flex w-full">
        <Sidebar
          user={session.user}
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main className="admin-canvas flex-1 p-4 md:p-8 max-w-7xl mx-auto w-full overflow-y-auto scroll-smooth">
          <div key={currentTab} className="admin-page">
          {currentTab === 'dashboard' && (
            <DashboardView
              data={dashboardData}
              monitoring={monitoringData}
              onNavigate={setCurrentTab}
              onRefresh={() => loadTabData('dashboard')}
              loading={tabLoading}
            />
          )}

          {currentTab === 'institutes' && (
            <InstitutesView
              institutes={institutes}
              plans={plans}
              features={features}
              subscriptions={subscriptions}
              payments={payments}
              trials={trials}
              user={session.user}
              csrfToken={session.csrfToken || ''}
              onRefresh={() => loadTabData('institutes')}
              onAction={handleAction}
              loading={tabLoading}
              error={tabError}
              successMsg={successMsg}
            />
          )}

          {currentTab === 'subscriptions' && (
            <SubscriptionsView
              subscriptions={subscriptions}
              payments={payments}
              trials={trials}
              plans={plans}
              institutes={institutes}
              user={session.user}
              onAction={handleAction}
              loading={tabLoading}
              error={tabError}
              successMsg={successMsg}
            />
          )}

          {currentTab === 'plans' && (
            <PlansView
              plans={plans}
              user={session.user}
              onAction={handleAction}
              loading={tabLoading}
              error={tabError}
              successMsg={successMsg}
            />
          )}

          {currentTab === 'features' && (
            <FeaturesView
              features={features}
              alwaysAccessibleRoutes={alwaysAccessibleRoutes}
              user={session.user}
              onRefresh={() => loadTabData('features')}
              onAction={handleAction}
              loading={tabLoading}
              error={tabError}
              successMsg={successMsg}
            />
          )}

          {currentTab === 'app-config' && (
            <AppConfigView
              config={appConfig}
              user={session.user}
              onRefresh={() => loadTabData('app-config')}
              onAction={handleAction}
              loading={tabLoading}
              error={tabError}
              successMsg={successMsg}
            />
          )}

          {currentTab === 'announcements' && (
            <AnnouncementsView
              announcements={announcements}
              institutes={institutes}
              plans={plans}
              csrfToken={session.csrfToken || ''}
              user={session.user}
              onAction={handleAction}
              loading={tabLoading}
              error={tabError}
              successMsg={successMsg}
            />
          )}

          {currentTab === 'data-transfer' && (
            <DataTransferView
              user={session.user}
              institutes={institutes}
              csrfToken={session.csrfToken || ''}
              metadata={dataTransferMeta}
              onRefresh={() => loadTabData('data-transfer')}
              error={tabError}
              successMsg={successMsg}
            />
          )}

          {currentTab === 'support' && (
            <SupportView
              user={session.user}
              institutes={institutes}
              csrfToken={session.csrfToken || ''}
              jobs={operationalJobs}
              onRefreshJobs={() => loadTabData('support')}
            />
          )}

          {currentTab === 'audit' && (
            <AuditView
              logs={auditLogs}
              institutes={institutes}
              admins={admins}
              loading={tabLoading}
              error={tabError}
            />
          )}

          {currentTab === 'admins' &&
            hasPermission(session.user, PERMISSIONS.MANAGE_ADMINS) && (
              <AdminsView
                admins={admins}
                currentUser={session.user}
                onAction={handleAction}
                loading={tabLoading}
                error={tabError}
                successMsg={successMsg}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

