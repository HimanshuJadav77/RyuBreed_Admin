import React, { useMemo, useState } from 'react';
import DataTable, { StatusBadge } from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { isSuperAdmin } from '../utils/rbac.js';
import { ArrowLeft, Check, AlertTriangle, Plus, Copy, Edit3, Eye, Archive, Power, Lock } from 'lucide-react';

const SCREEN_KEYS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'students', label: 'Students' },
  { key: 'batches', label: 'Batches' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'fees', label: 'Fees' },
  { key: 'academics', label: 'Academics' },
  { key: 'notices', label: 'Notices' },
  { key: 'reports', label: 'Reports' },
  { key: 'staff', label: 'Staff' },
  { key: 'scheduling', label: 'Scheduling' },
  { key: 'settings', label: 'Settings' },
];

const FEATURE_GROUPS = [
  {
    category: 'Sync & Access',
    items: [
      { key: 'cloudSync', label: 'Cloud Sync' },
      { key: 'multiDevice', label: 'Multi-Device Access' },
    ],
  },
  {
    category: 'Operations & Billing',
    items: [
      { key: 'feeStructures', label: 'Fee Structures' },
      { key: 'pdfReceipts', label: 'PDF Receipts' },
      { key: 'studentIdCards', label: 'Student ID Cards' },
    ],
  },
  {
    category: 'Academics',
    items: [
      { key: 'homework', label: 'Homework' },
      { key: 'tests', label: 'Tests & Exams' },
      { key: 'studyMaterials', label: 'Study Materials' },
      { key: 'lessonPlans', label: 'Lesson Plans' },
    ],
  },
  {
    category: 'Communication & Reports',
    items: [
      { key: 'whatsappReports', label: 'WhatsApp Reports' },
      { key: 'advancedPdfReports', label: 'Performance PDF Reports' },
      { key: 'meritCertificates', label: 'Merit Certificates' },
    ],
  },
];

const FEATURE_KEYS = FEATURE_GROUPS.flatMap((g) => g.items);

