import React, { useMemo, useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { isSuperAdmin } from '../utils/rbac.js';
import { ArrowLeft, RefreshCw, AlertTriangle, Lock } from 'lucide-react';

const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export default function FeaturesView({
  features = [],
  alwaysAccessibleRoutes = ['/profile', '/subscription'],
  user,
  onRefresh,
  onAction,
  loading,
  error,
  successMsg,
}) {
  const canEdit = isSuperAdmin(user);
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedFeature, setSelectedFeature] = useState(null);

  // Edit state inside DetailsDialog
  const [editName, setEditName] = useState('');
  const [editMinVersion, setEditMinVersion] = useState('1.0.0');
  const [editEnabled, setEditEnabled] = useState(true);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const categories = useMemo(() => {
    const set = new Set(features.map((f) => f.category).filter(Boolean));
    return Array.from(set).sort();
  }, [features]);

  const screenCount = useMemo(
    () => features.filter((f) => f.feature_type === 'screen').length,
    [features]
  );
  const featureCount = useMemo(
    () => features.filter((f) => f.feature_type !== 'screen').length,
    [features]
  );

  const filteredRows = useMemo(() => {
    return features.filter((f) => {
      if (typeFilter !== 'all' && f.feature_type !== typeFilter) return false;
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      return true;
    });
  }, [features, typeFilter, categoryFilter]);

  const openFeature = (feature) => {
    setSelectedFeature(feature);
    setEditName(feature.feature_name || '');
    setEditMinVersion(feature.minimum_app_version || '1.0.0');
    setEditEnabled(feature.enabled !== false);
    setConfirmDisable(false);
    setLocalError(null);
    setSubmitting(false);
  };

  const closeDialog = () => {
    setSelectedFeature(null);
    setConfirmDisable(false);
    setLocalError(null);
    setSubmitting(false);
  };

  const isDisablingGlobally =
    selectedFeature && selectedFeature.enabled !== false && editEnabled === false;

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedFeature || !canEdit) return;
    setLocalError(null);

    if (!editName.trim()) {
      setLocalError('Feature display name is required.');
      return;
    }
    if (!SEMVER_RE.test(editMinVersion.trim())) {
      setLocalError('Minimum app version must follow X.Y.Z semantic versioning (e.g. 1.0.0).');
      return;
    }
    if (isDisablingGlobally && !confirmDisable) {
      setLocalError('Please confirm the global disable impact before saving.');
      return;
    }

    setSubmitting(true);
    try {
      await onAction('/api/features/update', {
        features: {
          [selectedFeature.feature_id]: {
            feature_name: editName.trim(),
            minimum_app_version: editMinVersion.trim(),
            enabled: editEnabled,
          },
        },
      });
      closeDialog();
    } catch (err) {
      setLocalError(err.message || 'Failed to update feature.');
      setSubmitting(false);
    }
  };

  const columns = [
    {
      key: 'feature_name',
      label: 'Feature',
      sortable: true,
      render: (row) => (
        <div>
          <div className="font-medium text-zinc-200">{row.feature_name}</div>
          <div className="font-mono text-[11px] text-zinc-500">{row.feature_id}</div>
        </div>
      ),
    },
    {
      key: 'feature_type',
      label: 'Type',
      sortable: true,
      render: (row) => (
        <span className="inline-flex px-2 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-300 border border-zinc-700 capitalize">
          {row.feature_type}
        </span>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      sortable: true,
      render: (row) => <span className="capitalize text-zinc-300">{row.category}</span>,
    },
    {
      key: 'enabled',
      label: 'Status',
      sortable: true,
      sortValue: (row) => (row.enabled !== false ? '1_enabled' : '0_disabled'),
      render: (row) =>
        row.enabled !== false ? (
          <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
            Enabled
          </span>
        ) : (
          <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-red-950/60 text-red-400 border border-red-800/40">
            Disabled
          </span>
        ),
    },
    {
      key: 'minimum_app_version',
      label: 'Min version',
      sortable: true,
      render: (row) => (
        <span className="font-mono text-[11px] text-zinc-300">v{row.minimum_app_version}</span>
      ),
    },
    {
      key: 'supported_actions',
      label: 'Capabilities',
      render: (row) => (
        <span className="font-mono text-[11px] text-zinc-400">
          {(row.supported_actions || []).join(', ')}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openFeature(row);
          }}
          className="px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px]"
        >
          {canEdit ? 'Configure' : 'Details'}
        </button>
      ),
    },
  ];

  const isInlineFeature = Boolean(selectedFeature);

  return (
    <div className="space-y-5 max-w-7xl">
      {!isInlineFeature && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-zinc-800/80">
            <div>
              <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Features</h1>
              <p className="text-xs text-zinc-400 mt-1">
                Screen and feature availability. Always accessible:{' '}
                <span className="font-mono text-zinc-300">{alwaysAccessibleRoutes.join(', ')}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>

          {!canEdit && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/50 text-xs text-zinc-400">
              <Lock size={14} className="text-zinc-500 shrink-0" />
              <span>Read-only view. Only Super Admin can modify global feature availability or minimum versions.</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 text-emerald-300 text-xs">
              {successMsg}
            </div>
          )}

          <DataTable
            rows={filteredRows}
            columns={columns}
            rowKey={(r) => r.feature_id}
            searchPlaceholder="Search by feature ID, name, or route..."
            searchFields={['feature_id', 'feature_name', 'route_key', 'category']}
            filters={[
              {
                id: 'type',
                label: 'Feature type',
                value: typeFilter,
                onChange: setTypeFilter,
                options: [
                  { value: 'all', label: 'All types' },
                  { value: 'screen', label: `Screens (${screenCount})` },
                  { value: 'feature', label: `Features (${featureCount})` },
                ],
              },
              {
                id: 'category',
                label: 'Category',
                value: categoryFilter,
                onChange: setCategoryFilter,
                options: [
                  { value: 'all', label: 'All categories' },
                  ...categories.map((c) => ({ value: c, label: c.charAt(0).toUpperCase() + c.slice(1) })),
                ],
              },
            ]}
            loading={loading}
            emptyMessage="No features match the selected filters."
            pageSize={25}
            onRowClick={openFeature}
          />
        </>
      )}

      {isInlineFeature && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={closeDialog}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 shrink-0"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-zinc-100 tracking-tight truncate">
                  {selectedFeature.feature_name}
                </h1>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono">
                  ID: {selectedFeature.feature_id} • Type: {selectedFeature.feature_type}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={closeDialog}
                className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-200"
              >
                {canEdit ? 'Cancel' : 'Close'}
              </button>
              {canEdit && (
                <button
                  type="submit"
                  form="feature-edit-form"
                  disabled={submitting}
                  className={`px-4 py-1.5 rounded-lg font-medium text-white disabled:opacity-50 ${
                    isDisablingGlobally
                      ? 'bg-red-600 hover:bg-red-500'
                      : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  {submitting
                    ? 'Saving...'
                    : isDisablingGlobally
                      ? 'Disable feature'
                      : 'Save changes'}
                </button>
              )}
            </div>
          </div>

          <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-900/40">
            <form id="feature-edit-form" onSubmit={handleSave} className="space-y-4">
              {localError && (
                <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">
                  {localError}
                </div>
              )}

            {/* Registry metadata */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg border border-zinc-800 bg-zinc-950/60">
              <div>
                <div className="text-[11px] text-zinc-500">Feature ID</div>
                <div className="font-mono text-zinc-200 mt-0.5">{selectedFeature.feature_id}</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Type</div>
                <div className="capitalize text-zinc-200 mt-0.5">{selectedFeature.feature_type}</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Route key</div>
                <div className="font-mono text-zinc-200 mt-0.5">{selectedFeature.route_key || 'Sub-feature'}</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Category</div>
                <div className="capitalize text-zinc-200 mt-0.5">{selectedFeature.category}</div>
              </div>
            </div>

            <div>
              <div className="text-[11px] text-zinc-500 mb-1">Supported actions</div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedFeature.supported_actions || []).map((act) => (
                  <span
                    key={act}
                    className="px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 font-mono text-[11px] text-zinc-300"
                  >
                    {act}
                  </span>
                ))}
              </div>
            </div>

            {/* Editable metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-800">
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Name *</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Min app version *</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  required
                  placeholder="1.0.0"
                  value={editMinVersion}
                  onChange={(e) => setEditMinVersion(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200 disabled:opacity-60"
                />
              </div>
            </div>

            {/* Global enablement */}
            <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-medium text-zinc-200">Global availability</div>
                  <div className="text-[11px] text-zinc-400">
                    When disabled, this feature is locked across all plans and institutes.
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={editEnabled}
                  onChange={(e) => {
                    setEditEnabled(e.target.checked);
                    setConfirmDisable(false);
                  }}
                />
              </label>

              {isDisablingGlobally && (
                <div className="p-3 rounded-lg border border-amber-800/60 bg-amber-950/30 space-y-2">
                  <div className="flex items-start gap-2 text-amber-300">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">Disable impact</div>
                      <p className="text-[11px] text-amber-200/80 mt-0.5">
                        Disabling <strong>{selectedFeature.feature_id}</strong> locks it across all plans and
                        institutes until re-enabled. Existing records are preserved.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-amber-200">
                    <input
                      type="checkbox"
                      checked={confirmDisable}
                      onChange={(e) => setConfirmDisable(e.target.checked)}
                    />
                    <span>I understand this locks {selectedFeature.feature_id} for all institutes.</span>
                  </label>
                </div>
              )}
            </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

