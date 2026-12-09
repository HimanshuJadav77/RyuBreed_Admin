import React, { useMemo, useState } from 'react';
import Modal from '../components/Modal.jsx';
import DataTable, { StatusBadge } from '../components/DataTable.jsx';
import EntityCell from '../components/EntityCell.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { PERMISSIONS, hasPermission, isSuperAdmin } from '../utils/rbac.js';
import { formatDate } from '../utils/format.js';
import { ArrowLeft, Download, Plus, RefreshCw, Sliders } from 'lucide-react';
import InstituteDataSection from '../components/InstituteDataSection.jsx';
import InstituteBatchesStudentsSection from '../components/InstituteBatchesStudentsSection.jsx';
import InstituteExportSidebar from '../components/InstituteExportSidebar.jsx';

function getPlanMode(feature, plan) {
  if (!plan) return 'no_plan';
  return feature.feature_type === 'screen'
    ? (plan.screenPermissions?.[feature.feature_id] || 'locked')
    : (plan.featurePermissions?.[feature.feature_id] || 'locked');
}

function getRestrictionState(rawRestriction) {
  const expiresAt = rawRestriction?.expiresAt || null;
  const isExpiredTemp = Boolean(expiresAt && Date.parse(expiresAt) <= Date.now());
  const isRestricted = Boolean(
    !isExpiredTemp &&
      (rawRestriction === true ||
        typeof rawRestriction === 'string' ||
        (rawRestriction && rawRestriction.restricted === true))
  );
  const reason = typeof rawRestriction === 'string'
    ? rawRestriction
    : (rawRestriction?.reason || 'restricted_by_admin');
  return { expiresAt, isRestricted, reason };
}

function getEffectiveAccess(inst) {
  const accountStatus = (inst.accountStatus || 'active').toLowerCase();
  const licenseStatus = (inst.licenseStatus || inst.subscriptionStatus || 'unsubscribed').toLowerCase();
  const validUntil = inst.validUntil || inst.trialEndsAt;
  const isExpired = Boolean(validUntil && Date.parse(validUntil) <= Date.now());

  if (accountStatus === 'suspended' || accountStatus === 'archived') return { label: 'Blocked', tone: 'danger' };
  if (licenseStatus === 'revoked') return { label: 'Revoked', tone: 'danger' };
  if (inst.isLifetime) return { label: 'Lifetime Access', tone: 'success' };
  if (licenseStatus === 'cancelled') return { label: 'Cancelled', tone: 'warning' };
  if (licenseStatus === 'expired' || isExpired) return { label: 'Expired', tone: 'warning' };
  if (licenseStatus === 'trial') return { label: 'Trial Access', tone: 'info' };
  if (licenseStatus === 'active') return { label: 'Full Access', tone: 'success' };
  return { label: 'No Access', tone: 'neutral' };
}

function formatQuota(value) {
  const number = Number(value);
  if (value === undefined || value === null || number < 0 || number >= 999999) return 'Unlimited';
  return String(value);
}

