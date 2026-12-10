import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  ArrowUpRight,
  Layers,
  CreditCard,
  Megaphone,
  ArrowLeftRight,
  LifeBuoy,
  ScrollText,
  Server,
  Database,
  Activity,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import { StatusBadge } from '../components/DataTable';
import { hasPermission } from '../utils/rbac';
import { formatDate, formatNumber } from '../utils/format';

export default function DashboardView({ user, onNavigate, onNotify, onWorkerStatus }) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [summary, setSummary] = useState(null);
  const [monitoring, setMonitoring] = useState(null);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const [dashRes, monRes] = await Promise.all([
          fetch('/api/', { credentials: 'same-origin' }),
          fetch('/api/monitoring', { credentials: 'same-origin' }),
        ]);

        const dashJson = await dashRes.json();
        const monJson = monRes.ok ? await monRes.json() : null;

        if (!dashRes.ok || dashJson.success === false) {
          throw new Error(dashJson.error || 'Failed to load dashboard overview');
        }

        const dashPayload = dashJson.data || dashJson.summary || dashJson;
        setSummary(dashPayload);
        const monPayload = monJson?.monitoring || monJson || null;
        setMonitoring(monPayload);
        const workerObj = monPayload?.workerHealth || monPayload?.worker || null;
        if (workerObj) {
          const isUp =
            workerObj.connected === true ||
            workerObj.status === 'healthy' ||
            workerObj.status === 'online' ||
            dashPayload?.workerHealthy === true;
          onWorkerStatus?.({ ...workerObj, connected: isUp });
        } else if (typeof dashPayload?.workerHealthy === 'boolean') {
          onWorkerStatus?.({ connected: dashPayload.workerHealthy, status: dashPayload.workerHealthy ? 'healthy' : 'unavailable' });
        }
      } catch (err) {
        setError(err.message || 'Unable to fetch platform metrics');
        onNotify?.(err.message || 'Failed to refresh overview', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onNotify, onWorkerStatus]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const metrics = summary?.metrics || summary || {};
  const instCounts = monitoring?.instituteCounts || {};
  const totalInstitutes = Number(metrics.totalInstitutes ?? instCounts.total ?? metrics.institutesCount ?? 0);
  const activeSubscriptions = Number(metrics.activeSubscriptions ?? metrics.activeCount ?? 0);
  const activeTrials = Number(metrics.activeTrials ?? metrics.trialCount ?? 0);
  const expiringSoon = Number(
    metrics.trialsExpiringSoon ?? metrics.expiringSoon ?? metrics.expiringCount ?? 0
  );
  const suspendedCount = Number(
    instCounts.suspended ?? metrics.suspendedInstitutes ?? metrics.suspendedCount ?? 0
  );
  const expiredCount = Number(metrics.expiredSubscriptions ?? 0);
  const revokedCount = Number(metrics.revokedSubscriptions ?? 0);

  const planDistribution = Array.isArray(summary?.planDistribution)
    ? summary.planDistribution
    : Array.isArray(metrics?.planDistribution)
    ? metrics.planDistribution
    : [];
  const totalPlanAccounts = planDistribution.reduce(
    (sum, item) => sum + Number(item.count || item.institutes || 0),
    0
  );

  const workerRaw = monitoring?.workerHealth || monitoring?.worker || {};
  const workerOnline =
    workerRaw.connected === true ||
    workerRaw.status === 'online' ||
    workerRaw.status === 'healthy' ||
    metrics.workerHealthy === true;
  const worker = { ...workerRaw, connected: workerOnline };
  const firebaseUp =
    monitoring?.firebaseStatus === 'up' ||
    monitoring?.firebase?.connected === true ||
    monitoring?.firebase?.status === 'healthy';
  const firebase = {
    connected: firebaseUp,
    projectId: monitoring?.firebase?.projectId,
  };
  const jobs = monitoring?.jobCounts || monitoring?.jobs || {};
  const failures = {
    count:
      Number(monitoring?.recentPaymentFailures ?? 0) +
      Number(monitoring?.recentBackupFailures ?? 0) +
      Number(monitoring?.failures?.count ?? 0),
  };

  const quickActions = [
    {
      id: 'institutes',
      label: 'Manage Institutes',
      desc: 'Inspect accounts, plans, rosters, and access controls',
      icon: Building2,
      permission: 'institutes.view',
    },
    {
      id: 'subscriptions',
      label: 'Billing & Renewals',
      desc: 'Track subscriptions, trials, and payment reconciliation',
      icon: CreditCard,
      permission: 'subscriptions.view',
    },
    {
      id: 'plans',
      label: 'Plan Catalog',
      desc: 'Configure pricing tiers, quotas, and module permissions',
      icon: Layers,
      permission: 'plans.view',
    },
    {
      id: 'announcements',
      label: 'Broadcast Notice',
      desc: 'Send targeted in-app banners or push notifications',
      icon: Megaphone,
      permission: 'announcements.view',
    },
    {
      id: 'data-transfer',
      label: 'Import & Export',
      desc: 'Bulk Excel ingestion with validation and full exports',
      icon: ArrowLeftRight,
      permission: 'data_transfer.view',
    },
    {
      id: 'support',
      label: 'Support & Backups',
      desc: 'Run verified backups, inspect notes, and retry jobs',
      icon: LifeBuoy,
      permission: 'support.view',
    },
  ].filter((item) => hasPermission(user, item.permission));

  const greetingName = user?.name || user?.email?.split('@')[0] || 'Administrator';

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${greetingName}`}
        description="Real-time operational summary across institutes, active billing, and backend infrastructure."
        actions={
          <>
            {hasPermission(user, 'audit.view') && (
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="btn btn-md btn-secondary"
              >
                <ScrollText className="w-4 h-4 text-ink-muted" />
                Audit Trail
              </button>
            )}
            <button
              type="button"
              onClick={() => loadDashboard(true)}
              disabled={refreshing || loading}
              className="btn btn-md btn-primary"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </>
        }
      />

      {error && (
        <div className="panel p-4 border-danger/30 bg-danger/5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-danger">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadDashboard(false)}
            className="btn btn-sm btn-secondary"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <section aria-label="Key metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          label="Total Institutes"
          value={formatNumber(totalInstitutes)}
          subtext={
            suspendedCount > 0
              ? `${formatNumber(suspendedCount)} suspended · View directory`
              : 'All registered academic institutes'
          }
          icon={Building2}
          tone="brand"
          loading={loading}
          onClick={hasPermission(user, 'institutes.view') ? () => onNavigate('institutes') : undefined}
        />
        <MetricCard
          label="Active Subscriptions"
          value={formatNumber(activeSubscriptions)}
          subtext="Paid & licensed active plans"
          icon={CheckCircle2}
          tone="ok"
          loading={loading}
          onClick={
            hasPermission(user, 'subscriptions.view') ? () => onNavigate('subscriptions') : undefined
          }
        />
        <MetricCard
          label="Active Trials"
          value={formatNumber(activeTrials)}
          subtext="Institutes evaluating platform"
          icon={Clock}
          tone="default"
          loading={loading}
          onClick={
            hasPermission(user, 'subscriptions.view') ? () => onNavigate('subscriptions') : undefined
          }
        />
        <MetricCard
          label="Expiring Soon"
          value={formatNumber(expiringSoon)}
          subtext="Subscriptions due within 14 days"
          icon={AlertTriangle}
          tone={expiringSoon > 0 ? 'warn' : 'default'}
          loading={loading}
          onClick={
            hasPermission(user, 'subscriptions.view') ? () => onNavigate('subscriptions') : undefined
          }
        />
      </section>

      {/* Main Analytics + Operations Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Plan Distribution & Quick Navigation */}
        <div className="xl:col-span-7 space-y-5">
          {/* Plan Distribution */}
          <section className="panel overflow-hidden">
            <div className="panel-header">
              <div>
                <h2 className="text-sm font-display font-semibold text-ink">
                  Plan Distribution
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Active allocation across subscription tiers
                </p>
              </div>
              {hasPermission(user, 'plans.view') && (
                <button
                  type="button"
                  onClick={() => onNavigate('plans')}
                  className="btn btn-sm btn-ghost text-brand"
                >
                  Manage Plans
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="p-5">
              {loading ? (
                <div className="space-y-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="space-y-2">
                      <div className="flex justify-between">
                        <div className="h-3.5 w-28 bg-subtle rounded animate-pulse" />
                        <div className="h-3.5 w-16 bg-subtle rounded animate-pulse" />
                      </div>
                      <div className="h-2 w-full bg-subtle rounded-full animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : planDistribution.length === 0 ? (
                <p className="text-xs text-ink-muted py-6 text-center">
                  No plan distribution telemetry available yet.
                </p>
              ) : (
                <div className="space-y-4">
                  {planDistribution.map((item, idx) => {
                    const count = Number(item.count || item.institutes || 0);
                    const pct =
                      totalPlanAccounts > 0
                        ? Math.round((count / totalPlanAccounts) * 100)
                        : 0;
                    const name = item.planName || item.name || item.planId || `Tier ${idx + 1}`;
                    return (
                      <div key={item.planId || name} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink">{name}</span>
                          <span className="font-mono tabular-nums text-ink-secondary">
                            {formatNumber(count)}{' '}
                            <span className="text-ink-muted">({pct}%)</span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-subtle overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand transition-all duration-300"
                            style={{ width: `${Math.max(pct, count > 0 ? 3 : 0)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Quick Workspace Access */}
          {quickActions.length > 0 && (
            <section className="panel overflow-hidden">
              <div className="panel-header">
                <div>
                  <h2 className="text-sm font-display font-semibold text-ink">
                    Operations Shortcuts
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Jump directly into core workflows or press <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-subtle border border-line">⌘K</kbd>
                  </p>
                </div>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {quickActions.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      className="group p-3.5 rounded-lg bg-elevated/60 hover:bg-hover border border-line hover:border-line-strong text-left transition-colors flex items-start gap-3"
                    >
                      <span className="w-8 h-8 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0 text-ink-secondary group-hover:text-brand transition-colors">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-ink group-hover:text-brand transition-colors truncate">
                            {item.label}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted group-hover:text-brand shrink-0 transition-colors" />
                        </div>
                        <p className="text-xs text-ink-secondary mt-0.5 line-clamp-2 leading-relaxed">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right: Platform Infrastructure & Health */}
        <div className="xl:col-span-5 space-y-5">
          <section className="panel overflow-hidden">
            <div className="panel-header">
              <div>
                <h2 className="text-sm font-display font-semibold text-ink">
                  Infrastructure Status
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Live diagnostics from Worker API &amp; Firestore
                </p>
              </div>
              {(monitoring?.lastUpdated || monitoring?.checkedAt) && (
                <span className="text-[11px] font-mono text-ink-muted tabular-nums">
                  {formatDate(monitoring.lastUpdated || monitoring.checkedAt, true)}
                </span>
              )}
            </div>

            <div className="divide-y divide-line">
              {/* Worker API */}
              <div className="p-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-subtle border border-line flex items-center justify-center shrink-0 text-ink-secondary">
                    <Server className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">Cloudflare Worker API</p>
                    <p className="text-xs text-ink-secondary mt-0.5 truncate">
                      {worker.latencyMs != null
                        ? `Response latency ${worker.latencyMs} ms`
                        : worker.connected
                        ? 'Gateway verified & responsive'
                        : worker.error || 'License & subscription gateway'}
                    </p>
                  </div>
                </div>
                <StatusBadge
                  status={
                    loading
                      ? 'pending'
                      : worker.connected
                      ? 'online'
                      : 'offline'
                  }
                  label={
                    loading
                      ? 'Checking'
                      : worker.connected
                      ? 'Online'
                      : 'Unreachable'
                  }
                />
              </div>

              {/* Firebase / Firestore */}
              <div className="p-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-subtle border border-line flex items-center justify-center shrink-0 text-ink-secondary">
                    <Database className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">Firebase Firestore</p>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      {firebase.projectId
                        ? `Project: ${firebase.projectId}`
                        : 'Primary directory & audit store'}
                    </p>
                  </div>
                </div>
                <StatusBadge
                  status={
                    loading
                      ? 'pending'
                      : firebase.connected
                      ? 'healthy'
                      : 'error'
                  }
                  label={
                    loading
                      ? 'Checking'
                      : firebase.connected
                      ? 'Connected'
                      : 'Degraded'
                  }
                />
              </div>

              {/* Background Jobs & Failures */}
              <div className="p-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-subtle border border-line flex items-center justify-center shrink-0 text-ink-secondary">
                    <Activity className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">Jobs &amp; Delivery Queue</p>
                    <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
                      {formatNumber(jobs.running ?? jobs.active ?? 0)} running ·{' '}
                      {formatNumber(jobs.failed ?? failures.count ?? 0)} failed
                    </p>
                  </div>
                </div>
                {hasPermission(user, 'support.view') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('support')}
                    className="btn btn-sm btn-ghost text-brand px-2"
                  >
                    Inspect
                  </button>
                )}
              </div>
            </div>

            {/* Institute Health Breakdown */}
            <div className="p-4 bg-subtle/40 border-t border-line grid grid-cols-3 gap-3 text-center">
              <div className="p-2.5 rounded-lg bg-surface border border-line">
                <p className="text-[11px] text-ink-muted uppercase tracking-wider">Active</p>
                <p className="text-lg font-display font-semibold text-ok tabular-nums mt-0.5">
                  {loading ? '—' : formatNumber(activeSubscriptions)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-surface border border-line">
                <p className="text-[11px] text-ink-muted uppercase tracking-wider">Expired</p>
                <p className="text-lg font-display font-semibold text-warn tabular-nums mt-0.5">
                  {loading ? '—' : formatNumber(expiredCount)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-surface border border-line">
                <p className="text-[11px] text-ink-muted uppercase tracking-wider">Revoked</p>
                <p className="text-lg font-display font-semibold text-danger tabular-nums mt-0.5">
                  {loading ? '—' : formatNumber(revokedCount)}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
