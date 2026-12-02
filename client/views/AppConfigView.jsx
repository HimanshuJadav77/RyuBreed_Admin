import React, { useEffect, useState } from 'react';
import { isSuperAdmin } from '../utils/rbac.js';
import { Check, AlertTriangle, RefreshCw, Lock } from 'lucide-react';

const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export default function AppConfigView({
  config = {},
  user = null,
  onRefresh,
  onAction,
  loading,
  error,
  successMsg,
}) {
  const canEdit = isSuperAdmin(user);
  const [minVer, setMinVer] = useState(config.minimumSupportedAppVersion || '1.0.0');
  const [latestVer, setLatestVer] = useState(config.latestRecommendedAppVersion || '1.0.0');
  const [maintenanceMode, setMaintenanceMode] = useState(config.maintenanceMode === true);
  const [maintenanceMsg, setMaintenanceMsg] = useState(config.maintenanceMessage || '');
  const [supportEmail, setSupportEmail] = useState(config.supportEmail || '');
  const [supportPhone, setSupportPhone] = useState(config.supportPhone || '');
  const [helpUrl, setHelpUrl] = useState(config.helpUrl || '');
  const [backupLimit, setBackupLimit] = useState(config.defaultDailyBackupLimit ?? 3);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMinVer(config.minimumSupportedAppVersion || '1.0.0');
    setLatestVer(config.latestRecommendedAppVersion || '1.0.0');
    setMaintenanceMode(config.maintenanceMode === true);
    setMaintenanceMsg(config.maintenanceMessage || '');
    setSupportEmail(config.supportEmail || '');
    setSupportPhone(config.supportPhone || '');
    setHelpUrl(config.helpUrl || '');
    setBackupLimit(config.defaultDailyBackupLimit ?? 3);
  }, [config]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit) return;
    setLocalError(null);

    if (!SEMVER_RE.test(minVer.trim()) || !SEMVER_RE.test(latestVer.trim())) {
      setLocalError('App versions must follow X.Y.Z format (e.g. 1.0.0).');
      return;
    }
    if (helpUrl.trim() && !/^https?:\/\/.+/.test(helpUrl.trim())) {
      setLocalError('Help URL must start with http:// or https://.');
      return;
    }

    setSubmitting(true);
    try {
      await onAction('/api/app-config', {
        config: {
          minimumSupportedAppVersion: minVer.trim(),
          latestRecommendedAppVersion: latestVer.trim(),
          maintenanceMode,
          maintenanceMessage: maintenanceMsg.trim(),
          supportEmail: supportEmail.trim(),
          supportPhone: supportPhone.trim(),
          helpUrl: helpUrl.trim(),
          defaultDailyBackupLimit: Number(backupLimit),
        },
      });
    } catch (err) {
      setLocalError(err.message || 'Failed to save configuration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">App configuration</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Client versions, maintenance mode, and support contact details.
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {!canEdit && (
        <div className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/50 text-xs text-zinc-400">
          <Lock size={14} className="text-zinc-500 shrink-0" />
          <span>Read-only view. Only Super Admin can update global application configuration.</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-lg border border-emerald-800/50 bg-emerald-950/30 text-emerald-300 text-xs flex items-center gap-2">
          <Check size={14} />
          <span>{successMsg}</span>
        </div>
      )}
      {(error || localError) && (
        <div className="p-3 rounded-lg border border-red-800/50 bg-red-950/30 text-red-300 text-xs flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{localError || error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900/40 p-5 text-xs">
        <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Versions & limits</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Minimum supported version *</label>
            <input
              type="text"
              disabled={!canEdit}
              required
              value={minVer}
              onChange={(e) => setMinVer(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200 disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Latest recommended version *</label>
            <input
              type="text"
              disabled={!canEdit}
              required
              value={latestVer}
              onChange={(e) => setLatestVer(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200 disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Daily backup limit (0–100)</label>
            <input
              type="number"
              min="0"
              max="100"
              disabled={!canEdit}
              value={backupLimit}
              onChange={(e) => setBackupLimit(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200 disabled:opacity-60"
            />
          </div>
        </div>

        <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 pt-3 border-t border-zinc-800">Support contact</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Support email</label>
            <input
              type="email"
              disabled={!canEdit}
              placeholder="support@ryubreed.com"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200 disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Support phone</label>
            <input
              type="text"
              disabled={!canEdit}
              placeholder="+91 ..."
              value={supportPhone}
              onChange={(e) => setSupportPhone(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200 disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Help center URL</label>
            <input
              type="url"
              disabled={!canEdit}
              placeholder="https://help.ryubreed.com"
              value={helpUrl}
              onChange={(e) => setHelpUrl(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200 disabled:opacity-60"
            />
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Maintenance</div>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="font-medium text-zinc-200">Maintenance mode</div>
              <div className="text-[11px] text-zinc-400">
                Essential routes stay accessible: {(config.essentialMaintenanceRoutes || ['/profile', '/subscription', '/settings']).join(', ')}.
              </div>
            </div>
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
            />
          </label>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Maintenance message</label>
            <input
              type="text"
              disabled={!canEdit}
              maxLength={500}
              placeholder="Scheduled maintenance in progress..."
              value={maintenanceMsg}
              onChange={(e) => setMaintenanceMsg(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200 disabled:opacity-60"
            />
          </div>
        </div>

        {canEdit && (
          <div className="flex justify-end pt-2 border-t border-zinc-800">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