export default function InstitutesView({
  institutes = [],
  plans = [],
  features = [],
  subscriptions = [],
  payments = [],
  trials = [],
  user = null,
  csrfToken = '',
  onRefresh,
  onAction,
  loading,
  error,
  successMsg,
}) {
  const canManageInstitutes = hasPermission(user, PERMISSIONS.MANAGE_INSTITUTES);
  const canGrantTrial = hasPermission(user, PERMISSIONS.GRANT_TRIAL);
  const canActivatePlan = hasPermission(user, PERMISSIONS.ACTIVATE_PLAN);
  const canSuperManage = isSuperAdmin(user);

  const [statusFilter, setStatusFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [selectedInstitute, setSelectedInstitute] = useState(null);
  const [modalType, setModalType] = useState(null); // 'create' | 'activate' | 'trial' | 'revoke' | 'details'
  const [detailsTab, setDetailsTab] = useState('overview'); // 'overview' | 'students' | 'data' | 'features'
  const [exportSidebarOpen, setExportSidebarOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState(null);

  const activePlans = plans.filter((p) => p.isActive !== false && !p.archived);
  const defaultPlanId = activePlans[0]?.id || plans[0]?.id || '';

  // Assign/Trial/Revoke form states
  const [planTier, setPlanTier] = useState(defaultPlanId);
  const [durationMonths, setDurationMonths] = useState(12);
  const [trialDays, setTrialDays] = useState(7);
  const [reason, setReason] = useState('');

  // Create/Edit Institute profile states
  const [createId, setCreateId] = useState('');
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');

  // Lifecycle & Deletion states inside DetailsDialog
  const [lifecycleMode, setLifecycleMode] = useState(null); // 'suspend' | 'archive' | 'delete'
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  // Feature restriction states inside DetailsDialog
  const [restrictTargetId, setRestrictTargetId] = useState(null);
  const [restrictReason, setRestrictReason] = useState('');
  const [restrictExpiresAt, setRestrictExpiresAt] = useState('');
  const [bulkSelectedIds, setBulkSelectedIds] = useState([]);
  const [bulkReason, setBulkReason] = useState('');
  const [bulkExpiresAt, setBulkExpiresAt] = useState('');

  const filtered = useMemo(() => {
    return institutes.filter((inst) => {
      const subStatus = (inst.licenseStatus || inst.subscriptionStatus || 'unsubscribed').toLowerCase();
      const accStatus = (inst.accountStatus || 'active').toLowerCase();
      if (statusFilter !== 'all' && subStatus !== statusFilter) return false;
      if (accountFilter !== 'all' && accStatus !== accountFilter) return false;
      return true;
    });
  }, [institutes, statusFilter, accountFilter]);

  const planNameById = useMemo(() => {
    const map = new Map();
    for (const plan of plans) {
      if (plan.id) map.set(String(plan.id).toLowerCase(), plan.name || plan.id);
    }
    return map;
  }, [plans]);

  const openModal = (inst, type) => {
    setSelectedInstitute(inst);
    setModalType(type);
    setModalError(null);
    setReason('');
    setLifecycleMode(null);
    setLifecycleReason('');
    setConfirmDeleteId('');
    setRestrictTargetId(null);
    setRestrictReason('');
    setRestrictExpiresAt('');
    setBulkSelectedIds([]);
    setBulkReason('');
    setBulkExpiresAt('');
    setDetailsTab('overview');
    setExportSidebarOpen(false);

    if (type === 'create') {
      setCreateId('');
      setProfileName('');
      setProfileEmail('');
      setProfilePhone('');
    } else if (type === 'details' && inst) {
      setProfileName(inst.name || '');
      setProfileEmail(inst.email || '');
      setProfilePhone(inst.phone || '');
    } else if (type === 'activate' && inst) {
      const currentPlan = activePlans.find((p) => p.id.toLowerCase() === (inst.planTier || '').toLowerCase());
      setPlanTier(currentPlan?.id || activePlans[0]?.id || plans[0]?.id || '');
      setDurationMonths(12);
    } else if (type === 'trial') {
      setTrialDays(7);
    }
  };

  const closeModal = () => {
    setModalType(null);
    setSelectedInstitute(null);
    setModalError(null);
    setLifecycleMode(null);
    setExportSidebarOpen(false);
    setSubmitting(false);
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      if (modalType === 'create') {
        await onAction('/api/institutes', {
          id: createId.trim(),
          name: profileName.trim(),
          email: profileEmail.trim(),
          phone: profilePhone.trim(),
        });
      } else if (modalType === 'activate' && selectedInstitute) {
        await onAction('/api/plans/activate', {
          instituteId: selectedInstitute.id || selectedInstitute._id,
          planTier,
          durationMonths: Number(durationMonths),
          reason: reason.trim() || 'Admin manual activation',
        });
      } else if (modalType === 'trial' && selectedInstitute) {
        await onAction('/api/trials/grant', {
          instituteId: selectedInstitute.id || selectedInstitute._id,
          durationDays: Number(trialDays),
          reason: reason.trim() || 'Admin manual trial grant',
        });
      } else if (modalType === 'revoke' && selectedInstitute) {
        await onAction('/api/subscriptions/revoke', {
          instituteId: selectedInstitute.id || selectedInstitute._id,
          reason: reason.trim() || 'Admin manual revocation',
        });
      }
      closeModal();
    } catch (err) {
      setModalError(err.message || 'Operation failed.');
      setSubmitting(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!selectedInstitute || !canManageInstitutes) return;
    setModalError(null);
    setSubmitting(true);
    try {
      const id = selectedInstitute.id || selectedInstitute._id;
      await onAction(`/api/institutes/${encodeURIComponent(id)}/update`, {
        name: profileName.trim(),
        email: profileEmail.trim(),
        phone: profilePhone.trim(),
      });
      setSelectedInstitute({
        ...selectedInstitute,
        name: profileName.trim(),
        email: profileEmail.trim(),
        phone: profilePhone.trim(),
      });
    } catch (err) {
      setModalError(err.message || 'Failed to update profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLifecycleAction = async (action, targetId) => {
    if (!canSuperManage || !selectedInstitute) return;
    setModalError(null);
    const id = targetId || selectedInstitute.id || selectedInstitute._id;

    if ((action === 'suspend' || action === 'archive') && !lifecycleReason.trim()) {
      setModalError(`A reason is required to ${action} an institute.`);
      return;
    }
    if (action === 'delete') {
      if (confirmDeleteId.trim() !== id) {
        setModalError('Type the exact Institute ID to confirm permanent deletion.');
        return;
      }
      if (!lifecycleReason.trim()) {
        setModalError('Deletion reason is required.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (action === 'delete') {
        await onAction(`/api/institutes/${encodeURIComponent(id)}/delete`, {
          confirmInstituteId: confirmDeleteId.trim(),
          reason: lifecycleReason.trim(),
        });
        closeModal();
        return;
      }
      await onAction(`/api/institutes/${action}`, {
        instituteId: id,
        reason: lifecycleReason.trim() || `Admin ${action}`,
      });
      const nextStatus = action === 'suspend' ? 'suspended' : action === 'archive' ? 'archived' : 'active';
      setSelectedInstitute({ ...selectedInstitute, accountStatus: nextStatus });
      setLifecycleMode(null);
      setLifecycleReason('');
    } catch (err) {
      setModalError(err.message || `Failed to ${action} institute.`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRestriction = async (featureId, restrict, reasonText, expiresAtText = '') => {
    if (!selectedInstitute || !canSuperManage) return;
    setModalError(null);
    const trimmed = (reasonText || '').trim();
    if (restrict && !trimmed) {
      setModalError('A reason is required when manually restricting a feature.');
      return;
    }
    const current = { ...(selectedInstitute.restrictedFeatures || {}) };
    if (restrict) {
      current[featureId] = {
        restricted: true,
        reason: trimmed,
        ...(expiresAtText.trim() ? { expiresAt: new Date(expiresAtText.trim()).toISOString() } : {}),
      };
    } else {
      delete current[featureId];
    }
    setSubmitting(true);
    try {
      const resp = await onAction('/api/institutes/restrictions', {
        instituteId: selectedInstitute.id || selectedInstitute._id,
        restrictedFeatures: current,
      });
      setSelectedInstitute({
        ...selectedInstitute,
        restrictedFeatures: resp?.restrictedFeatures || current,
      });
      setRestrictTargetId(null);
      setRestrictReason('');
      setRestrictExpiresAt('');
    } catch (err) {
      setModalError(err.message || 'Failed to update institute restriction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkRestrictions = async (restrict) => {
    if (!selectedInstitute || !canSuperManage || bulkSelectedIds.length === 0) return;
    setModalError(null);
    const trimmed = bulkReason.trim();
    if (restrict && !trimmed) {
      setModalError('A reason is required for bulk restriction.');
      return;
    }
    const current = { ...(selectedInstitute.restrictedFeatures || {}) };
    for (const fid of bulkSelectedIds) {
      if (restrict) {
        current[fid] = {
          restricted: true,
          reason: trimmed,
          ...(bulkExpiresAt.trim() ? { expiresAt: new Date(bulkExpiresAt.trim()).toISOString() } : {}),
        };
      } else {
        delete current[fid];
      }
    }
    setSubmitting(true);
    try {
      const resp = await onAction('/api/institutes/restrictions', {
        instituteId: selectedInstitute.id || selectedInstitute._id,
        restrictedFeatures: current,
      });
      setSelectedInstitute({
        ...selectedInstitute,
        restrictedFeatures: resp?.restrictedFeatures || current,
      });
      setBulkSelectedIds([]);
      setBulkReason('');
      setBulkExpiresAt('');
    } catch (err) {
      setModalError(err.message || 'Bulk restriction update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderAccountBadge = (inst) => {
    const acc = (inst.accountStatus || 'active').toLowerCase();
    const tone = acc === 'suspended' ? 'warning' : acc === 'archived' ? 'neutral' : 'success';
    return <StatusBadge tone={tone}>{acc}</StatusBadge>;
  };

  const renderSubStatusBadge = (inst) => {
    const status = (inst.licenseStatus || inst.subscriptionStatus || 'unsubscribed').toLowerCase();
    return <StatusBadge status={status}>{status}</StatusBadge>;
  };

  const columns = [
    {
      key: 'name',
      label: 'Institute',
      sortable: true,
      sortValue: (inst) => inst.name || inst.id || '',
      render: (inst) => (
        <EntityCell
          title={inst.name || 'Unnamed institute'}
          subtitle={
            [inst.email, inst.phone].filter(Boolean).join(' · ') || 'No contact on file'
          }
          id={inst.id || inst._id}
        />
      ),
    },
    {
      key: 'accountStatus',
      label: 'Account',
      sortable: true,
      sortValue: (inst) => inst.accountStatus || 'active',
      render: renderAccountBadge,
    },
    {
      key: 'planTier',
      label: 'Plan',
      sortable: true,
      sortValue: (inst) =>
        planNameById.get(String(inst.planTier || '').toLowerCase()) || inst.planTier || '',
      render: (inst) => {
        const tier = inst.planTier || '';
        if (!tier) return <span className="text-zinc-500">No plan</span>;
        const planName = planNameById.get(String(tier).toLowerCase());
        return <EntityCell title={planName || tier} id={planName ? tier : null} titleMono={!planName} />;
      },
    },
    {
      key: 'subscriptionStatus',
      label: 'Subscription',
      sortable: true,
      sortValue: (inst) => inst.licenseStatus || inst.subscriptionStatus || 'unsubscribed',
      render: renderSubStatusBadge,
    },
    {
      key: 'effectiveAccess',
      label: 'Access',
      sortable: true,
      sortValue: (inst) => getEffectiveAccess(inst).label,
      render: (inst) => {
        const access = getEffectiveAccess(inst);
        return <StatusBadge tone={access.tone}>{access.label}</StatusBadge>;
      },
    },
    {
      key: 'studentsCount',
      label: 'Usage',
      align: 'right',
      render: (inst) => (
        <span className="text-[11px] text-zinc-400 tabular-nums">
          {inst.studentsCount ?? 0} students · {inst.batchesCount ?? 0} batches
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Activity',
      sortable: true,
      sortValue: (inst) => inst.createdAt || '',
      render: (inst) => (
        <div className="text-[11px] text-zinc-400">
          <div>Joined {formatDate(inst.createdAt)}</div>
          <div className="text-[10px] text-zinc-500">
            Active {formatDate(inst.lastSyncedAt || inst.updatedAt)}
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (inst) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openModal(inst, 'details');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px]"
          >
            <Sliders size={11} />
            <span>Details</span>
          </button>
          {canActivatePlan && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openModal(inst, 'activate');
              }}
              className="px-2.5 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-700/40 text-[11px] font-medium"
            >
              Assign plan
            </button>
          )}
          {canGrantTrial && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openModal(inst, 'trial');
              }}
              className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700/60 text-[11px]"
            >
              Trial
            </button>
          )}
        </div>
      ),
    },
  ];

  const isInlineDetails = modalType === 'details' && Boolean(selectedInstitute);

  return (
    <div className="space-y-5 max-w-7xl">
      {!isInlineDetails && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div>
              <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Institutes</h1>
              <p className="text-xs text-zinc-400 mt-1">
                Accounts, lifecycle states, subscriptions, and feature access.
              </p>
            </div>
            <div className="flex items-center gap-2">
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
              {canManageInstitutes && (
                <button
                  type="button"
                  onClick={() => openModal(null, 'create')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
                >
                  <Plus size={14} />
                  <span>Create institute</span>
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">{error}</div>
          )}
          {successMsg && (
            <div className="p-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 text-emerald-300 text-xs">{successMsg}</div>
          )}

          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(r) => r.id || r._id}
            searchPlaceholder="Search by institute name, email, phone, or ID..."
            searchFields={['name', 'email', 'phone', 'id', '_id', 'instituteId']}
            filters={[
              {
                id: 'accountStatus',
                label: 'Account status',
                value: accountFilter,
                onChange: setAccountFilter,
                options: [
                  { value: 'all', label: 'All account states' },
                  { value: 'active', label: 'Active' },
                  { value: 'suspended', label: 'Suspended' },
                  { value: 'archived', label: 'Archived' },
                ],
              },
              {
                id: 'subStatus',
                label: 'Subscription status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: 'all', label: 'All subscription states' },
                  { value: 'active', label: 'Active' },
                  { value: 'trial', label: 'Trial' },
                  { value: 'expired', label: 'Expired' },
                  { value: 'revoked', label: 'Revoked' },
                  { value: 'unsubscribed', label: 'Unsubscribed' },
                ],
              },
            ]}
            loading={loading}
            emptyMessage="No institutes match the selected filters."
            pageSize={15}
            onRowClick={(inst) => openModal(inst, 'details')}
          />
        </>
      )}

      {/* Create Institute Modal */}
      <Modal
        isOpen={modalType === 'create'}
        onClose={closeModal}
        title="Create institute"
        description="Add a new institute record."
      >
        <form onSubmit={handleFormSubmit} className="space-y-3 text-xs">
          {modalError && (
            <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{modalError}</div>
          )}
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Institute ID (Unique) *</label>
            <input
              type="text"
              required
              placeholder="e.g. inst_alpha_01"
              value={createId}
              onChange={(e) => setCreateId(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 font-mono text-zinc-200"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Institute Name *</label>
            <input
              type="text"
              required
              placeholder="Alpha Coaching Academy"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Email *</label>
            <input
              type="email"
              required
              placeholder="admin@alphaacademy.com"
              value={profileEmail}
              onChange={(e) => setProfileEmail(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Phone</label>
            <input
              type="text"
              placeholder="+91 9876543210"
              value={profilePhone}
              onChange={(e) => setProfilePhone(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
            <button type="button" onClick={closeModal} className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Institute'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Plan / Grant Trial / Revoke Subscription Modal */}
      <Modal
        isOpen={modalType === 'activate' || modalType === 'trial' || modalType === 'revoke'}
        onClose={closeModal}
        title={
          modalType === 'activate'
            ? 'Assign plan'
            : modalType === 'trial'
              ? 'Grant trial'
              : 'Revoke subscription'
        }
        description={`${selectedInstitute?.name || 'Institute'} (${selectedInstitute?.id || ''})`}
      >
        <form onSubmit={handleFormSubmit} className="space-y-3 text-xs">
          {modalError && (
            <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{modalError}</div>
          )}
          {modalType === 'activate' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Plan *</label>
                <select
                  value={planTier}
                  onChange={(e) => setPlanTier(e.target.value)}
                  required
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200"
                >
                  {activePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.currencySymbol || '₹'}{p.price})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Duration (Months) *</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  required
                  value={durationMonths}
                  onChange={(e) => setDurationMonths(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
                />
              </div>
            </div>
          )}
          {modalType === 'trial' && (
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Trial Days *</label>
              <input
                type="number"
                min="1"
                max="90"
                required
                value={trialDays}
                onChange={(e) => setTrialDays(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
              />
            </div>
          )}
          <div>
            <label className="block font-medium text-zinc-300 mb-1">Reason</label>
            <input
              type="text"
              placeholder="Reason for this operation..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
            <button type="button" onClick={closeModal} className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-1.5 rounded-lg text-white font-medium disabled:opacity-50 ${
                modalType === 'revoke' ? 'bg-red-600 hover:bg-red-500' : 'bg-indigo-600 hover:bg-indigo-500'
              }`}
            >
              {submitting ? 'Processing...' : 'Confirm'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Inline Full-Page Institute Details View */}
      {isInlineDetails && (
        <div className="space-y-5">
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
                  {selectedInstitute.name || 'Institute'} — Details
                </h1>
                <p className="text-xs text-zinc-400 mt-0.5 break-words">
                  ID: {selectedInstitute.id || selectedInstitute._id} · Account:{' '}
                  {(selectedInstitute.accountStatus || 'active').toUpperCase()} · Plan:{' '}
                  {selectedInstitute.planTier || 'None'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setExportSidebarOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
              >
                <Download size={14} />
                Export Data
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">{error}</div>
          )}
          {successMsg && (
            <div className="p-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 text-emerald-300 text-xs">{successMsg}</div>
          )}

          {(() => {
          const instId = selectedInstitute.id || selectedInstitute._id;
          const accStatus = (selectedInstitute.accountStatus || 'active').toLowerCase();
          const matchedPlan = plans.find(
            (p) => p.id?.toLowerCase() === (selectedInstitute.planTier || '').toLowerCase()
          );
          const restrictions = selectedInstitute.restrictedFeatures || {};
          const instSubscriptions = subscriptions.filter((s) => (s.instituteId || s.userId) === instId);
          const currentSubscription =
            instSubscriptions.find((s) => ['active', 'trial'].includes((s.status || '').toLowerCase())) ||
            instSubscriptions[0] ||
            null;
          const instPayments = payments.filter((p) => p.instituteId === instId);
          const latestPayment = instPayments[0] || null;
          const instTrials = trials.filter((t) => t.instituteId === instId);
          const latestTrial = instTrials[0] || null;
          const licenseStatus = (
            selectedInstitute.licenseStatus ||
            selectedInstitute.subscriptionStatus ||
            currentSubscription?.status ||
            'unsubscribed'
          ).toLowerCase();
          const licenseValidUntil =
            selectedInstitute.validUntil ||
            selectedInstitute.trialEndsAt ||
            currentSubscription?.endAt ||
            latestTrial?.trialEndsAt ||
            latestTrial?.endAt;
          const licenseKey =
            selectedInstitute.licenseKey || currentSubscription?.licenseKey || latestTrial?.licenseKey || null;
          const effectiveAccess = getEffectiveAccess({
            ...selectedInstitute,
            licenseStatus,
            validUntil: licenseValidUntil,
          });
          const planAccessibleCount = matchedPlan
            ? features.filter((f) => getPlanMode(f, matchedPlan) !== 'locked').length
            : 0;
          const restrictionCount = features.filter(
            (f) => getRestrictionState(restrictions[f.feature_id]).isRestricted
          ).length;
          const effectiveAccessibleCount = features.filter(
            (f) =>
              f.enabled !== false &&
              !getRestrictionState(restrictions[f.feature_id]).isRestricted &&
              getPlanMode(f, matchedPlan) !== 'locked'
          ).length;
          const planQuotas = matchedPlan?.quotas || {};
          const trialStatus = latestTrial?.status || (licenseStatus === 'trial' ? 'trial' : null);
          const trialStart = latestTrial?.trialStartedAt || latestTrial?.startedAt;
          const trialEnd = latestTrial?.trialEndsAt || latestTrial?.endAt || selectedInstitute.trialEndsAt;

          return (
            <div className="space-y-4">
              {modalError && (
                <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
                  {modalError}
                </div>
              )}

              {/* Redesigned Popup Navigation Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                {[
                  { id: 'overview', label: 'Overview & Profile' },
                  { id: 'students', label: 'Students & Batches' },
                  { id: 'data', label: 'Academic Data' },
                  { id: 'features', label: `Feature Access (${effectiveAccessibleCount}/${features.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailsTab(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      detailsTab === tab.id
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {detailsTab === 'overview' && (
                <div className="space-y-5">
                  {/* Plan, Billing & Access Snapshot */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div className="min-w-0 overflow-hidden p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Plan</div>
                      <div className="text-zinc-200 font-medium truncate">
                        {matchedPlan?.name || selectedInstitute.planTier || 'No plan assigned'}
                      </div>
                      <div className="font-mono text-[11px] text-zinc-400 break-words">
                        {selectedInstitute.planTier || '—'}
                        {matchedPlan
                          ? ` • ${matchedPlan.currencySymbol || '₹'}${matchedPlan.price ?? 0}/${matchedPlan.durationDays || 30}d`
                          : ''}
                      </div>
                      {matchedPlan && (
                        <div className="text-[10px] text-zinc-500">
                          {formatQuota(planQuotas.maxStudents)} students • {formatQuota(planQuotas.maxBatches)} batches •{' '}
                          {formatQuota(planQuotas.maxStaff)} staff
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 overflow-hidden p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Subscription</div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={licenseStatus}>{licenseStatus}</StatusBadge>
                        {selectedInstitute.isLifetime && <StatusBadge tone="success">Lifetime</StatusBadge>}
                      </div>
                      <div
                        className="font-mono text-[11px] text-zinc-400 break-all leading-snug"
                        title={
                          currentSubscription
                            ? currentSubscription.id || currentSubscription._id
                            : 'No subscription record'
                        }
                      >
                        {currentSubscription
                          ? (currentSubscription.id || currentSubscription._id)
                          : 'No subscription record'}
                      </div>
                      {currentSubscription && (
                        <div className="text-[10px] text-zinc-500">
                          {formatDate(currentSubscription.startAt || currentSubscription.activatedAt)} →{' '}
                          {formatDate(currentSubscription.endAt || currentSubscription.validUntil)}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 overflow-hidden p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Effective Access</div>
                      <StatusBadge tone={effectiveAccess.tone}>{effectiveAccess.label}</StatusBadge>
                      <div className="text-[10px] text-zinc-500 break-words">
                        Account: {(selectedInstitute.accountStatus || 'active').toLowerCase()} • License: {licenseStatus}
                      </div>
                    </div>

                    <div className="min-w-0 overflow-hidden p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Payment</div>
                  <div className="text-zinc-200 font-medium">
                    {latestPayment
                      ? `${latestPayment.currencySymbol || '₹'}${latestPayment.amount ?? 0} ${latestPayment.currency || 'INR'}`
                      : 'No payment records'}
                  </div>
                  {latestPayment && (
                    <>
                      <StatusBadge status={latestPayment.status}>{latestPayment.status || 'unknown'}</StatusBadge>
                      <div className="text-[10px] text-zinc-500">
                        {instPayments.length} record(s) • {formatDate(latestPayment.createdAt)}
                      </div>
                    </>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Trial</div>
                  <div>
                    {trialStatus ? (
                      <StatusBadge status={trialStatus}>{trialStatus}</StatusBadge>
                    ) : (
                      <span className="text-[11px] text-zinc-400">No trial on record</span>
                    )}
                  </div>
                  {(trialStart || trialEnd) && (
                    <div className="text-[10px] text-zinc-500">
                      {formatDate(trialStart)} → {formatDate(trialEnd)}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">License</div>
                  <StatusBadge status={licenseStatus}>{licenseStatus}</StatusBadge>
                  <div className="font-mono text-[10px] text-zinc-400 break-all">
                    {licenseKey || 'No license key issued'}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {selectedInstitute.isLifetime
                      ? 'Lifetime license'
                      : `Valid until ${formatDate(licenseValidUntil)}`}
                  </div>
                </div>
              </div>

              {/* Profile & Operational Settings */}
              <form onSubmit={handleSaveProfile} className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-zinc-200">Profile</div>
                  {renderAccountBadge(selectedInstitute)}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Institute Name *</label>
                    <input
                      type="text"
                      disabled={!canManageInstitutes}
                      required
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Email *</label>
                    <input
                      type="email"
                      disabled={!canManageInstitutes}
                      required
                      value={profileEmail}
                      onChange={(e) => setProfileEmail(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Phone</label>
                    <input
                      type="text"
                      disabled={!canManageInstitutes}
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 disabled:opacity-60"
                    />
                  </div>
                </div>
                {canManageInstitutes && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                )}
              </form>

              {/* Lifecycle Controls (Super Admin Only) */}
              {canSuperManage && (
                <div className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-3">
                  <div className="text-xs font-semibold text-zinc-200">Account lifecycle</div>
                  <div className="flex flex-wrap gap-2">
                    {accStatus === 'active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setLifecycleMode('suspend');
                            setLifecycleReason('');
                          }}
                          className="px-3 py-1 rounded border border-amber-800/60 bg-amber-950/30 text-amber-300 hover:bg-amber-950/60 text-xs"
                        >
                          Suspend
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLifecycleMode('archive');
                            setLifecycleReason('');
                          }}
                          className="px-3 py-1 rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 text-xs"
                        >
                          Archive
                        </button>
                      </>
                    )}
                    {accStatus === 'suspended' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleLifecycleAction('reactivate', instId)}
                        className="px-3 py-1 rounded border border-emerald-800/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/60 text-xs"
                      >
                        Reactivate
                      </button>
                    )}
                    {accStatus === 'archived' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleLifecycleAction('restore', instId)}
                        className="px-3 py-1 rounded border border-emerald-800/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/60 text-xs"
                      >
                        Restore account
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setLifecycleMode('delete');
                        setLifecycleReason('');
                        setConfirmDeleteId('');
                      }}
                      className="px-3 py-1 rounded border border-red-900/60 bg-red-950/30 text-red-300 hover:bg-red-950/60 text-xs ml-auto"
                    >
                      Delete permanently
                    </button>
                  </div>

                  {lifecycleMode && (
                    <div className="p-3 rounded border border-zinc-800 bg-zinc-900 space-y-2.5">
                      {lifecycleMode === 'delete' && (
                        <div>
                          <div className="text-red-300 font-medium mb-1">
                            Type <code className="font-mono">{instId}</code> to confirm permanent deletion (blocked if financial/subscription records exist):
                          </div>
                          <input
                            type="text"
                            placeholder={instId}
                            value={confirmDeleteId}
                            onChange={(e) => setConfirmDeleteId(e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1 font-mono text-xs text-zinc-200"
                          />
                        </div>
                      )}
                      <div>
                        <input
                          type="text"
                          placeholder={`Required reason to ${lifecycleMode}...`}
                          value={lifecycleReason}
                          onChange={(e) => setLifecycleReason(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setLifecycleMode(null)}
                          className="px-2.5 py-1 rounded border border-zinc-800 text-zinc-400 text-xs"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleLifecycleAction(lifecycleMode, instId)}
                          className="px-3 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-xs font-medium disabled:opacity-50"
                        >
                          Confirm {lifecycleMode}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

                </div>
              )}

              {detailsTab === 'students' && (
                <InstituteBatchesStudentsSection institute={selectedInstitute} />
              )}

              {detailsTab === 'data' && (
                <InstituteDataSection institute={selectedInstitute} />
              )}

              {detailsTab === 'features' && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <div className="text-xs font-semibold text-zinc-200">
                    Access entitlements
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone="info">
                      Plan: {planAccessibleCount}/{features.length}
                    </StatusBadge>
                    <StatusBadge tone={restrictionCount > 0 ? 'danger' : 'neutral'}>
                      Institute restrictions: {restrictionCount}
                    </StatusBadge>
                    <StatusBadge
                      tone={
                        effectiveAccessibleCount === features.length
                          ? 'success'
                          : effectiveAccessibleCount > 0
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      Effective: {effectiveAccessibleCount}/{features.length}
                    </StatusBadge>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400 mb-2">
                  Effective access combines plan entitlements with institute restrictions.
                </p>

                {canSuperManage && bulkSelectedIds.length > 0 && (
                  <div className="p-2.5 mb-2 rounded-lg border border-zinc-800 bg-zinc-900 space-y-2">
                    <div className="text-[11px] font-medium text-zinc-200">
                      Bulk action ({bulkSelectedIds.length} selected)
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="Reason (required for bulk restrict)..."
                        value={bulkReason}
                        onChange={(e) => setBulkReason(e.target.value)}
                        className="flex-1 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-200"
                      />
                      <input
                        type="date"
                        title="Optional expiry date"
                        value={bulkExpiresAt}
                        onChange={(e) => setBulkExpiresAt(e.target.value)}
                        className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-200"
                      />
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleBulkRestrictions(true)}
                        className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-xs"
                      >
                        Restrict selected
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleBulkRestrictions(false)}
                        className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs"
                      >
                        Restore selected
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-zinc-800 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                        {canSuperManage && <th className="py-2 px-2 w-7"></th>}
                        <th className="py-2 px-3 font-medium">Screen / Feature</th>
                        <th className="py-2 px-3 font-medium">Type</th>
                        <th className="py-2 px-3 font-medium">Plan Access</th>
                        <th className="py-2 px-3 font-medium">Global</th>
                        <th className="py-2 px-3 font-medium">Institute Restriction</th>
                        <th className="py-2 px-3 font-medium">Effective</th>
                        {canSuperManage && (
                          <th className="py-2 px-3 font-medium text-right">Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {features.map((f) => {
                        const planMode = getPlanMode(f, matchedPlan);
                        const rawRest = restrictions[f.feature_id];
                        const { expiresAt: expStr, isRestricted, reason: restReason } =
                          getRestrictionState(rawRest);
                        const effectiveMode = f.enabled === false || isRestricted ? 'locked' : planMode;
                        const isChecked = bulkSelectedIds.includes(f.feature_id);

                        return (
                          <React.Fragment key={f.feature_id}>
                            <tr className="hover:bg-zinc-900/50">
                              {canSuperManage && (
                                <td className="py-2 px-2">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) =>
                                      setBulkSelectedIds((prev) =>
                                        e.target.checked
                                          ? [...prev, f.feature_id]
                                          : prev.filter((x) => x !== f.feature_id)
                                      )
                                    }
                                  />
                                </td>
                              )}
                              <td className="py-2 px-3">
                                <div className="text-zinc-200 font-medium">{f.feature_name}</div>
                                <div className="font-mono text-[10px] text-zinc-500">{f.feature_id}</div>
                              </td>
                              <td className="py-2 px-3">
                                <span className="font-mono text-[10px] text-zinc-500">
                                  {f.feature_type === 'screen' ? 'screen' : 'feature'}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-zinc-300">
                                {matchedPlan ? planMode.replace(/_/g, ' ') : 'no plan'}
                              </td>
                              <td className="py-2 px-3">
                                <StatusBadge status={f.enabled !== false ? 'enabled' : 'disabled'}>
                                  {f.enabled !== false ? 'Enabled' : 'Disabled'}
                                </StatusBadge>
                              </td>
                              <td className="py-2 px-3">
                                {isRestricted ? (
                                  <div>
                                    <StatusBadge tone="danger">Restricted</StatusBadge>
                                    <div className="text-[10px] text-zinc-400">{restReason}</div>
                                    {(rawRest?.createdBy || expStr) && (
                                      <div className="text-[10px] font-mono text-zinc-500">
                                        {rawRest?.createdBy ? `by ${rawRest.createdBy}` : ''}
                                        {expStr ? ` • exp ${formatDate(expStr)}` : ''}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-zinc-500 text-[11px]">None</span>
                                )}
                              </td>
                              <td className="py-2 px-3">
                                <StatusBadge status={effectiveMode}>
                                  {effectiveMode.replace(/_/g, ' ')}
                                </StatusBadge>
                              </td>
                              {canSuperManage && (
                                <td className="py-2 px-3 text-right">
                                  {isRestricted ? (
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => handleSaveRestriction(f.feature_id, false)}
                                      className="px-2 py-1 rounded border border-emerald-800/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/60 text-[11px]"
                                    >
                                      Restore
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => {
                                        setRestrictTargetId(f.feature_id);
                                        setRestrictReason('');
                                        setRestrictExpiresAt('');
                                        setModalError(null);
                                      }}
                                      className="px-2 py-1 rounded border border-red-900/60 bg-red-950/30 text-red-300 hover:bg-red-950/60 text-[11px]"
                                    >
                                      Restrict
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>
                            {canSuperManage && restrictTargetId === f.feature_id && (
                              <tr className="bg-zinc-950/80">
                                <td colSpan={canSuperManage ? 8 : 6} className="p-3">
                                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                    <input
                                      type="text"
                                      placeholder="Enter required restriction reason..."
                                      value={restrictReason}
                                      onChange={(e) => setRestrictReason(e.target.value)}
                                      className="flex-1 bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200"
                                    />
                                    <input
                                      type="date"
                                      title="Optional expiry date"
                                      value={restrictExpiresAt}
                                      onChange={(e) => setRestrictExpiresAt(e.target.value)}
                                      className="bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-200"
                                    />
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() =>
                                        handleSaveRestriction(
                                          f.feature_id,
                                          true,
                                          restrictReason,
                                          restrictExpiresAt
                                        )
                                      }
                                      className="px-3 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-xs font-medium disabled:opacity-50"
                                    >
                                      Confirm Restrict
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRestrictTargetId(null)}
                                      className="px-2.5 py-1 rounded border border-zinc-800 text-zinc-400 text-xs"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              )}
            </div>
          );
        })()}
        </div>
      )}

      <InstituteExportSidebar
        isOpen={exportSidebarOpen}
        onClose={() => setExportSidebarOpen(false)}
        institute={selectedInstitute}
        csrfToken={csrfToken}
      />
    </div>
  );
}
