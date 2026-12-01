import React from 'react';
import MetricCard from '../components/MetricCard.jsx';
import { ArrowUpRight, ShieldCheck, Zap, RefreshCw } from 'lucide-react';

export default function DashboardView({ data, monitoring = null, onNavigate, onRefresh, loading }) {
  const {
    totalInstitutes = 0,
    activeSubscriptions = 0,
    activeTrials = 0,
    expiredSubscriptions = 0,
    revokedSubscriptions = 0,
    unsubscribedInstitutes = 0,
    trialsExpiringSoon = 0,
    totalRevenue = 0,
    activePlansCount = 0,
    totalPlansCount = 0,
    planDistribution = [],
  } = data || {};

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Executive overview</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Real-time subscriber distribution, revenue, dynamic plans, and daily backup controls.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 text-xs font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Primary Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Total institutes"
          value={totalInstitutes}
          note={`${unsubscribedInstitutes} unsubscribed • ${revokedSubscriptions} revoked`}
        />
        <MetricCard
          label="Active subscriptions"
          value={activeSubscriptions}
          note={`${activePlansCount} active plan(s) of ${totalPlansCount} total`}
          highlight={true}
        />
        <MetricCard
          label="Active trials"
          value={activeTrials}
          note={trialsExpiringSoon > 0 ? `${trialsExpiringSoon} expiring within 7 days` : '7-day one-time evaluation'}
        />
        <MetricCard
          label="Total platform revenue"
          value={totalRevenue}
          formatCurrency={true}
          note="Verified Razorpay settlements"
        />
      </div>

      {/* Second Row: Live Plan Distribution & Quick Routing */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Dynamic Plan Distribution & Safeguards */}
        <div className="lg:col-span-2 rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-200">Active subscriptions by dynamic plan</h2>
            <span className="text-[11px] font-mono text-zinc-500">Database-Driven Entitlements</span>
          </div>

          {planDistribution && planDistribution.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {planDistribution.map((item) => (
                <div
                  key={item.planId}
                  className="p-3 rounded-lg border border-zinc-800/60 bg-zinc-900/50 flex items-center justify-between"
                >
                  <div>
                    <div className="text-zinc-200 font-medium">{item.planName || item.planId}</div>
                    <div className="text-[10px] font-mono text-zinc-500">{item.planId}</div>
                  </div>
                  <div className="text-lg font-bold font-mono text-indigo-300 tabular-nums">
                    {item.count}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-lg border border-zinc-800/60 bg-zinc-900/40 text-xs text-zinc-500">
              No active subscriber plan counts recorded yet.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-zinc-800/60">
            <div className="p-3 rounded-lg border border-zinc-800/60 bg-zinc-900/50 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-300 font-medium">
                <ShieldCheck size={14} className="text-emerald-400" />
                <span>Signed daily license cache</span>
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Clients verify at most once daily via Worker and enforce exact expiry locally.
              </p>
            </div>

            <div className="p-3 rounded-lg border border-zinc-800/60 bg-zinc-900/50 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-300 font-medium">
                <Zap size={14} className="text-indigo-400" />
                <span>Daily backup/restore protection</span>
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Combined cloud backup & restore operations are authoritatively bounded per institute per day.
              </p>
            </div>
          </div>
        </div>

        {/* Quick Operations Actions */}
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-5 space-y-4 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200 mb-1">Quick management</h2>
            <p className="text-xs text-zinc-500 mb-4">Direct shortcuts to live backend workflows.</p>

            <div className="space-y-2">
              <button
                onClick={() => onNavigate('institutes')}
                className="w-full flex items-center justify-between p-2.5 rounded-lg border border-zinc-800/60 bg-zinc-900/60 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
              >
                <span>Directory & grant access</span>
                <ArrowUpRight size={14} className="text-zinc-400" />
              </button>

              <button
                onClick={() => onNavigate('plans')}
                className="w-full flex items-center justify-between p-2.5 rounded-lg border border-zinc-800/60 bg-zinc-900/60 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
              >
                <span>Dynamic plan CRUD</span>
                <ArrowUpRight size={14} className="text-zinc-400" />
              </button>

              <button
                onClick={() => onNavigate('audit')}
                className="w-full flex items-center justify-between p-2.5 rounded-lg border border-zinc-800/60 bg-zinc-900/60 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
              >
                <span>Inspect audit logs</span>
                <ArrowUpRight size={14} className="text-zinc-400" />
              </button>
            </div>
          </div>

          <div className="text-[11px] text-zinc-500 font-mono pt-3 border-t border-zinc-800/60">
            {expiredSubscriptions > 0 ? (
              <span className="text-amber-400">{expiredSubscriptions} expired subscription(s) recorded.</span>
            ) : (
              <span className="text-zinc-500">All current subscriptions in good standing.</span>
            )}
          </div>
        </div>
      </div>

      {/* System Monitoring (Real Measured Telemetry) */}
      <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-200">System Health & Operational Monitoring</h2>
          <span className="text-[11px] font-mono text-zinc-500">
            {monitoring?.lastUpdated
              ? `Updated: ${new Date(monitoring.lastUpdated).toLocaleTimeString('en-IN')}`
              : 'Monitoring telemetry unavailable'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-zinc-800/60 bg-zinc-900/50">
            <div className="text-zinc-400">Admin Backend</div>
            <div className="text-sm font-semibold text-emerald-400 mt-0.5">
              {monitoring?.adminHealth?.status || 'unavailable'}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              {monitoring?.adminHealth?.uptimeSeconds != null ? `Uptime ${monitoring.adminHealth.uptimeSeconds}s` : '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-zinc-800/60 bg-zinc-900/50">
            <div className="text-zinc-400">Worker API</div>
            <div className={`text-sm font-semibold mt-0.5 ${monitoring?.workerHealth?.status === 'up' ? 'text-emerald-400' : 'text-amber-400'}`}>
              {monitoring?.workerHealth?.status || 'unavailable'}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              {monitoring?.workerHealth?.latencyMs != null ? `${monitoring.workerHealth.latencyMs} ms` : 'Unavailable'}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-zinc-800/60 bg-zinc-900/50">
            <div className="text-zinc-400">Firebase Connectivity</div>
            <div className={`text-sm font-semibold mt-0.5 ${monitoring?.firebaseStatus === 'up' ? 'text-emerald-400' : 'text-amber-400'}`}>
              {monitoring?.firebaseStatus || 'unavailable'}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              {monitoring?.instituteCounts
                ? `${monitoring.instituteCounts.active} active / ${monitoring.instituteCounts.suspended} susp / ${monitoring.instituteCounts.archived} arch`
                : '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-zinc-800/60 bg-zinc-900/50">
            <div className="text-zinc-400">Failures & Jobs</div>
            <div className="text-sm font-semibold text-zinc-200 mt-0.5">
              {monitoring ? `${monitoring.recentPaymentFailures} pay / ${monitoring.recentBackupFailures} bkp` : 'unavailable'}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono">
              {monitoring?.jobCounts
                ? `Jobs: ${monitoring.jobCounts.running} run / ${monitoring.jobCounts.failed} fail`
                : '—'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
