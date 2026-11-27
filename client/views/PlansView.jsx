import React, { useState } from 'react';
import Modal from '../components/Modal.jsx';
import { Check, AlertTriangle, Plus, Copy, Edit3, Eye, Archive, Trash2, Power } from 'lucide-react';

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

const FEATURE_KEYS = [
  { key: 'cloudSync', label: 'Cloud Sync' },
  { key: 'multiDevice', label: 'Multi-Device Access' },
  { key: 'feeStructures', label: 'Fee Structures' },
  { key: 'pdfReceipts', label: 'PDF Receipts' },
  { key: 'homework', label: 'Homework' },
  { key: 'tests', label: 'Tests & Exams' },
  { key: 'studyMaterials', label: 'Study Materials' },
  { key: 'lessonPlans', label: 'Lesson Plans' },
  { key: 'whatsappReports', label: 'WhatsApp Reports' },
  { key: 'advancedPdfReports', label: 'Performance PDF Reports' },
  { key: 'studentIdCards', label: 'Student ID Cards' },
  { key: 'meritCertificates', label: 'Merit Certificates' },
];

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
    screenPermissions: { ...(buildEmptyForm().screenPermissions), ...(plan.screenPermissions || {}) },
    featurePermissions: { ...(buildEmptyForm().featurePermissions), ...(plan.featurePermissions || {}) },
  };
}

