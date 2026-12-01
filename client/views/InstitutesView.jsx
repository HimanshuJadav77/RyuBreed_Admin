import React, { useMemo, useState } from 'react';
import Modal from '../components/Modal.jsx';
import DataTable from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { PERMISSIONS, hasPermission, isSuperAdmin } from '../utils/rbac.js';
import { Check, Copy, Plus, RefreshCw, Sliders } from 'lucide-react';

export default function InstitutesView({
  institutes = [],
  plans = [],
  features = [],
  user = null,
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
  const [copiedId, setCopiedId] = useState(null);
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

  const handleCopy = (id) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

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
    if (acc === 'suspended') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-medium bg-amber-950/60 text-amber-400 border border-amber-800/40">
          Suspended
        </span>
      );
    }
    if (acc === 'archived') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-400 border border-zinc-700">
          Archived
        </span>
      );
    }
    return (
      <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
        Active
      </span>
    );
  };

  const renderSubStatusBadge = (inst) => {
    const status = (inst.licenseStatus || inst.subscriptionStatus || 'unsubscribed').toLowerCase();
    const styles = {
      active: 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40',
      trial: 'bg-sky-950/60 text-sky-400 border-sky-800/40',
      expired: 'bg-amber-950/60 text-amber-400 border-amber-800/40',
      revoked: 'bg-red-950/60 text-red-400 border-red-800/40',
      unsubscribed: 'bg-zinc-800 text-zinc-400 border-zinc-700',
    };
    return (
      <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-mono border capitalize ${styles[status] || styles.unsubscribed}`}>
        {status}
      </span>
    );
  };

  const columns = [
    {
      key: 'name',
      label: 'Institute',
      sortable: true,
      render: (inst) => {
        const instId = inst.id || inst._id || 'unknown';
        return (
          <div>
            <div className="font-medium text-zinc-200">{inst.name || 'Unnamed Institute'}</div>
            <div className="text-zinc-400 text-[11px]">{inst.email || 'No email'}</div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <code className="text-[10px] font-mono text-zinc-500">{instId}</code>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopy(instId);
                }}
                title="Copy UID"
                className="text-zinc-500 hover:text-zinc-300"
              >
                {copiedId === instId ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
              </button>
            </div>
          </div>
        );
      },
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
      render: (inst) => (
        <span className="font-mono text-[11px] text-zinc-300">{inst.planTier || 'None'}</span>
      ),
    },
    {
      key: 'subscriptionStatus',
      label: 'Subscription',
      sortable: true,
      sortValue: (inst) => inst.licenseStatus || inst.subscriptionStatus || 'unsubscribed',
      render: renderSubStatusBadge,
    },
    {
      key: 'studentsCount',
      label: 'Usage',
      render: (inst) => (
        <span className="font-mono text-[11px] text-zinc-400">
          {inst.studentsCount ?? 0} students • {inst.batchesCount ?? 0} batches
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Registered / Activity',
      sortable: true,
      sortValue: (inst) => inst.createdAt || '',
      render: (inst) => (
        <div className="font-mono text-[11px] text-zinc-400">
          <div>Reg: {inst.createdAt ? new Date(inst.createdAt).toLocaleDateString('en-IN') : '—'}</div>
          <div className="text-[10px] text-zinc-500">
            Act: {(inst.lastSyncedAt || inst.updatedAt) ? new Date(inst.lastSyncedAt || inst.updatedAt).toLocaleDateString('en-IN') : '—'}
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
              Assign Plan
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

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Institutes</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Manage institute accounts, lifecycle states, subscriptions, and feature restrictions.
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
              <span>Create Institute</span>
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
        searchPlaceholder="Search by institute name, email, or UID..."
        searchFields={['name', 'email', 'id', '_id']}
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

      {/* Create Institute Modal */}
      <Modal
        isOpen={modalType === 'create'}
        onClose={closeModal}
        title="Create Institute"
        description="Register a new institute record with a unique identifier."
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
            ? 'Assign Subscription Plan'
            : modalType === 'trial'
              ? 'Grant 7-Day Trial'
              : 'Revoke Subscription'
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
            <label className="block font-medium text-zinc-300 mb-1">Audit Reason</label>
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

      {/* DetailsDialog: Profile, Lifecycle & Feature Restrictions */}
      <DetailsDialog
        isOpen={modalType === 'details' && Boolean(selectedInstitute)}
        onClose={closeModal}
        title={selectedInstitute ? `${selectedInstitute.name || 'Institute'} — Details` : 'Institute Details'}
        subtitle={
          selectedInstitute
            ? `ID: ${selectedInstitute.id || selectedInstitute._id} • Account: ${(selectedInstitute.accountStatus || 'active').toUpperCase()} • Plan: ${selectedInstitute.planTier || 'None'}`
            : ''
        }
        footer={
          <button
            type="button"
            onClick={closeModal}
            className="px-4 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200"
          >
            Close
          </button>
        }
      >
        {selectedInstitute && (() => {
          const instId = selectedInstitute.id || selectedInstitute._id;
          const accStatus = (selectedInstitute.accountStatus || 'active').toLowerCase();
          const matchedPlan = plans.find(
            (p) => p.id?.toLowerCase() === (selectedInstitute.planTier || '').toLowerCase()
          );
          const restrictions = selectedInstitute.restrictedFeatures || {};

          return (
            <div className="space-y-5">
              {modalError && (
                <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
                  {modalError}
                </div>
              )}

              {/* Profile & Operational Settings */}
              <form onSubmit={handleSaveProfile} className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-zinc-200">Institute Profile & Settings</div>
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
                      Save Profile
                    </button>
                  </div>
                )}
              </form>

              {/* Lifecycle Controls (Super Admin Only) */}
              {canSuperManage && (
                <div className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-3">
                  <div className="text-xs font-semibold text-zinc-200">Account Lifecycle (Super Admin)</div>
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
                          Suspend Account
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLifecycleMode('archive');
                            setLifecycleReason('');
                          }}
                          className="px-3 py-1 rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 text-xs"
                        >
                          Archive Account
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
                        Reactivate Account
                      </button>
                    )}
                    {accStatus === 'archived' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleLifecycleAction('restore', instId)}
                        className="px-3 py-1 rounded border border-emerald-800/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/60 text-xs"
                      >
                        Restore Archived Account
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
                      Delete Permanently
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

              {/* Feature Entitlements & Manual Restrictions */}
              <div>
                <div className="text-xs font-semibold text-zinc-200 mb-1">
                  Feature Entitlements & Manual Restrictions
                </div>
                <p className="text-[11px] text-zinc-400 mb-2">
                  Precedence: Global Disable → Manual Institute Restriction → Plan Entitlement. Restoring removes only manual restrictions.
                </p>

                {canSuperManage && bulkSelectedIds.length > 0 && (
                  <div className="p-2.5 mb-2 rounded-lg border border-zinc-800 bg-zinc-900 space-y-2">
                    <div className="text-[11px] font-medium text-zinc-200">
                      Bulk Action ({bulkSelectedIds.length} selected)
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
                        Restrict Selected
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleBulkRestrictions(false)}
                        className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-xs"
                      >
                        Restore Selected
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-zinc-800 overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                        {canSuperManage && <th className="py-2 px-2 w-7"></th>}
                        <th className="py-2 px-3 font-medium">Feature</th>
                        <th className="py-2 px-3 font-medium">Plan</th>
                        <th className="py-2 px-3 font-medium">Global</th>
                        <th className="py-2 px-3 font-medium">Manual Restriction</th>
                        <th className="py-2 px-3 font-medium">Effective</th>
                        {canSuperManage && (
                          <th className="py-2 px-3 font-medium text-right">Action</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {features.map((f) => {
                        const planMode = f.feature_type === 'screen'
                          ? (matchedPlan?.screenPermissions?.[f.feature_id] || 'locked')
                          : (matchedPlan?.featurePermissions?.[f.feature_id] || 'locked');
                        const rawRest = restrictions[f.feature_id];
                        const expStr = rawRest?.expiresAt || null;
                        const isExpiredTemp = expStr && Date.parse(expStr) <= Date.now();
                        const isRestricted = Boolean(
                          !isExpiredTemp &&
                          (rawRest === true ||
                            typeof rawRest === 'string' ||
                            (rawRest && rawRest.restricted === true))
                        );
                        const restReason = typeof rawRest === 'string'
                          ? rawRest
                          : (rawRest?.reason || 'restricted_by_admin');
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
                              <td className="py-2 px-3 font-mono text-[11px] text-zinc-300">
                                {matchedPlan ? planMode : 'no_plan'}
                              </td>
                              <td className="py-2 px-3">
                                {f.enabled !== false ? (
                                  <span className="text-emerald-400 text-[11px]">Enabled</span>
                                ) : (
                                  <span className="text-red-400 text-[11px]">Disabled</span>
                                )}
                              </td>
                              <td className="py-2 px-3">
                                {isRestricted ? (
                                  <div>
                                    <span className="text-red-400 font-medium text-[11px]">Restricted</span>
                                    <div className="text-[10px] text-zinc-400">{restReason}</div>
                                    {(rawRest?.createdBy || expStr) && (
                                      <div className="text-[10px] font-mono text-zinc-500">
                                        {rawRest?.createdBy ? `by ${rawRest.createdBy}` : ''}
                                        {expStr ? ` • exp ${new Date(expStr).toLocaleDateString('en-IN')}` : ''}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-zinc-500 text-[11px]">None</span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-zinc-200">
                                {effectiveMode}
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
                                <td colSpan={7} className="p-3">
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
            </div>
          );
        })()}
      </DetailsDialog>
    </div>
  );
}
