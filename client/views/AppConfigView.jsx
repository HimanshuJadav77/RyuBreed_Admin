import React, { useCallback, useEffect, useState } from 'react';
import { Save, RefreshCw, AlertTriangle, ShieldCheck, Smartphone, LifeBuoy } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { StatusBadge } from '../components/DataTable';
import { hasPermission } from '../utils/rbac';

const INITIAL_CONFIG = {
  latestAppVersion: '',
  minSupportedVersion: '',
  forceUpdate: false,
  updateUrl: '',
  maxBackupsPerInstitute: 10,
  backupRetentionDays: 90,
  supportEmail: '',
  supportPhone: '',
  supportWhatsapp: '',
  maintenanceMode: false,
  maintenanceMessage: '',
};

export default function AppConfigView({ user, csrfToken, onNotify }) {
  const [config, setConfig] = useState(INITIAL_CONFIG);
  const [initialSnapshot, setInitialSnapshot] = useState(JSON.stringify(INITIAL_CONFIG));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const canManage = hasPermission(user, 'app_config.manage');

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/app-config', { credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load application configuration');
      }
      const c = data.config || data.appConfig || data || {};
      const next = {
        latestAppVersion: c.latestAppVersion || c.latestVersion || '',
        minSupportedVersion: c.minSupportedVersion || c.minVersion || '',
        forceUpdate: Boolean(c.forceUpdate),
        updateUrl: c.updateUrl || c.playStoreUrl || '',
        maxBackupsPerInstitute: Number(c.maxBackupsPerInstitute ?? c.backupLimit ?? 10),
        backupRetentionDays: Number(c.backupRetentionDays ?? 90),
        supportEmail: c.supportEmail || c.support?.email || '',
        supportPhone: c.supportPhone || c.support?.phone || '',
        supportWhatsapp: c.supportWhatsapp || c.support?.whatsapp || '',
        maintenanceMode: Boolean(c.maintenanceMode || c.maintenance?.enabled),
        maintenanceMessage: c.maintenanceMessage || c.maintenance?.message || '',
      };
      setConfig(next);
      setInitialSnapshot(JSON.stringify(next));
    } catch (err) {
      onNotify?.(err.message || 'Unable to load app configuration', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const isDirty = JSON.stringify(config) !== initialSnapshot;

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/app-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ ...config, _csrf: csrfToken }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to save configuration');
      }
      setInitialSnapshot(JSON.stringify(config));
      onNotify?.('Platform configuration saved', 'success');
    } catch (err) {
      onNotify?.(err.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="App Configuration"
        description="Global mobile release versions, backup quotas, support contacts, and maintenance controls."
        meta={
          <StatusBadge
            status={config.maintenanceMode ? 'maintenance' : 'online'}
            label={config.maintenanceMode ? 'Maintenance Active' : 'Normal Operation'}
          />
        }
        actions={
          <>
            <button
              type="button"
              onClick={fetchConfig}
              disabled={loading}
              className="btn btn-md btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Reload
            </button>
            {canManage && (
              <button
                type="button"
                disabled={saving || loading || !isDirty}
                onClick={handleSave}
                className="btn btn-md btn-primary"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : isDirty ? 'Save Changes' : 'Up to Date'}
              </button>
            )}
          </>
        }
      />

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Versioning & Support */}
        <div className="lg:col-span-7 space-y-5">
          <section className="panel overflow-hidden">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-ink-muted" />
                <h2 className="text-sm font-display font-semibold text-ink">
                  App Versioning &amp; Backups
                </h2>
              </div>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="field-label">Latest App Version</label>
                <input
                  type="text"
                  disabled={!canManage || loading}
                  value={config.latestAppVersion}
                  onChange={(e) => setConfig((c) => ({ ...c, latestAppVersion: e.target.value }))}
                  placeholder="2.4.0"
                  className="field-input font-mono text-xs"
                />
              </div>
              <div>
                <label className="field-label">Minimum Supported Version</label>
                <input
                  type="text"
                  disabled={!canManage || loading}
                  value={config.minSupportedVersion}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, minSupportedVersion: e.target.value }))
                  }
                  placeholder="2.0.0"
                  className="field-input font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="field-label">Store / Update URL</label>
                <input
                  type="url"
                  disabled={!canManage || loading}
                  value={config.updateUrl}
                  onChange={(e) => setConfig((c) => ({ ...c, updateUrl: e.target.value }))}
                  placeholder="https://play.google.com/store/apps/details?id=..."
                  className="field-input"
                />
              </div>
              <div>
                <label className="field-label">Max Backups per Institute</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={!canManage || loading}
                  value={config.maxBackupsPerInstitute}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, maxBackupsPerInstitute: Number(e.target.value) }))
                  }
                  className="field-input font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="field-label">Backup Retention (Days)</label>
                <input
                  type="number"
                  min={7}
                  max={3650}
                  disabled={!canManage || loading}
                  value={config.backupRetentionDays}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, backupRetentionDays: Number(e.target.value) }))
                  }
                  className="field-input font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-line flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-ink">Enforce Mandatory Update</p>
                  <p className="text-xs text-ink-secondary">
                    Require users below minimum version to update before continuing.
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!canManage || loading}
                  checked={config.forceUpdate}
                  onChange={(e) => setConfig((c) => ({ ...c, forceUpdate: e.target.checked }))}
                  className="w-4 h-4 rounded accent-brand cursor-pointer"
                />
              </div>
            </div>
          </section>

          <section className="panel overflow-hidden">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <LifeBuoy className="w-4 h-4 text-ink-muted" />
                <h2 className="text-sm font-display font-semibold text-ink">
                  Support Contact Directory
                </h2>
              </div>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="field-label">Support Email</label>
                <input
                  type="email"
                  disabled={!canManage || loading}
                  value={config.supportEmail}
                  onChange={(e) => setConfig((c) => ({ ...c, supportEmail: e.target.value }))}
                  placeholder="support@ryubreed.com"
                  className="field-input"
                />
              </div>
              <div>
                <label className="field-label">Support Phone</label>
                <input
                  type="text"
                  disabled={!canManage || loading}
                  value={config.supportPhone}
                  onChange={(e) => setConfig((c) => ({ ...c, supportPhone: e.target.value }))}
                  placeholder="+91 98765 43210"
                  className="field-input font-mono text-xs"
                />
              </div>
              <div>
                <label className="field-label">WhatsApp Channel</label>
                <input
                  type="text"
                  disabled={!canManage || loading}
                  value={config.supportWhatsapp}
                  onChange={(e) => setConfig((c) => ({ ...c, supportWhatsapp: e.target.value }))}
                  placeholder="+91 98765 43210"
                  className="field-input font-mono text-xs"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right: Maintenance Mode */}
        <div className="lg:col-span-5 space-y-5">
          <section className="panel overflow-hidden">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-ink-muted" />
                <h2 className="text-sm font-display font-semibold text-ink">Maintenance Mode</h2>
              </div>
              <button
                type="button"
                disabled={!canManage || loading}
                onClick={() =>
                  setConfig((c) => ({ ...c, maintenanceMode: !c.maintenanceMode }))
                }
                className={`btn btn-sm ${
                  config.maintenanceMode ? 'btn-warn' : 'btn-secondary'
                }`}
              >
                {config.maintenanceMode ? 'Enabled' : 'Disabled'}
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="field-label">User-Facing Maintenance Notice</label>
                <textarea
                  rows={4}
                  disabled={!canManage || loading}
                  value={config.maintenanceMessage}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, maintenanceMessage: e.target.value }))
                  }
                  placeholder="RyuBreed Academia is undergoing scheduled maintenance. Service will resume shortly."
                  className="field-input"
                />
              </div>

              {/* Live Client Preview */}
              <div className="p-4 rounded-xl bg-elevated border border-line space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  <span>App Banner Preview</span>
                  <span>{config.maintenanceMode ? 'Visible to Users' : 'Hidden'}</span>
                </div>
                <div
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                    config.maintenanceMode
                      ? 'bg-warn/10 border-warn/25 text-warn'
                      : 'bg-surface border-line text-ink-muted'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {config.maintenanceMessage.trim() ||
                      'RyuBreed Academia is undergoing scheduled maintenance. Service will resume shortly.'}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}
