import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, ToggleLeft, AlertTriangle } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import DataTable, { StatusBadge } from '../components/DataTable';
import { hasPermission } from '../utils/rbac';
import { formatNumber } from '../utils/format';

const SEMVER_REGEX = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

export default function FeaturesView({ user, csrfToken, onNotify }) {
  const [features, setFeatures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedFeature, setSelectedFeature] = useState(null);
  const [form, setForm] = useState({
    key: '',
    name: '',
    description: '',
    enabled: true,
    minAppVersion: '',
    category: 'core',
  });
  const [saving, setSaving] = useState(false);

  const canManage = hasPermission(user, 'features.manage');

  const fetchFeatures = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/features', { credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load feature flags');
      }
      setFeatures(Array.isArray(data.features) ? data.features : []);
    } catch (err) {
      onNotify?.(err.message || 'Unable to load features', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchFeatures();
  }, [fetchFeatures]);

  const categories = useMemo(() => {
    const set = new Set(features.map((f) => f.category || 'core'));
    return ['all', ...Array.from(set)];
  }, [features]);

  const filtered = useMemo(() => {
    if (categoryFilter === 'all') return features;
    return features.filter((f) => (f.category || 'core') === categoryFilter);
  }, [features, categoryFilter]);

  const enabledCount = features.filter((f) => f.enabled !== false && f.globallyEnabled !== false).length;

  const openConfig = (feat) => {
    const key = feat.feature_id || feat.key || feat.id || '';
    setSelectedFeature(feat);
    setForm({
      key,
      name: feat.feature_name || feat.name || key,
      description: feat.description || '',
      enabled: feat.enabled !== false && feat.globallyEnabled !== false,
      minAppVersion: feat.minimum_app_version || feat.minAppVersion || '',
      category: feat.category || 'core',
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (form.minAppVersion.trim() && !SEMVER_REGEX.test(form.minAppVersion.trim())) {
      onNotify?.('Minimum app version must follow semver format (e.g. 2.4.0).', 'warning');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/features/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          key: form.key,
          featureKey: form.key,
          name: form.name.trim(),
          description: form.description.trim(),
          enabled: form.enabled,
          globallyEnabled: form.enabled,
          minAppVersion: form.minAppVersion.trim() || null,
          category: form.category,
          _csrf: csrfToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to update feature');
      }
      onNotify?.(`Updated feature "${form.name}"`, 'success');
      setSelectedFeature(null);
      await fetchFeatures();
    } catch (err) {
      onNotify?.(err.message || 'Unable to save feature', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (selectedFeature) {
    const versionInvalid =
      form.minAppVersion.trim().length > 0 && !SEMVER_REGEX.test(form.minAppVersion.trim());

    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Feature Registry"
          onBack={() => setSelectedFeature(null)}
          title={form.name || form.key}
          meta={<StatusBadge status={form.enabled ? 'enabled' : 'disabled'} />}
          description={`Feature key: ${form.key}`}
          actions={
            canManage && (
              <button
                type="button"
                disabled={saving || versionInvalid}
                onClick={handleSave}
                className="btn btn-md btn-primary"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Configuration'}
              </button>
            )
          }
        />

        <form onSubmit={handleSave} className="max-w-2xl space-y-5">
          <div className="panel p-5 space-y-4">
            <div>
              <label className="field-label">Display Name</label>
              <input
                type="text"
                value={form.name}
                disabled={!canManage}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="field-input"
              />
            </div>

            <div>
              <label className="field-label">Description</label>
              <textarea
                rows={3}
                value={form.description}
                disabled={!canManage}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="field-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="field-label">Category</label>
                <input
                  type="text"
                  value={form.category}
                  disabled={!canManage}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="field-input"
                />
              </div>
              <div>
                <label className="field-label">Min App Version (Semver)</label>
                <input
                  type="text"
                  value={form.minAppVersion}
                  disabled={!canManage}
                  onChange={(e) => setForm((f) => ({ ...f, minAppVersion: e.target.value }))}
                  placeholder="e.g. 2.1.0"
                  className={`field-input font-mono text-xs ${
                    versionInvalid ? 'border-danger focus:border-danger' : ''
                  }`}
                />
                {versionInvalid && (
                  <p className="text-[11px] text-danger mt-1">
                    Must follow major.minor.patch format (e.g. 2.1.0)
                  </p>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-line flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-ink">Global Availability</p>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Controls whether this capability is active across all eligible institutes.
                </p>
              </div>
              <button
                type="button"
                disabled={!canManage}
                onClick={() => setForm((f) => ({ ...f, enabled: !f.enabled }))}
                className={`btn btn-sm ${form.enabled ? 'btn-ok' : 'btn-danger'}`}
              >
                {form.enabled ? 'Enabled Globally' : 'Disabled Globally'}
              </button>
            </div>

            {!form.enabled && (
              <div className="p-3.5 rounded-lg bg-warn/10 border border-warn/25 text-xs text-warn flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Disabling a feature globally immediately blocks access for all institutes regardless of their active plan tier.
                </span>
              </div>
            )}
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feature Flags"
        description="Global capability switches and minimum mobile app version constraints."
        actions={
          <button
            type="button"
            onClick={fetchFeatures}
            disabled={loading}
            className="btn btn-md btn-secondary"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Total Flags" value={formatNumber(features.length)} icon={ToggleLeft} loading={loading} />
        <MetricCard label="Globally Enabled" value={formatNumber(enabledCount)} tone="ok" loading={loading} />
        <MetricCard
          label="Disabled"
          value={formatNumber(features.length - enabledCount)}
          tone={features.length - enabledCount > 0 ? 'warn' : 'default'}
          loading={loading}
        />
      </div>

      <DataTable
        rowKey={(row, idx) => row.feature_id || row.key || row.id || idx}
        columns={[
          {
            key: 'feature_name',
            label: 'Feature',
            sortable: true,
            sortValue: (row) => row.feature_name || row.name || row.feature_id || row.key || '',
            render: (row) => (
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink truncate">
                  {row.feature_name || row.name || row.feature_id || row.key}
                </p>
                <p className="text-xs font-mono text-ink-muted truncate">
                  {row.feature_id || row.key || row.id}
                </p>
              </div>
            ),
          },
          {
            key: 'category',
            label: 'Category',
            sortable: true,
            render: (row) => (
              <span className="text-xs text-ink-secondary capitalize">
                {row.category || 'core'}
                {row.feature_type ? ` · ${row.feature_type}` : ''}
              </span>
            ),
          },
          {
            key: 'minAppVersion',
            label: 'Min Version',
            render: (row) => (
              <span className="font-mono text-xs tabular-nums text-ink-secondary">
                {row.minimum_app_version || row.minAppVersion || 'Any'}
              </span>
            ),
          },
          {
            key: 'enabled',
            label: 'State',
            sortable: true,
            sortValue: (row) => (row.enabled !== false && row.globallyEnabled !== false ? 1 : 0),
            render: (row) => (
              <StatusBadge
                status={row.enabled !== false && row.globallyEnabled !== false ? 'enabled' : 'disabled'}
              />
            ),
          },
          {
            key: 'actions',
            label: '',
            align: 'right',
            render: (row) => (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openConfig(row);
                }}
                className="btn btn-sm btn-secondary"
              >
                Configure
              </button>
            ),
          },
        ]}
        data={filtered}
        loading={loading}
        onRowClick={(row) => openConfig(row)}
        searchPlaceholder="Search feature flags by name or key..."
        toolbarLeft={
          <div className="segmented-track overflow-x-auto max-w-full">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`segmented-item capitalize ${
                  categoryFilter === cat ? 'segmented-item-active' : 'segmented-item-idle'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        }
      />
    </div>
  );
}