const CURRENCIES = [
  { code: 'INR', symbol: '₹' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
];

function formatQuotaVal(v) {
  if (v === undefined || v === null || Number(v) < 0 || Number(v) >= 999999) {
    return 'Unlimited';
  }
  return String(v);
}

function buildEmptyForm(nextOrder = 1) {
  const screenPermissions = {};
  SCREEN_KEYS.forEach((s) => {
    screenPermissions[s.key] = 'full';
  });
  const featurePermissions = {};
  FEATURE_KEYS.forEach((f) => {
    featurePermissions[f.key] = 'full';
  });
  return {
    id: '',
    name: '',
    description: '',
    price: 99,
    annualPrice: 948,
    currency: 'INR',
    currencySymbol: '₹',
    durationDays: 30,
    displayOrder: nextOrder,
    badgeText: '',
    isActive: true,
    isTrialDefault: false,
    maxStudents: 150,
    unlimitedStudents: false,
    maxBatches: 10,
    unlimitedBatches: false,
    maxStaff: 5,
    unlimitedStaff: false,
    dailyBackupRestoreLimit: 3,
    featuresText: '',
    screenPermissions,
    featurePermissions,
  };
}

function planToForm(plan) {
  const q = plan.quotas || {};
  const maxSt = q.maxStudents ?? -1;
  const maxBa = q.maxBatches ?? -1;
  const maxSf = q.maxStaff ?? -1;
  return {
    id: plan.id || '',
    name: plan.name || '',
    description: plan.description || '',
    price: plan.price ?? plan.priceINR ?? 99,
    annualPrice: plan.annualPrice ?? plan.annualPriceINR ?? 948,
    currency: plan.currency || 'INR',
    currencySymbol: plan.currencySymbol || '₹',
    durationDays: plan.durationDays || 30,
    displayOrder: plan.displayOrder || 1,
    badgeText: plan.badgeText || '',
    isActive: plan.isActive !== false,
    isTrialDefault: plan.isTrialDefault === true,
    maxStudents: maxSt < 0 ? 150 : maxSt,
    unlimitedStudents: maxSt < 0 || maxSt >= 999999,
    maxBatches: maxBa < 0 ? 10 : maxBa,
    unlimitedBatches: maxBa < 0 || maxBa >= 999999,
    maxStaff: maxSf < 0 ? 5 : maxSf,
    unlimitedStaff: maxSf < 0 || maxSf >= 999999,
    dailyBackupRestoreLimit: q.dailyBackupRestoreLimit ?? 3,
    featuresText: (plan.features || []).join('\n'),
    screenPermissions: { ...buildEmptyForm().screenPermissions, ...(plan.screenPermissions || {}) },
    featurePermissions: { ...buildEmptyForm().featurePermissions, ...(plan.featurePermissions || {}) },
  };
}

export default function PlansView({
  plans = [],
  user = null,
  onAction,
  loading,
  error,
  successMsg,
}) {
  const canManagePlans = isSuperAdmin(user);
  const [statusFilter, setStatusFilter] = useState('active_or_inactive'); // 'active_or_inactive' | 'all' | 'active' | 'inactive' | 'archived'
  const [modalMode, setModalMode] = useState(null); // 'create' | 'edit' | 'view' | 'confirm_status'
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [pendingStatusAction, setPendingStatusAction] = useState(null); // { plan, type: 'toggle' | 'archive' }
  const [form, setForm] = useState(() => buildEmptyForm(1));
  const [confirmSaveImpact, setConfirmSaveImpact] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const visiblePlans = useMemo(() => {
    return plans
      .filter((p) => {
        if (statusFilter === 'active_or_inactive') return !p.archived;
        if (statusFilter === 'active') return !p.archived && p.isActive !== false;
        if (statusFilter === 'inactive') return !p.archived && p.isActive === false;
        if (statusFilter === 'archived') return Boolean(p.archived);
        return true;
      })
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
  }, [plans, statusFilter]);

  const openCreate = () => {
    setLocalError(null);
    setSelectedPlan(null);
    setConfirmSaveImpact(false);
    setForm(buildEmptyForm(plans.length + 1));
    setModalMode('create');
  };

  const openEdit = (plan) => {
    setLocalError(null);
    setSelectedPlan(plan);
    setConfirmSaveImpact(false);
    setForm(planToForm(plan));
    setModalMode('edit');
  };

  const openView = (plan) => {
    setLocalError(null);
    setSelectedPlan(plan);
    setModalMode('view');
  };

  const closeModal = () => {
    setModalMode(null);
    setSelectedPlan(null);
    setPendingStatusAction(null);
    setConfirmSaveImpact(false);
    setLocalError(null);
    setSubmitting(false);
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    if (!canManagePlans) return;
    setLocalError(null);

    if (!form.id.trim() || !/^[a-zA-Z0-9_-]{2,64}$/.test(form.id.trim())) {
      setLocalError('Plan ID must be 2–64 characters (letters, numbers, underscores, or hyphens).');
      return;
    }
    if (!form.name.trim()) {
      setLocalError('Plan display name is required.');
      return;
    }
    if (Number(form.price) < 1 || Number(form.annualPrice) < 1) {
      setLocalError('Base price and annual price must be at least 1.');
      return;
    }
    if (modalMode === 'edit' && !confirmSaveImpact) {
      setLocalError('Confirm the plan update impact summary before saving.');
      return;
    }

    const payload = {
      id: form.id.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      annualPrice: Number(form.annualPrice),
      currency: form.currency,
      currencySymbol: form.currencySymbol,
      durationDays: Number(form.durationDays),
      displayOrder: Number(form.displayOrder) || 1,
      badgeText: form.badgeText.trim(),
      isActive: form.isActive,
      isTrialDefault: form.isTrialDefault,
      quotas: {
        maxStudents: form.unlimitedStudents ? -1 : Number(form.maxStudents),
        maxBatches: form.unlimitedBatches ? -1 : Number(form.maxBatches),
        maxStaff: form.unlimitedStaff ? -1 : Number(form.maxStaff),
        dailyBackupRestoreLimit: Number(form.dailyBackupRestoreLimit),
      },
      features: form.featuresText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      screenPermissions: form.screenPermissions,
      featurePermissions: form.featurePermissions,
    };

    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        await onAction('/api/plans/create', payload);
      } else if (modalMode === 'edit' && selectedPlan) {
        await onAction(`/api/plans/${encodeURIComponent(selectedPlan.id)}/update`, payload);
      }
      closeModal();
    } catch (err) {
      setLocalError(err.message || 'Failed to save plan.');
      setSubmitting(false);
    }
  };

  const handleConfirmStatusAction = async () => {
    if (!pendingStatusAction || !canManagePlans) return;
    const { plan, type } = pendingStatusAction;
    setSubmitting(true);
    setLocalError(null);
    try {
      if (type === 'toggle') {
        await onAction(`/api/plans/${encodeURIComponent(plan.id)}/status`, {
          isActive: !plan.isActive,
        });
      } else if (type === 'archive') {
        await onAction(`/api/plans/${encodeURIComponent(plan.id)}/delete?archive=true`, {
          archiveOnly: true,
        });
      }
      closeModal();
    } catch (err) {
      setLocalError(err.message || 'Status update failed.');
      setSubmitting(false);
    }
  };

  const handleDuplicate = async (plan) => {
    if (!canManagePlans) return;
    await onAction(`/api/plans/${encodeURIComponent(plan.id)}/duplicate`, {});
  };

  const enabledScreenCount = SCREEN_KEYS.filter(
    (s) => form.screenPermissions[s.key] !== 'locked'
  ).length;
  const enabledFeatureCount = FEATURE_KEYS.filter(
    (f) => form.featurePermissions[f.key] !== 'locked'
  ).length;

  const columns = [
    {
      key: 'name',
      label: 'Plan',
      sortable: true,
      render: (plan) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-zinc-200">{plan.name}</span>
            {plan.isTrialDefault && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-950/60 text-sky-400 border border-sky-800/40">
                Trial Default
              </span>
            )}
          </div>
          <div className="font-mono text-[11px] text-zinc-500">
            {plan.id} • v{plan.version || 1} • order #{plan.displayOrder ?? 1}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (p) => (p.archived ? 'archived' : p.isActive !== false ? 'active' : 'inactive'),
      render: (plan) => (
        <StatusBadge status={plan.archived ? 'archived' : plan.isActive !== false ? 'active' : 'inactive'}>
          {plan.archived ? 'Archived' : plan.isActive !== false ? 'Active' : 'Inactive'}
        </StatusBadge>
      ),
    },
    {
      key: 'price',
      label: 'Pricing',
      align: 'right',
      sortable: true,
      render: (plan) => {
        const sym = plan.currencySymbol || '₹';
        return (
          <div className="font-mono text-[11px]">
            <span className="text-zinc-200 font-semibold">
              {sym}{plan.price ?? plan.priceINR ?? 0}
            </span>
            <span className="text-zinc-500">/{plan.durationDays || 30}d</span>
            <div className="text-zinc-500 text-[10px]">
              {sym}{plan.annualPrice ?? plan.annualPriceINR ?? 0}/yr ({plan.currency || 'INR'})
            </div>
          </div>
        );
      },
    },
    {
      key: 'quotas',
      label: 'Quotas',
      render: (plan) => {
        const q = plan.quotas || {};
        return (
          <span className="font-mono text-[11px] text-zinc-300">
            {formatQuotaVal(q.maxStudents)} st • {formatQuotaVal(q.maxBatches)} ba • {formatQuotaVal(q.maxStaff)} sf
          </span>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (plan) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openView(plan);
            }}
            title="View details"
            className="p-1.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300"
          >
            <Eye size={13} />
          </button>
          {canManagePlans && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEdit(plan);
                }}
                title="Edit plan"
                className="p-1.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-indigo-300"
              >
                <Edit3 size={13} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDuplicate(plan);
                }}
                title="Duplicate plan"
                className="p-1.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300"
              >
                <Copy size={13} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingStatusAction({ plan, type: 'toggle' });
                  setLocalError(null);
                  setModalMode('confirm_status');
                }}
                title={plan.isActive !== false ? 'Deactivate' : 'Activate'}
                className="p-1.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-amber-300"
              >
                <Power size={13} />
              </button>
              {!plan.archived && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingStatusAction({ plan, type: 'archive' });
                    setLocalError(null);
                    setModalMode('confirm_status');
                  }}
                  title="Archive plan"
                  className="p-1.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-amber-300"
                >
                  <Archive size={13} />
                </button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  const isInlineEditor = modalMode === 'create' || modalMode === 'edit';
  const isInlineView = modalMode === 'view' && Boolean(selectedPlan);
  const isInlineScreen = isInlineEditor || isInlineView;

  return (
    <div className="space-y-5 max-w-7xl">
      {!isInlineScreen && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-zinc-800/80">
            <div>
              <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Plans</h1>
              <p className="text-xs text-zinc-400 mt-1">
                Subscription catalog, quotas, and feature access. One-time 7-day trial; no free plan.
              </p>
            </div>
            {canManagePlans && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
              >
                <Plus size={14} />
                <span>Create plan</span>
              </button>
            )}
          </div>

          {!canManagePlans && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/50 text-xs text-zinc-400">
              <Lock size={14} className="text-zinc-500 shrink-0" />
              <span>Read-only catalog view. Only Super Admin can create, modify, activate, or archive plans.</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg border border-emerald-800/50 bg-emerald-950/30 text-emerald-300 text-xs flex items-center gap-2">
              <Check size={14} />
              <span>{successMsg}</span>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg border border-red-800/50 bg-red-950/30 text-red-300 text-xs flex items-center gap-2">
              <AlertTriangle size={14} />
              <span>{error}</span>
            </div>
          )}

          <DataTable
            rows={visiblePlans}
            columns={columns}
            rowKey={(p) => p.id}
            searchPlaceholder="Search plans by ID, name, or description..."
            searchFields={['id', 'name', 'description']}
            filters={[
              {
                id: 'planStatus',
                label: 'Plan status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: 'active_or_inactive', label: 'Active & Inactive' },
                  { value: 'active', label: 'Active only' },
                  { value: 'inactive', label: 'Inactive only' },
                  { value: 'archived', label: 'Archived' },
                  { value: 'all', label: 'All plans' },
                ],
              },
            ]}
            loading={loading}
            emptyMessage="No subscription plans match the selected filter."
            pageSize={15}
            onRowClick={openView}
          />
        </>
      )}

      {/* Inline Full-Page Screen: Create / Edit Plan */}
      {isInlineEditor && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={closeModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 shrink-0"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-zinc-100 tracking-tight truncate">
                  {modalMode === 'create' ? 'Create plan' : `Edit plan — ${selectedPlan?.name || ''}`}
                </h1>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Pricing, quotas, and access permissions.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={closeModal}
                className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="plan-editor-form"
                disabled={submitting}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
              >
                {submitting ? 'Saving...' : modalMode === 'create' ? 'Create plan' : 'Save plan'}
              </button>
            </div>
          </div>

          <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-900/40">
        <form id="plan-editor-form" onSubmit={handleSavePlan} className="space-y-4">
          {localError && (
            <div className="p-2.5 rounded-lg border border-red-800/50 bg-red-950/40 text-red-300 text-xs">
              {localError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Plan ID *</label>
              <input
                type="text"
                required
                readOnly={modalMode === 'edit'}
                placeholder="e.g. growth_monthly"
                value={form.id}
                onChange={(e) => setForm({ ...form, id: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Display Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Growth Plan"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-zinc-300 mb-1">Description</label>
            <input
              type="text"
              placeholder="Concise summary shown in pricing cards"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Base Price *</label>
              <input
                type="number"
                min="1"
                required
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Annual Price *</label>
              <input
                type="number"
                min="1"
                required
                value={form.annualPrice}
                onChange={(e) => setForm({ ...form, annualPrice: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={(e) => {
                  const found = CURRENCIES.find((c) => c.code === e.target.value);
                  setForm({
                    ...form,
                    currency: e.target.value,
                    currencySymbol: found ? found.symbol : form.currencySymbol,
                  });
                }}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-zinc-200"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Interval (Days) *</label>
              <input
                type="number"
                min="1"
                max="3650"
                required
                value={form.durationDays}
                onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Badge Text</label>
              <input
                type="text"
                placeholder="e.g. POPULAR"
                value={form.badgeText}
                onChange={(e) => setForm({ ...form, badgeText: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Display Order</label>
              <input
                type="number"
                min="1"
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Daily Backup Limit</label>
              <input
                type="number"
                min="0"
                max="100"
                value={form.dailyBackupRestoreLimit}
                onChange={(e) => setForm({ ...form, dailyBackupRestoreLimit: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-zinc-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              <span>Active (visible for purchase)</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isTrialDefault}
                onChange={(e) => setForm({ ...form, isTrialDefault: e.target.checked })}
              />
              <span>Default trial plan</span>
            </label>
          </div>

          {/* Capacity Quotas */}
          <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2.5">
            <div className="font-semibold text-zinc-200">Quotas</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'maxStudents', unlimKey: 'unlimitedStudents', label: 'Max Students' },
                { key: 'maxBatches', unlimKey: 'unlimitedBatches', label: 'Max Batches' },
                { key: 'maxStaff', unlimKey: 'unlimitedStaff', label: 'Max Staff' },
              ].map((item) => (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-zinc-300">{item.label}</label>
                    <label className="flex items-center gap-1 text-[10px] text-zinc-400">
                      <input
                        type="checkbox"
                        checked={form[item.unlimKey]}
                        onChange={(e) => setForm({ ...form, [item.unlimKey]: e.target.checked })}
                      />
                      <span>Unlimited</span>
                    </label>
                  </div>
                  <input
                    type="number"
                    min="0"
                    disabled={form[item.unlimKey]}
                    value={form[item.unlimKey] ? '' : form[item.key]}
                    placeholder={form[item.unlimKey] ? 'Unlimited' : '0'}
                    onChange={(e) => setForm({ ...form, [item.key]: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 font-mono text-zinc-200 disabled:opacity-50"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Screen Permissions */}
          <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2">
            <div className="font-semibold text-zinc-200">Screen permissions</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SCREEN_KEYS.map((s) => {
                const mode = form.screenPermissions[s.key] || 'full';
                const checked = mode !== 'locked';
                return (
                  <div key={s.key} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-zinc-900/60 border border-zinc-800/60">
                    <label className="flex items-center gap-2 text-zinc-300">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            screenPermissions: {
                              ...form.screenPermissions,
                              [s.key]: e.target.checked ? 'full' : 'locked',
                            },
                          })
                        }
                      />
                      <span>{s.label}</span>
                    </label>
                    <select
                      value={mode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          screenPermissions: { ...form.screenPermissions, [s.key]: e.target.value },
                        })
                      }
                      className="bg-zinc-950 border border-zinc-800 rounded px-2 py-0.5 text-[11px] text-zinc-200"
                    >
                      <option value="full">Full Access</option>
                      <option value="read_only">Read Only</option>
                      <option value="locked">Locked</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Feature Permissions Grouped by Category */}
          <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-3">
            <div className="font-semibold text-zinc-200">Feature permissions</div>
            {FEATURE_GROUPS.map((group) => (
              <div key={group.category} className="space-y-1.5">
                <div className="text-[11px] font-medium text-zinc-400">{group.category}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {group.items.map((f) => {
                    const mode = form.featurePermissions[f.key] || 'full';
                    const checked = mode !== 'locked';
                    return (
                      <div key={f.key} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-zinc-900/60 border border-zinc-800/60">
                        <label className="flex items-center gap-2 text-zinc-300">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                featurePermissions: {
                                  ...form.featurePermissions,
                                  [f.key]: e.target.checked ? 'full' : 'locked',
                                },
                              })
                            }
                          />
                          <span>{f.label}</span>
                        </label>
                        <select
                          value={mode}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              featurePermissions: { ...form.featurePermissions, [f.key]: e.target.value },
                            })
                          }
                          className="bg-zinc-950 border border-zinc-800 rounded px-2 py-0.5 text-[11px] text-zinc-200"
                        >
                          <option value="full">Full Access</option>
                          <option value="read_only">Read Only</option>
                          <option value="locked">Locked</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div>
            <label className="block font-medium text-zinc-300 mb-1">Feature highlights (one per line)</label>
            <textarea
              rows={3}
              value={form.featuresText}
              onChange={(e) => setForm({ ...form, featuresText: e.target.value })}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-200"
            />
          </div>

          {/* Plan summary */}
          <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-900/60 space-y-2">
            <div className="font-semibold text-zinc-200">Summary</div>
            <div className="text-[11px] text-zinc-400">
              {form.currencySymbol}{form.price}/{form.durationDays}d •{' '}
              {enabledScreenCount}/{SCREEN_KEYS.length} screens accessible •{' '}
              {enabledFeatureCount}/{FEATURE_KEYS.length} features accessible •{' '}
              Quotas: {form.unlimitedStudents ? 'Unlimited' : form.maxStudents} students,{' '}
              {form.unlimitedBatches ? 'Unlimited' : form.maxBatches} batches,{' '}
              {form.unlimitedStaff ? 'Unlimited' : form.maxStaff} staff.
            </div>
            {modalMode === 'edit' && (
              <label className="flex items-center gap-2 text-[11px] text-amber-300 pt-1">
                <input
                  type="checkbox"
                  checked={confirmSaveImpact}
                  onChange={(e) => setConfirmSaveImpact(e.target.checked)}
                />
                <span>
                  Creates plan v{(selectedPlan?.version || 1) + 1} for new purchases; existing subscribers keep their snapshot.
                </span>
              </label>
            )}
          </div>
        </form>
          </div>
        </div>
      )}

      {/* Inline Full-Page Screen: View Plan */}
      {isInlineView && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={closeModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 shrink-0"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-zinc-100 tracking-tight truncate">
                  {selectedPlan.name}
                </h1>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono">
                  ID: {selectedPlan.id} • Version v{selectedPlan.version || 1}
                </p>
              </div>
            </div>

            {canManagePlans && (
              <button
                type="button"
                onClick={() => openEdit(selectedPlan)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white shrink-0"
              >
                <Edit3 size={13} />
                Edit plan
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg border border-zinc-800 bg-zinc-950/60 font-mono">
            <div><span className="text-zinc-500">Price:</span> {selectedPlan.currencySymbol || '₹'}{selectedPlan.price ?? selectedPlan.priceINR}</div>
            <div><span className="text-zinc-500">Annual:</span> {selectedPlan.currencySymbol || '₹'}{selectedPlan.annualPrice ?? selectedPlan.annualPriceINR}</div>
            <div><span className="text-zinc-500">Duration:</span> {selectedPlan.durationDays} days</div>
            <div><span className="text-zinc-500">Currency:</span> {selectedPlan.currency || 'INR'}</div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-zinc-800 bg-zinc-950/40">
              <div className="font-semibold text-zinc-200 mb-2.5">Screen Permissions</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px]">
                {SCREEN_KEYS.map((s) => (
                  <div key={s.key} className="flex justify-between px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800/60">
                    <span className="text-zinc-400">{s.label}</span>
                    <span className="text-zinc-200">{selectedPlan.screenPermissions?.[s.key] || 'full'}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-lg border border-zinc-800 bg-zinc-950/40">
              <div className="font-semibold text-zinc-200 mb-2.5">Feature Permissions</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px]">
                {FEATURE_KEYS.map((f) => (
                  <div key={f.key} className="flex justify-between px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800/60">
                    <span className="text-zinc-400">{f.label}</span>
                    <span className="text-zinc-200">{selectedPlan.featurePermissions?.[f.key] || 'full'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DetailsDialog: Confirm Activate/Deactivate/Archive */}
      <DetailsDialog
        isOpen={modalMode === 'confirm_status' && Boolean(pendingStatusAction)}
        onClose={closeModal}
        title={
          pendingStatusAction?.type === 'archive'
            ? `Archive Plan — ${pendingStatusAction?.plan?.name}`
            : `${pendingStatusAction?.plan?.isActive !== false ? 'Deactivate' : 'Activate'} Plan — ${pendingStatusAction?.plan?.name}`
        }
        subtitle="Existing subscribers keep their current terms."
        footer={
          <>
            <button type="button" onClick={closeModal} className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400">
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmStatusAction}
              className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium disabled:opacity-50"
            >
              {submitting ? 'Applying...' : 'Confirm'}
            </button>
          </>
        }
      >
        {localError && (
          <div className="p-2.5 rounded-lg border border-red-800/50 bg-red-950/40 text-red-300 mb-3">
            {localError}
          </div>
        )}
        <p className="text-zinc-300">
          {pendingStatusAction?.type === 'archive'
            ? `Archive plan "${pendingStatusAction?.plan?.name}"? It will be hidden from new purchases while preserving historical subscription records.`
            : `${pendingStatusAction?.plan?.isActive !== false ? 'Deactivate' : 'Activate'} plan "${pendingStatusAction?.plan?.name}" for public checkout?`}
        </p>
      </DetailsDialog>
    </div>
  );
}
