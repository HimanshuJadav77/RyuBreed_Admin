import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Copy,
  Archive,
  Edit3,
  Save,
  Layers,
  Check,
  X,
  Trash2,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import DataTable, { StatusBadge } from '../components/DataTable';
import { CopyId } from '../components/EntityCell';
import { ConfirmDialog } from '../components/Modal';
import { hasPermission } from '../utils/rbac';
import { formatCurrency, formatNumber } from '../utils/format';

const DEFAULT_SCREENS = [
  'dashboard',
  'students',
  'batches',
  'attendance',
  'fees',
  'academics',
  'notices',
  'reports',
  'staff',
  'scheduling',
  'settings',
];

const DEFAULT_FEATURE_KEYS = new Set([
  'cloudSync',
  'multiDevice',
  'feeStructures',
  'pdfReceipts',
  'homework',
  'tests',
  'studyMaterials',
  'lessonPlans',
  'whatsappReports',
  'advancedPdfReports',
  'studentIdCards',
  'meritCertificates',
]);

function createEmptyPlan() {
  return {
    id: '',
    name: '',
    description: '',
    price: 999,
    currency: 'INR',
    billingCycle: 'monthly',
    durationDays: 30,
    trialDays: 14,
    status: 'active',
    isPublic: true,
    maxStudents: 250,
    maxStaff: 20,
    maxBatches: 25,
    unlimitedStudents: false,
    unlimitedStaff: false,
    unlimitedBatches: false,
    screens: Object.fromEntries(DEFAULT_SCREENS.map((s) => [s, true])),
    features: {},
    highlightsText: '',
  };
}

function hydratePlanForm(plan) {
  const limits = plan.quotas || plan.limits || {};
  const maxStudents = limits.maxStudents ?? plan.maxStudents ?? 250;
  const maxStaff = limits.maxStaff ?? plan.maxStaff ?? 20;
  const maxBatches = limits.maxBatches ?? plan.maxBatches ?? 25;
  const rawScreens = plan.screenPermissions || plan.screens;
  const screensObj = {};
  for (const s of DEFAULT_SCREENS) {
    if (rawScreens && typeof rawScreens === 'object') {
      const val = rawScreens[s];
      screensObj[s] = val !== false && val !== 'hidden' && val !== 'none' && val !== 'locked';
    } else if (Array.isArray(plan.allowedScreens)) {
      screensObj[s] = plan.allowedScreens.includes(s);
    } else {
      screensObj[s] = true;
    }
  }
  const rawFeatPerms =
    plan.featurePermissions && typeof plan.featurePermissions === 'object'
      ? plan.featurePermissions
      : plan.features && typeof plan.features === 'object' && !Array.isArray(plan.features)
      ? plan.features
      : {};
  const featuresObj = Object.fromEntries(
    Object.entries(rawFeatPerms).map(([k, v]) => [
      k,
      v !== false && v !== 'locked' && v !== 'hidden' && v !== 'none',
    ])
  );
  const highlights = Array.isArray(plan.highlights)
    ? plan.highlights.join('\n')
    : Array.isArray(plan.features)
    ? plan.features.join('\n')
    : '';
  const derivedStatus = plan.archived
    ? 'archived'
    : plan.isActive === false
    ? 'draft'
    : plan.status || 'active';

  return {
    id: plan.id || '',
    name: plan.name || '',
    description: plan.description || '',
    price: Number(plan.price ?? plan.amount ?? 0),
    currency: plan.currency || 'INR',
    billingCycle: plan.billingCycle || 'monthly',
    durationDays: Number(plan.durationDays ?? 30),
    trialDays: Number(plan.trialDays ?? 0),
    status: derivedStatus,
    isPublic: plan.isPublic !== false,
    maxStudents: maxStudents === -1 ? 0 : Number(maxStudents),
    maxStaff: maxStaff === -1 ? 0 : Number(maxStaff),
    maxBatches: maxBatches === -1 ? 0 : Number(maxBatches),
    unlimitedStudents: maxStudents === -1 || maxStudents === null,
    unlimitedStaff: maxStaff === -1 || maxStaff === null,
    unlimitedBatches: maxBatches === -1 || maxBatches === null,
    screens: screensObj,
    features: featuresObj,
    highlightsText: highlights,
  };
}