export default function PlansView({ plans = [], onAction, loading, error, successMsg }) {
  const [showArchived, setShowArchived] = useState(false);
  const [modalMode, setModalMode] = useState(null); // 'create' | 'edit' | 'view'
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [form, setForm] = useState(() => buildEmptyForm(1));
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const visiblePlans = plans
    .filter((p) => (showArchived ? true : !p.archived))
    .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));

  const openCreate = () => {
    setLocalError(null);
    setSelectedPlan(null);
    setForm(buildEmptyForm(plans.length + 1));
    setModalMode('create');
  };

  const openEdit = (plan) => {
    setLocalError(null);
    setSelectedPlan(plan);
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
    setLocalError(null);
    setSubmitting(false);
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    setLocalError(null);
    const payload = {
      id: form.id.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      annualPrice: Number(form.annualPrice),
      currency: form.currency.trim().toUpperCase(),
      currencySymbol: form.currencySymbol.trim() || '₹',
      durationDays: Number(form.durationDays),
      displayOrder: Number(form.displayOrder),
      badgeText: form.badgeText.trim(),
      isActive: Boolean(form.isActive),
      isTrialDefault: Boolean(form.isTrialDefault),
      quotas: {
        maxStudents: form.unlimitedStudents ? -1 : Number(form.maxStudents),
        maxBatches: form.unlimitedBatches ? -1 : Number(form.maxBatches),
        maxStaff: form.unlimitedStaff ? -1 : Number(form.maxStaff),
        dailyBackupRestoreLimit: Number(form.dailyBackupRestoreLimit),
      },
      features: form.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      screenPermissions: form.screenPermissions,
      featurePermissions: form.featurePermissions,
    };

    if (!payload.id || !payload.name) {
      setLocalError('Plan ID and Name are required.');
      return;
    }
    if (isNaN(payload.price) || payload.price < 1) {
      setLocalError('Price must be at least 1.');
      return;
    }

    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        await onAction('/api/plans/create', payload, 'POST');
      } else if (modalMode === 'edit' && selectedPlan) {
        await onAction(`/api/plans/${encodeURIComponent(selectedPlan.id)}`, payload, 'PUT');
      }
      closeModal();
    } catch (err) {
      setLocalError(err.message);
      setSubmitting(false);
    }
  };

  const handleDuplicate = async (plan) => {
    try {
      await onAction(`/api/plans/${encodeURIComponent(plan.id)}/duplicate`, {}, 'POST');
    } catch {
      // handled by App error alert
    }
  };

  const handleToggleActive = async (plan) => {
    try {
      await onAction(
        `/api/plans/${encodeURIComponent(plan.id)}/status`,
        { isActive: !plan.isActive, archived: false },
        'PATCH'
      );
    } catch {
      // handled by App
    }
  };

  const handleDeleteOrArchive = async (plan, archiveOnly = false) => {
    const verb = archiveOnly ? 'archive' : 'delete or archive';
    if (!window.confirm(`Confirm ${verb} plan "${plan.name}"? Historical subscriptions will be preserved.`)) {
      return;
    }
    try {
      await onAction(
        `/api/plans/${encodeURIComponent(plan.id)}${archiveOnly ? '?archive=true' : ''}`,
        { archiveOnly },
        'DELETE'
      );
    } catch {
      // handled by App
    }
  };

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Dynamic subscription plans</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Database-driven plan pricing, quotas, screen modes, and feature permissions — live in Worker & Flutter without code rebuilds.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
              showArchived
                ? 'border-indigo-700/60 bg-indigo-950/40 text-indigo-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {showArchived ? 'Showing Archived' : 'Hide Archived'}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white transition-colors"
          >
            <Plus size={14} />
            <span>Create Plan</span>
          </button>
        </div>
      </div>

      {/* Notifications */}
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

      {/* Dynamic Plan Grid */}
      {visiblePlans.length === 0 ? (
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-8 text-center text-xs text-zinc-500">
          {loading ? 'Loading subscription plans from backend...' : 'No subscription plans found.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visiblePlans.map((plan) => {
            const symbol = plan.currencySymbol || '₹';
            const price = plan.price ?? plan.priceINR ?? 0;
            const annualPrice = plan.annualPrice ?? plan.annualPriceINR ?? price * 12;
            const q = plan.quotas || {};
            return (
              <div
                key={plan.id}
                className={`rounded-xl border p-5 flex flex-col justify-between space-y-4 ${
                  plan.archived
                    ? 'border-zinc-800/40 bg-zinc-950/50 opacity-70'
                    : plan.isActive
                      ? 'border-zinc-800/80 bg-zinc-900/40'
                      : 'border-amber-900/40 bg-zinc-900/30'
                }`}
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-zinc-800/60">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        {plan.badgeText && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-indigo-950/60 text-indigo-300 border border-indigo-800/40">
                            {plan.badgeText}
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                            plan.archived
                              ? 'bg-zinc-800 text-zinc-400'
                              : plan.isActive
                                ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/40'
                                : 'bg-amber-950/60 text-amber-400 border border-amber-800/40'
                          }`}
                        >
                          {plan.archived ? 'Archived' : plan.isActive ? 'Active' : 'Inactive'}
                        </span>
                        {plan.isTrialDefault && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-950/60 text-sky-400 border border-sky-800/40">
                            Trial Tier
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-semibold text-zinc-100">{plan.name}</h2>
                      <div className="text-[11px] font-mono text-zinc-500">
                        id: {plan.id} • v{plan.version || 1} • order #{plan.displayOrder ?? 1}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xl font-bold font-mono text-zinc-100 tabular-nums">
                        {symbol}{price}
                        <span className="text-[11px] text-zinc-500 font-normal">
                          /{plan.durationDays || 30}d
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono">
                        {symbol}{annualPrice}/yr ({plan.currency || 'INR'})
                      </div>
                    </div>
                  </div>

                  {plan.description && (
                    <p className="text-xs text-zinc-400 leading-relaxed">{plan.description}</p>
                  )}

                  {/* Quotas */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-zinc-950/60 p-2.5 rounded-lg border border-zinc-800/60">
                    <div>
                      <span className="text-zinc-500">Students: </span>
                      <span className="text-zinc-200">{formatQuotaVal(q.maxStudents)}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500">Batches: </span>
                      <span className="text-zinc-200">{formatQuotaVal(q.maxBatches)}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500">Staff: </span>
                      <span className="text-zinc-200">{formatQuotaVal(q.maxStaff)}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500">Sync/day: </span>
                      <span className="text-zinc-200">{q.dailyBackupRestoreLimit ?? 3}</span>
                    </div>
                  </div>

                  {/* Feature Bullets */}
                  <div className="space-y-1.5">
                    {(plan.features || []).slice(0, 5).map((feat, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-xs text-zinc-300">
                        <Check size={13} className="text-indigo-400 mt-0.5 shrink-0" />
                        <span>{feat}</span>
                      </div>
                    ))}
                    {(plan.features || []).length > 5 && (
                      <div className="text-[11px] text-zinc-500 font-mono">
                        +{plan.features.length - 5} more features
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions Toolbar */}
                <div className="pt-3 border-t border-zinc-800/60 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openView(plan)}
                      title="View Details"
                      className="p-1.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[11px]"
                    >
                      <Eye size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(plan)}
                      title="Edit Plan"
                      className="p-1.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-indigo-300 text-[11px]"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(plan)}
                      title="Duplicate Plan"
                      className="p-1.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[11px]"
                    >
                      <Copy size={13} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(plan)}
                      title={plan.isActive ? 'Deactivate' : 'Activate'}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                        plan.isActive
                          ? 'border-amber-800/50 bg-amber-950/30 text-amber-300 hover:bg-amber-950/50'
                          : 'border-emerald-800/50 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/50'
                      }`}
                    >
                      <Power size={11} />
                      <span>{plan.isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>
                    {!plan.archived && (
                      <button
                        type="button"
                        onClick={() => handleDeleteOrArchive(plan, true)}
                        title="Archive Plan"
                        className="p-1.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-amber-300"
                      >
                        <Archive size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteOrArchive(plan, false)}
                      title="Delete Plan (auto-archives if referenced)"
                      className="p-1.5 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-red-950/30 text-zinc-400 hover:text-red-400"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Plan */}
      <Modal
        isOpen={modalMode === 'create' || modalMode === 'edit'}
        onClose={closeModal}
        title={modalMode === 'create' ? 'Create Dynamic Plan' : `Edit Plan — ${selectedPlan?.name || ''}`}
        description="Configure pricing, currency, duration, quotas, and per-screen/feature access modes."
      >
        <form onSubmit={handleSavePlan} className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {localError && (
            <div className="p-2.5 rounded-lg border border-red-800/50 bg-red-950/40 text-red-300 text-xs">
              {localError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Plan ID</label>
              <input
                type="text"
                required
                readOnly={modalMode === 'edit'}
                placeholder="e.g. growth_monthly"
                value={form.id}
                onChange={(e) => setForm({ ...form, id: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Display Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Growth Plan"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">Description</label>
            <input
              type="text"
              placeholder="Concise summary shown in pricing cards"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Base Price</label>
              <input
                type="number"
                min="1"
                required
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Annual Price</label>
              <input
                type="number"
                min="1"
                required
                value={form.annualPrice}
                onChange={(e) => setForm({ ...form, annualPrice: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Currency</label>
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
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Duration (Days)</label>
              <input
                type="number"
                min="1"
                max="3650"
                required
                value={form.durationDays}
                onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Badge Text</label>
              <input
                type="text"
                placeholder="e.g. POPULAR"
                value={form.badgeText}
                onChange={(e) => setForm({ ...form, badgeText: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Display Order</label>
              <input
                type="number"
                min="1"
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Daily Backup Limit</label>
              <input
                type="number"
                min="0"
                max="10"
                value={form.dailyBackupRestoreLimit}
                onChange={(e) => setForm({ ...form, dailyBackupRestoreLimit: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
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
              <span>Default 7-Day Trial Tier</span>
            </label>
          </div>

          {/* Quotas */}
          <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2.5">
            <div className="text-xs font-semibold text-zinc-200">Capacity Quotas</div>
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
                    className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs font-mono text-zinc-200 disabled:opacity-50"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Screen Permissions Matrix */}
          <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2">
            <div className="text-xs font-semibold text-zinc-200">Screen Access Modes</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SCREEN_KEYS.map((s) => (
                <div key={s.key} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-300">{s.label}</span>
                  <select
                    value={form.screenPermissions[s.key] || 'full'}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        screenPermissions: { ...form.screenPermissions, [s.key]: e.target.value },
                      })
                    }
                    className="bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-200"
                  >
                    <option value="full">Full Access</option>
                    <option value="read_only">Read Only</option>
                    <option value="locked">Locked</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Feature Permissions Matrix */}
          <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2">
            <div className="text-xs font-semibold text-zinc-200">Feature Access Modes</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FEATURE_KEYS.map((f) => (
                <div key={f.key} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-300">{f.label}</span>
                  <select
                    value={form.featurePermissions[f.key] || 'full'}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        featurePermissions: { ...form.featurePermissions, [f.key]: e.target.value },
                      })
                    }
                    className="bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-200"
                  >
                    <option value="full">Full Access</option>
                    <option value="read_only">Read Only</option>
                    <option value="locked">Locked</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">Display Feature Bullets (one per line)</label>
            <textarea
              rows={4}
              value={form.featuresText}
              onChange={(e) => setForm({ ...form, featuresText: e.target.value })}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={closeModal}
              className="px-3 py-1.5 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white disabled:opacity-50"
            >
              {submitting ? 'Saving...' : modalMode === 'create' ? 'Create Plan' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: View Plan Details */}
      <Modal
        isOpen={modalMode === 'view' && Boolean(selectedPlan)}
        onClose={closeModal}
        title={selectedPlan ? `Plan Details — ${selectedPlan.name}` : 'Plan Details'}
        description={selectedPlan?.description || 'Complete entitlements, quotas, and permission configuration.'}
      >
        {selectedPlan && (
          <div className="space-y-4 text-xs max-h-[70vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-2 font-mono bg-zinc-950 p-3 rounded-lg border border-zinc-800">
              <div><span className="text-zinc-500">ID:</span> {selectedPlan.id}</div>
              <div><span className="text-zinc-500">Version:</span> v{selectedPlan.version || 1}</div>
              <div><span className="text-zinc-500">Price:</span> {selectedPlan.currencySymbol || '₹'}{selectedPlan.price ?? selectedPlan.priceINR}</div>
              <div><span className="text-zinc-500">Annual:</span> {selectedPlan.currencySymbol || '₹'}{selectedPlan.annualPrice ?? selectedPlan.annualPriceINR}</div>
              <div><span className="text-zinc-500">Duration:</span> {selectedPlan.durationDays} days</div>
              <div><span className="text-zinc-500">Currency:</span> {selectedPlan.currency || 'INR'}</div>
            </div>

            <div>
              <div className="font-semibold text-zinc-200 mb-1.5">Screen Permissions</div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                {SCREEN_KEYS.map((s) => (
                  <div key={s.key} className="flex justify-between px-2 py-1 rounded bg-zinc-950 border border-zinc-800/60">
                    <span className="text-zinc-400">{s.label}</span>
                    <span className="text-zinc-200">{selectedPlan.screenPermissions?.[s.key] || 'full'}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="font-semibold text-zinc-200 mb-1.5">Feature Permissions</div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                {FEATURE_KEYS.map((f) => (
                  <div key={f.key} className="flex justify-between px-2 py-1 rounded bg-zinc-950 border border-zinc-800/60">
                    <span className="text-zinc-400">{f.label}</span>
                    <span className="text-zinc-200">{selectedPlan.featurePermissions?.[f.key] || 'full'}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