export default function PlansView({ user, csrfToken, onNotify }) {
  const [plans, setPlans] = useState([]);
  const [featureCatalog, setFeatureCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  const [mode, setMode] = useState('list'); // 'list' | 'create' | 'edit'
  const [editingPlan, setEditingPlan] = useState(null);
  const [form, setForm] = useState(createEmptyPlan);
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState(null);

  const canManage = hasPermission(user, 'plans.manage');

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    try {
      const [plansRes, featRes] = await Promise.all([
        fetch('/api/plans', { credentials: 'same-origin' }),
        fetch('/api/features', { credentials: 'same-origin' }).catch(() => null),
      ]);
      const plansJson = await plansRes.json();
      if (!plansRes.ok || plansJson.success === false) {
        throw new Error(plansJson.error || 'Failed to load plans');
      }
      setPlans(Array.isArray(plansJson.plans) ? plansJson.plans : []);
      if (featRes?.ok) {
        const fJson = await featRes.json();
        setFeatureCatalog(Array.isArray(fJson.features) ? fJson.features : []);
      }
    } catch (err) {
      onNotify?.(err.message || 'Unable to fetch plans', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const postAction = async (url, payload, successMsg) => {
    setSaving(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ ...payload, _csrf: csrfToken }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Operation failed');
      }
      onNotify?.(successMsg || data.message || 'Plan updated', 'success');
      await fetchPlans();
      return data;
    } catch (err) {
      onNotify?.(err.message || 'Request failed', 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const openCreate = () => {
    setEditingPlan(null);
    setForm(createEmptyPlan());
    setMode('create');
  };

  const openEdit = (plan) => {
    setEditingPlan(plan);
    setForm(hydratePlanForm(plan));
    setMode('edit');
  };

  const handleSavePlan = async (event) => {
    event.preventDefault();
    // Client-side validations
    if (!form.name.trim()) {
      onNotify?.('Plan name is required.', 'warning');
      return;
    }
    if (!form.id.trim() && mode === 'create') {
      onNotify?.('Plan ID (slug) is required for new plans.', 'warning');
      return;
    }
    if (form.id.trim() && !/^[a-z][a-z0-9_]*$/.test(form.id.trim())) {
      onNotify?.('Plan ID must be lowercase alphanumeric with underscores only.', 'warning');
      return;
    }
    if (Number(form.price) < 0) {
      onNotify?.('Price must be a non-negative number.', 'warning');
      return;
    }
    if (Number(form.durationDays) < 1) {
      onNotify?.('Duration must be at least 1 day.', 'warning');
      return;
    }
    if (Number(form.trialDays) < 0) {
      onNotify?.('Trial period cannot be negative.', 'warning');
      return;
    }
    if (!form.unlimitedStudents && Number(form.maxStudents) < 0) {
      onNotify?.('Max students must be non-negative (or enable Unlimited).', 'warning');
      return;
    }
    if (!form.unlimitedStaff && Number(form.maxStaff) < 0) {
      onNotify?.('Max staff must be non-negative (or enable Unlimited).', 'warning');
      return;
    }
    if (!form.unlimitedBatches && Number(form.maxBatches) < 0) {
      onNotify?.('Max batches must be non-negative (or enable Unlimited).', 'warning');
      return;
    }

    const quotas = {
      maxStudents: form.unlimitedStudents ? -1 : Number(form.maxStudents) || 0,
      maxStaff: form.unlimitedStaff ? -1 : Number(form.maxStaff) || 0,
      maxBatches: form.unlimitedBatches ? -1 : Number(form.maxBatches) || 0,
    };
    const allowedScreenSet = new Set(DEFAULT_SCREENS);
    const screenPermissions = Object.fromEntries(
      Object.entries(form.screens || {})
        .filter(([k]) => allowedScreenSet.has(k))
        .map(([k, v]) => [
          k,
          typeof v === 'string' ? v : v ? 'full' : 'locked',
        ])
    );
    const allowedFeatureSet = new Set([
      ...DEFAULT_FEATURE_KEYS,
      ...featureCatalog
        .filter((feat) => feat.feature_type !== 'screen')
        .map((feat) => feat.feature_id || feat.key || feat.id)
        .filter((k) => k && !allowedScreenSet.has(k)),
    ]);
    const featurePermissions = Object.fromEntries(
      Object.entries(form.features || {})
        .filter(([k]) => allowedFeatureSet.has(k))
        .map(([k, v]) => [
          k,
          typeof v === 'string' ? v : v ? 'full' : 'locked',
        ])
    );
    const highlights = form.highlightsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload = {
      id: form.id.trim() || undefined,
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price) || 0,
      amount: Number(form.price) || 0,
      currency: form.currency || 'INR',
      billingCycle: form.billingCycle,
      durationDays: Number(form.durationDays) || 30,
      trialDays: Number(form.trialDays) || 0,
      status: form.status,
      isPublic: form.isPublic,
      quotas,
      limits: quotas,
      screenPermissions,
      featurePermissions,
      features: highlights,
      highlights,
    };

    const url =
      mode === 'edit' && editingPlan
        ? `/api/plans/${encodeURIComponent(editingPlan.id)}/update`
        : '/api/plans/create';

    const ok = await postAction(
      url,
      payload,
      mode === 'edit' ? `Updated plan "${payload.name}"` : `Created plan "${payload.name}"`
    );
    if (ok) {
      setMode('list');
      setEditingPlan(null);
    }
  };

  const resolvePlanStatus = (p) =>
    p.archived ? 'archived' : p.isActive === false ? 'draft' : String(p.status || 'active').toLowerCase();

  const filteredPlans = useMemo(() => {
    if (statusFilter === 'all') return plans;
    return plans.filter((p) => resolvePlanStatus(p) === statusFilter);
  }, [plans, statusFilter]);

  const activeCount = plans.filter((p) => resolvePlanStatus(p) === 'active').length;
  const archivedCount = plans.filter((p) => resolvePlanStatus(p) === 'archived').length;

  // ==================== PLAN STUDIO (CREATE / EDIT) ====================
  if (mode === 'create' || mode === 'edit') {
    const enabledScreensCount = Object.values(form.screens).filter(Boolean).length;

    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Plan Catalog"
          onBack={() => {
            setMode('list');
            setEditingPlan(null);
          }}
          title={mode === 'edit' ? `Edit Plan: ${editingPlan?.name}` : 'Create Subscription Plan'}
          description="Configure pricing, resource quotas, screen permissions, and feature entitlements."
          actions={
            <>
              <button
                type="button"
                onClick={() => setMode('list')}
                className="btn btn-md btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSavePlan}
                className="btn btn-md btn-primary"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : mode === 'edit' ? 'Save Plan Changes' : 'Create Plan'}
              </button>
            </>
          }
        />

        <form onSubmit={handleSavePlan} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Identity, Pricing & Quotas */}
          <div className="lg:col-span-7 space-y-5">
            <section className="panel overflow-hidden">
              <div className="panel-header">
                <h2 className="text-sm font-display font-semibold text-ink">Identity &amp; Pricing</h2>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="field-label">Plan Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Pro Academy"
                    className="field-input"
                  />
                </div>
                <div>
                  <label className="field-label">Plan ID (slug)</label>
                  <input
                    type="text"
                    value={form.id}
                    disabled={mode === 'edit'}
                    onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
                    placeholder="pro_monthly"
                    className="field-input font-mono text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="field-label">Description</label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Full-featured tier for growing coaching institutes"
                    className="field-input"
                  />
                </div>
                <div>
                  <label className="field-label">Price</label>
                  <input
                    type="number"
                    min={0}
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                    className="field-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="field-label">Currency</label>
                  <select
                    value={form.currency}
                    onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                    className="field-select w-full"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Billing Cycle</label>
                  <select
                    value={form.billingCycle}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        billingCycle: e.target.value,
                        durationDays: e.target.value === 'yearly' ? 365 : e.target.value === 'quarterly' ? 90 : 30,
                      }))
                    }
                    className="field-select w-full"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Duration (Days)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.durationDays}
                    onChange={(e) => setForm((f) => ({ ...f, durationDays: e.target.value }))}
                    className="field-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="field-label">Trial Period (Days)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.trialDays}
                    onChange={(e) => setForm((f) => ({ ...f, trialDays: e.target.value }))}
                    className="field-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="field-label">Catalog Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    className="field-select w-full"
                  >
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Quotas */}
            <section className="panel overflow-hidden">
              <div className="panel-header">
                <h2 className="text-sm font-display font-semibold text-ink">Resource Quotas</h2>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { key: 'maxStudents', unlimKey: 'unlimitedStudents', label: 'Max Students' },
                  { key: 'maxStaff', unlimKey: 'unlimitedStaff', label: 'Max Staff' },
                  { key: 'maxBatches', unlimKey: 'unlimitedBatches', label: 'Max Batches' },
                ].map((q) => (
                  <div key={q.key} className="p-3 rounded-lg bg-elevated border border-line space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-ink">{q.label}</label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form[q.unlimKey]}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, [q.unlimKey]: e.target.checked }))
                          }
                          className="rounded border-line accent-brand"
                        />
                        Unlimited
                      </label>
                    </div>
                    <input
                      type="number"
                      min={0}
                      disabled={form[q.unlimKey]}
                      value={form[q.unlimKey] ? '' : form[q.key]}
                      placeholder={form[q.unlimKey] ? 'Unlimited' : '0'}
                      onChange={(e) => setForm((f) => ({ ...f, [q.key]: e.target.value }))}
                      className="field-input font-mono tabular-nums py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Highlights */}
            <section className="panel overflow-hidden">
              <div className="panel-header">
                <h2 className="text-sm font-display font-semibold text-ink">Plan Highlights</h2>
                <span className="text-xs text-ink-muted">One feature highlight per line</span>
              </div>
              <div className="p-5">
                <textarea
                  rows={4}
                  value={form.highlightsText}
                  onChange={(e) => setForm((f) => ({ ...f, highlightsText: e.target.value }))}
                  placeholder={'Automated fee reminders\nPriority WhatsApp support\nDaily cloud backups'}
                  className="field-input"
                />
              </div>
            </section>
          </div>

          {/* Right Column: Screen & Feature Matrices */}
          <div className="lg:col-span-5 space-y-5">
            <section className="panel overflow-hidden">
              <div className="panel-header">
                <div>
                  <h2 className="text-sm font-display font-semibold text-ink">
                    Screen Access ({enabledScreensCount}/{DEFAULT_SCREENS.length})
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        screens: Object.fromEntries(DEFAULT_SCREENS.map((s) => [s, true])),
                      }))
                    }
                    className="text-brand hover:underline"
                  >
                    Allow all
                  </button>
                  <span className="text-line-strong">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        screens: Object.fromEntries(DEFAULT_SCREENS.map((s) => [s, false])),
                      }))
                    }
                    className="text-ink-muted hover:text-ink"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="p-4 grid grid-cols-2 gap-2">
                {DEFAULT_SCREENS.map((screen) => {
                  const enabled = form.screens[screen] !== false;
                  return (
                    <button
                      key={screen}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          screens: { ...f.screens, [screen]: !enabled },
                        }))
                      }
                      className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors ${
                        enabled
                          ? 'bg-brand/10 border-brand/25 text-ink'
                          : 'bg-elevated border-line text-ink-muted'
                      }`}
                    >
                      <span className="capitalize truncate">{screen}</span>
                      {enabled ? (
                        <Check className="w-3.5 h-3.5 text-brand shrink-0" />
                      ) : (
                        <X className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {featureCatalog.filter((feat) => feat.feature_type !== 'screen' && !DEFAULT_SCREENS.includes(feat.feature_id || feat.key || feat.id)).length > 0 && (
              <section className="panel overflow-hidden">
                <div className="panel-header">
                  <h2 className="text-sm font-display font-semibold text-ink">
                    Feature Entitlements
                  </h2>
                </div>
                <div className="divide-y divide-line max-h-80 overflow-y-auto">
                  {featureCatalog
                    .filter((feat) => feat.feature_type !== 'screen' && !DEFAULT_SCREENS.includes(feat.feature_id || feat.key || feat.id))
                    .map((feat) => {
                    const key = feat.feature_id || feat.key || feat.id;
                    const label = feat.feature_name || feat.name || key;
                    const enabled = form.features[key] !== false;
                    return (
                      <div
                        key={key}
                        className="px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-ink truncate">
                            {label}
                          </p>
                          <p className="text-[11px] font-mono text-ink-muted truncate">{key}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              features: { ...f.features, [key]: !enabled },
                            }))
                          }
                          className={`btn btn-sm ${enabled ? 'btn-ok' : 'btn-secondary'}`}
                        >
                          {enabled ? 'Included' : 'Excluded'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </form>
      </div>
    );
  }

  // ==================== CATALOG LIST VIEW ====================
  return (
    <div className="space-y-6">
      <PageHeader
        title="Plan Catalog"
        description="Manage subscription tiers, pricing cycles, resource quotas, and screen entitlements."
        actions={
          <>
            <button
              type="button"
              onClick={fetchPlans}
              disabled={loading}
              className="btn btn-md btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canManage && (
              <button type="button" onClick={openCreate} className="btn btn-md btn-primary">
                <Plus className="w-4 h-4" />
                New Plan
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Total Plans" value={formatNumber(plans.length)} icon={Layers} loading={loading} />
        <MetricCard label="Active Tiers" value={formatNumber(activeCount)} tone="ok" loading={loading} />
        <MetricCard label="Archived" value={formatNumber(archivedCount)} loading={loading} />
      </div>

      <DataTable
        columns={[
          {
            key: 'name',
            label: 'Plan',
            sortable: true,
            render: (row) => (
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => canManage && openEdit(row)}
                  className="text-sm font-medium text-ink hover:text-brand text-left block truncate"
                >
                  {row.name}
                </button>
                <CopyId id={row.id} maxLength={20} />
              </div>
            ),
          },
          {
            key: 'price',
            label: 'Pricing',
            sortable: true,
            render: (row) => (
              <div className="font-mono text-xs tabular-nums">
                <span className="font-semibold text-ink">
                  {formatCurrency(row.price ?? row.amount ?? 0, row.currency || 'INR')}
                </span>
                <span className="text-ink-muted"> / {row.billingCycle || 'monthly'}</span>
              </div>
            ),
          },
          {
            key: 'limits',
            label: 'Quotas',
            render: (row) => {
              const l = row.quotas || row.limits || {};
              const stu = l.maxStudents === -1 ? '∞' : l.maxStudents ?? row.maxStudents ?? '—';
              const stf = l.maxStaff === -1 ? '∞' : l.maxStaff ?? row.maxStaff ?? '—';
              const bch = l.maxBatches === -1 ? '∞' : l.maxBatches ?? row.maxBatches;
              return (
                <span className="text-xs font-mono tabular-nums text-ink-secondary">
                  {stu} students · {stf} staff{bch != null ? ` · ${bch} batches` : ''}
                </span>
              );
            },
          },
          {
            key: 'status',
            label: 'Status',
            sortable: true,
            sortValue: (row) => resolvePlanStatus(row),
            render: (row) => <StatusBadge status={resolvePlanStatus(row)} />,
          },
          {
            key: 'actions',
            label: '',
            align: 'right',
            render: (row) =>
              canManage ? (
                <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openEdit(row)}
                    className="btn btn-sm btn-secondary"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        `/api/plans/${encodeURIComponent(row.id)}/duplicate`,
                        {},
                        `Duplicated "${row.name}"`
                      )
                    }
                    title="Duplicate plan"
                    className="btn btn-sm btn-ghost px-2"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        plan: row,
                        title: 'Archive Plan',
                        message: `Archive "${row.name}"? Existing subscribers remain unaffected, but it will no longer be offered for new activations.`,
                      })
                    }
                    title="Archive plan"
                    className="btn btn-sm btn-ghost text-danger px-2"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        plan: row,
                        title: 'Delete Plan',
                        message: `Permanently delete "${row.name}"? This cannot be undone. All plan data will be removed.`,
                        danger: true, // flag for permanent delete
                      })
                    }
                    title="Permanently delete plan"
                    className="btn btn-sm btn-ghost text-danger px-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : null,
          },
        ]}
        data={filteredPlans}
        loading={loading}
        searchPlaceholder="Search plans by name or slug..."
        toolbarLeft={
          <div className="segmented-track">
            {['all', 'active', 'draft', 'archived'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`segmented-item capitalize ${
                  statusFilter === st ? 'segmented-item-active' : 'segmented-item-idle'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        }
      />

      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState?.plan) return;
          const isDelete = confirmState?.danger === true;
          const ok = await postAction(
            `/api/plans/${encodeURIComponent(confirmState.plan.id)}/delete?archive=${isDelete ? 'false' : 'true'}`,
            {},
            isDelete ? `Deleted "${confirmState.plan.name}"` : `Archived "${confirmState.plan.name}"`
          );
          if (ok) setConfirmState(null);
        }}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.danger ? 'Delete Plan' : 'Archive Plan'}
        variant="danger"
        loading={saving}
      />
    </div>
  );
}
