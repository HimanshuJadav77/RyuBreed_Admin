import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Download,
  Building2,
  ShieldAlert,
  RotateCcw,
  Archive,
  Trash2,
  Award,
  Clock,
  Ban,
  Save,
  Check,
  X,
  Sliders,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import DataTable, { StatusBadge } from '../components/DataTable';
import EntityCell, { CopyId } from '../components/EntityCell';
import Modal, { ConfirmDialog } from '../components/Modal';
import InstituteBatchesStudentsSection from '../components/InstituteBatchesStudentsSection';
import InstituteDataSection from '../components/InstituteDataSection';
import InstituteExportSidebar from '../components/InstituteExportSidebar';
import { hasPermission } from '../utils/rbac';
import { formatDate, formatNumber } from '../utils/format';

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'trial', label: 'Trial' },
  { id: 'suspended', label: 'Suspended' },
  { id: 'archived', label: 'Archived' },
];

const DETAIL_TABS = [
  { id: 'overview', label: 'Overview & Profile' },
  { id: 'roster', label: 'Students & Batches' },
  { id: 'data', label: 'Academic Data' },
  { id: 'access', label: 'Feature Access' },
];

export default function InstitutesView({ user, csrfToken, onNotify }) {
  const [institutes, setInstitutes] = useState([]);
  const [plans, setPlans] = useState([]);
  const [features, setFeatures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  const [selectedId, setSelectedId] = useState(null);
  const [detailTab, setDetailTab] = useState('overview');
  const [exportOpen, setExportOpen] = useState(false);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [trialModalOpen, setTrialModalOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Create form
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    phone: '',
    ownerName: '',
    address: '',
  });

  // Profile edit form
  const [profileForm, setProfileForm] = useState({
    name: '',
    email: '',
    phone: '',
    ownerName: '',
    address: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Plan activation form
  const [planForm, setPlanForm] = useState({
    planId: '',
    billingCycle: 'monthly',
    durationDays: 30,
  });

  // Trial form
  const [trialForm, setTrialForm] = useState({
    planId: '',
    durationDays: 14,
  });

  // Feature restriction form
  const [restrictionForm, setRestrictionForm] = useState({
    featureKey: '',
    allowed: false,
    reason: '',
  });

  const canManage = hasPermission(user, 'institutes.manage');
  const canDelete = hasPermission(user, 'institutes.delete');
  const canManageSubs = hasPermission(user, 'subscriptions.manage');
  const canExport = hasPermission(user, 'data_transfer.view');

  const fetchInstitutes = useCallback(async () => {
    setLoading(true);
    try {
      const [instRes, plansRes, featRes] = await Promise.all([
        fetch('/api/institutes', { credentials: 'same-origin' }),
        fetch('/api/plans', { credentials: 'same-origin' }).catch(() => null),
        fetch('/api/features', { credentials: 'same-origin' }).catch(() => null),
      ]);
      const instJson = await instRes.json();
      if (!instRes.ok || instJson.success === false) {
        throw new Error(instJson.error || 'Failed to load institutes');
      }
      const list = Array.isArray(instJson.institutes) ? instJson.institutes : [];
      setInstitutes(list);

      if (plansRes?.ok) {
        const pJson = await plansRes.json();
        const pList = Array.isArray(pJson.plans) ? pJson.plans : [];
        setPlans(pList);
        if (pList.length > 0) {
          setPlanForm((prev) => ({ ...prev, planId: prev.planId || pList[0].id }));
          setTrialForm((prev) => ({ ...prev, planId: prev.planId || pList[0].id }));
        }
      } else if (Array.isArray(instJson.plans)) {
        setPlans(instJson.plans);
      }

      if (featRes?.ok) {
        const fJson = await featRes.json();
        setFeatures(Array.isArray(fJson.features) ? fJson.features : []);
      }
    } catch (err) {
      onNotify?.(err.message || 'Unable to fetch institutes', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchInstitutes();
  }, [fetchInstitutes]);

  const selectedInstitute = useMemo(
    () => institutes.find((inst) => inst.id === selectedId) || null,
    [institutes, selectedId]
  );

  useEffect(() => {
    if (!selectedInstitute) return;
    setProfileForm({
      name: selectedInstitute.name || '',
      email: selectedInstitute.email || '',
      phone: selectedInstitute.phone || '',
      ownerName: selectedInstitute.ownerName || selectedInstitute.adminName || '',
      address: selectedInstitute.address || '',
    });
  }, [selectedInstitute]);

  const stats = useMemo(() => {
    let active = 0;
    let trial = 0;
    let suspended = 0;
    for (const inst of institutes) {
      const st = String(inst.status || inst.subscriptionStatus || '').toLowerCase();
      if (st === 'suspended') suspended += 1;
      else if (st === 'trial') trial += 1;
      else if (st !== 'archived') active += 1;
    }
    return { total: institutes.length, active, trial, suspended };
  }, [institutes]);

  const planNameById = useMemo(() => {
    const map = new Map();
    for (const p of plans) {
      map.set(String(p.id).toLowerCase(), p.name || p.id);
    }
    return map;
  }, [plans]);

  const resolvePlanLabel = (row) => {
    if (!row) return 'Unassigned';
    if (row.planName) return row.planName;
    const tier = row.planTier || row.planId || row.currentPlanId;
    if (!tier) return 'Unassigned';
    return planNameById.get(String(tier).toLowerCase()) || tier;
  };

  const filteredInstitutes = useMemo(() => {
    if (statusFilter === 'all') return institutes;
    return institutes.filter((inst) => {
      const st = String(inst.status || '').toLowerCase();
      const subSt = String(inst.subscriptionStatus || inst.planStatus || '').toLowerCase();
      if (statusFilter === 'trial') return st === 'trial' || subSt === 'trial';
      return st === statusFilter;
    });
  }, [institutes, statusFilter]);

  const postAction = async (url, body, successMessage) => {
    setActionLoading(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ ...body, _csrf: csrfToken }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Operation failed');
      }
      onNotify?.(successMessage || data.message || 'Action completed', 'success');
      await fetchInstitutes();
      return data;
    } catch (err) {
      onNotify?.(err.message || 'Request failed', 'error');
      return null;
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateInstitute = async (event) => {
    event.preventDefault();
    // Client-side validations
    if (!createForm.name.trim()) {
      onNotify?.('Institute name is required.', 'warning');
      return;
    }
    if (createForm.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createForm.email.trim())) {
      onNotify?.('Invalid email format.', 'warning');
      return;
    }
    if (createForm.phone && !/^[\+]?[\d\s\-\(\)]{10,}$/.test(createForm.phone.trim())) {
      onNotify?.('Phone number must be at least 10 digits.', 'warning');
      return;
    }
    const result = await postAction('/api/institutes', createForm, 'Institute created successfully');
    if (result) {
      setCreateOpen(false);
      setCreateForm({ name: '', email: '', phone: '', ownerName: '', address: '' });
    }
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    if (!selectedInstitute) return;
    // Client-side validations
    if (!profileForm.name.trim()) {
      onNotify?.('Institute name is required.', 'warning');
      return;
    }
    if (profileForm.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileForm.email.trim())) {
      onNotify?.('Invalid email format.', 'warning');
      return;
    }
    if (profileForm.phone && !/^[\+]?[\d\s\-\(\)]{10,}$/.test(profileForm.phone.trim())) {
      onNotify?.('Phone number must be at least 10 digits.', 'warning');
      return;
    }
    setSavingProfile(true);
    await postAction(
      `/api/institutes/${encodeURIComponent(selectedInstitute.id)}/update`,
      profileForm,
      'Institute profile updated'
    );
    setSavingProfile(false);
  };

  const handleActivatePlan = async (event) => {
    event.preventDefault();
    if (!selectedInstitute || !planForm.planId) return;
    const ok = await postAction(
      '/api/plans/activate',
      {
        instituteId: selectedInstitute.id,
        planId: planForm.planId,
        billingCycle: planForm.billingCycle,
        durationDays: Number(planForm.durationDays) || 30,
      },
      'Plan activated for institute'
    );
    if (ok) setPlanModalOpen(false);
  };

  const handleGrantTrial = async (event) => {
    event.preventDefault();
    if (!selectedInstitute) return;
    const ok = await postAction(
      '/api/trials/grant',
      {
        instituteId: selectedInstitute.id,
        planId: trialForm.planId || undefined,
        durationDays: Number(trialForm.durationDays) || 14,
      },
      'Trial granted for institute'
    );
    if (ok) setTrialModalOpen(false);
  };

  const handleSaveRestriction = async (event) => {
    event.preventDefault();
    if (!selectedInstitute || !restrictionForm.featureKey) {
      onNotify?.('Select a feature key first.', 'warning');
      return;
    }
    const ok = await postAction(
      '/api/institutes/restrictions',
      {
        instituteId: selectedInstitute.id,
        featureKey: restrictionForm.featureKey,
        allowed: restrictionForm.allowed,
        reason: restrictionForm.reason || 'Admin override',
      },
      'Feature access rule updated'
    );
    if (ok) {
      setRestrictionForm({ featureKey: '', allowed: false, reason: '' });
    }
  };

  const handleToggleQuickRestriction = async (featureKey, currentAllowed) => {
    if (!selectedInstitute) return;
    await postAction(
      '/api/institutes/restrictions',
      {
        instituteId: selectedInstitute.id,
        featureKey,
        allowed: !currentAllowed,
        reason: !currentAllowed ? 'Re-enabled by administrator' : 'Restricted by administrator',
      },
      `${featureKey} ${!currentAllowed ? 'enabled' : 'restricted'}`
    );
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction || !selectedInstitute) return;
    const { type } = confirmAction;
    let ok = null;
    if (type === 'suspend') {
      ok = await postAction(
        '/api/institutes/suspend',
        { instituteId: selectedInstitute.id, reason: 'Suspended from Admin Console' },
        'Institute suspended'
      );
    } else if (type === 'reactivate') {
      ok = await postAction(
        '/api/institutes/reactivate',
        { instituteId: selectedInstitute.id },
        'Institute reactivated'
      );
    } else if (type === 'archive') {
      ok = await postAction(
        '/api/institutes/archive',
        { instituteId: selectedInstitute.id },
        'Institute archived'
      );
    } else if (type === 'restore') {
      ok = await postAction(
        '/api/institutes/restore',
        { instituteId: selectedInstitute.id },
        'Institute restored'
      );
    } else if (type === 'revoke') {
      ok = await postAction(
        '/api/subscriptions/revoke',
        { instituteId: selectedInstitute.id, reason: 'Revoked by administrator' },
        'Subscription revoked'
      );
    } else if (type === 'delete') {
      ok = await postAction(
        `/api/institutes/${encodeURIComponent(selectedInstitute.id)}/delete`,
        {},
        'Institute permanently deleted'
      );
      if (ok) setSelectedId(null);
    }
    if (ok) setConfirmAction(null);
  };

  // ==================== DETAIL WORKSPACE VIEW ====================
  if (selectedInstitute) {
    const instStatus = String(selectedInstitute.status || 'active').toLowerCase();
    const restrictionsMap = selectedInstitute.featureRestrictions || selectedInstitute.restrictions || {};
    const restrictionEntries = Object.entries(restrictionsMap);

    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="All Institutes"
          onBack={() => {
            setSelectedId(null);
            setDetailTab('overview');
          }}
          title={selectedInstitute.name || 'Unnamed Institute'}
          meta={<StatusBadge status={instStatus} />}
          description={
            <span className="inline-flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <CopyId id={selectedInstitute.id} prefix="ID:" maxLength={24} />
              {selectedInstitute.email && <span>{selectedInstitute.email}</span>}
              {selectedInstitute.phone && (
                <span className="font-mono tabular-nums">{selectedInstitute.phone}</span>
              )}
            </span>
          }
          actions={
            <>
              {canExport && (
                <button
                  type="button"
                  onClick={() => setExportOpen(true)}
                  className="btn btn-md btn-secondary"
                >
                  <Download className="w-4 h-4" />
                  Export Excel
                </button>
              )}
              {canManageSubs && (
                <>
                  <button
                    type="button"
                    onClick={() => setTrialModalOpen(true)}
                    className="btn btn-md btn-secondary"
                  >
                    <Clock className="w-4 h-4" />
                    Grant Trial
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanModalOpen(true)}
                    className="btn btn-md btn-primary"
                  >
                    <Award className="w-4 h-4" />
                    Activate Plan
                  </button>
                </>
              )}
            </>
          }
        />

        {/* Workspace Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            label="Active Plan"
            value={resolvePlanLabel(selectedInstitute)}
            subtext={
              selectedInstitute.subscriptionStatus
                ? `Status: ${selectedInstitute.subscriptionStatus}`
                : 'No active subscription'
            }
          />
          <MetricCard
            label="Expires / Trial End"
            value={
              selectedInstitute.expiresAt ||
              selectedInstitute.endAt ||
              selectedInstitute.subscriptionEndDate ||
              selectedInstitute.trialEndsAt
                ? formatDate(
                    selectedInstitute.expiresAt ||
                      selectedInstitute.endAt ||
                      selectedInstitute.subscriptionEndDate ||
                      selectedInstitute.trialEndsAt
                  )
                : '—'
            }
            subtext="Current billing cycle end"
          />
          <MetricCard
            label="Students"
            value={formatNumber(selectedInstitute.studentCount ?? selectedInstitute.studentsCount ?? 0)}
            subtext="Enrolled roster count"
          />
          <MetricCard
            label="Created"
            value={formatDate(selectedInstitute.createdAt) || '—'}
            subtext={selectedInstitute.ownerName || 'Institute registration'}
          />
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="border-b border-line flex items-center gap-1 overflow-x-auto">
          {DETAIL_TABS.map((tab) => {
            const active = detailTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailTab(tab.id)}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
                  active
                    ? 'border-brand text-brand'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Overview & Profile */}
        {detailTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form onSubmit={handleSaveProfile} className="lg:col-span-8 panel overflow-hidden">
              <div className="panel-header">
                <div>
                  <h2 className="text-sm font-display font-semibold text-ink">
                    Institute Profile
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Core contact and organizational metadata
                  </p>
                </div>
                {canManage && (
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="btn btn-sm btn-primary"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingProfile ? 'Saving...' : 'Save Changes'}
                  </button>
                )}
              </div>

              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="field-label">Institute Name</label>
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                    disabled={!canManage}
                    className="field-input"
                  />
                </div>
                <div>
                  <label className="field-label">Primary Email</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm((p) => ({ ...p, email: e.target.value }))}
                    disabled={!canManage}
                    className="field-input"
                  />
                </div>
                <div>
                  <label className="field-label">Phone Number</label>
                  <input
                    type="text"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    disabled={!canManage}
                    className="field-input"
                  />
                </div>
                <div>
                  <label className="field-label">Owner / Principal</label>
                  <input
                    type="text"
                    value={profileForm.ownerName}
                    onChange={(e) => setProfileForm((p) => ({ ...p, ownerName: e.target.value }))}
                    disabled={!canManage}
                    className="field-input"
                  />
                </div>
                <div>
                  <label className="field-label">Address / City</label>
                  <input
                    type="text"
                    value={profileForm.address}
                    onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                    disabled={!canManage}
                    className="field-input"
                  />
                </div>
              </div>
            </form>

            {/* Lifecycle & Governance Controls */}
            <div className="lg:col-span-4 panel overflow-hidden flex flex-col">
              <div className="panel-header">
                <h2 className="text-sm font-display font-semibold text-ink">
                  Account Lifecycle
                </h2>
              </div>
              <div className="p-4 space-y-2.5 flex-1">
                {canManage && instStatus !== 'suspended' && instStatus !== 'archived' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'suspend',
                        title: 'Suspend Institute',
                        message: `Suspend "${selectedInstitute.name}"? Users will lose app access until reactivated.`,
                        confirmLabel: 'Suspend Institute',
                        variant: 'danger',
                      })
                    }
                    className="btn btn-md btn-warn w-full justify-start"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    Suspend Account
                  </button>
                )}

                {canManage && instStatus === 'suspended' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'reactivate',
                        title: 'Reactivate Institute',
                        message: `Restore normal operational access for "${selectedInstitute.name}"?`,
                        confirmLabel: 'Reactivate',
                        variant: 'primary',
                      })
                    }
                    className="btn btn-md btn-ok w-full justify-start"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reactivate Account
                  </button>
                )}

                {canManage && instStatus !== 'archived' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'archive',
                        title: 'Archive Institute',
                        message: `Archive "${selectedInstitute.name}"? It can be restored later from the Archived filter.`,
                        confirmLabel: 'Archive',
                        variant: 'danger',
                      })
                    }
                    className="btn btn-md btn-secondary w-full justify-start"
                  >
                    <Archive className="w-4 h-4" />
                    Archive Institute
                  </button>
                )}

                {canManage && instStatus === 'archived' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'restore',
                        title: 'Restore Institute',
                        message: `Restore "${selectedInstitute.name}" from archive?`,
                        confirmLabel: 'Restore',
                        variant: 'primary',
                      })
                    }
                    className="btn btn-md btn-ok w-full justify-start"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Restore from Archive
                  </button>
                )}

                {canManageSubs && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmAction({
                        type: 'revoke',
                        title: 'Revoke Subscription',
                        message: `Immediately revoke active subscription access for "${selectedInstitute.name}"?`,
                        confirmLabel: 'Revoke Subscription',
                        variant: 'danger',
                      })
                    }
                    className="btn btn-md btn-danger w-full justify-start"
                  >
                    <Ban className="w-4 h-4" />
                    Revoke Active Subscription
                  </button>
                )}

                {canDelete && (
                  <div className="pt-3 mt-3 border-t border-line">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          type: 'delete',
                          title: 'Permanently Delete Institute',
                          message: `This will permanently delete "${selectedInstitute.name}" and cannot be undone. Are you sure?`,
                          confirmLabel: 'Delete Permanently',
                          variant: 'danger',
                        })
                      }
                      className="btn btn-md btn-danger w-full justify-start"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete Permanently
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Students & Batches */}
        {detailTab === 'roster' && (
          <InstituteBatchesStudentsSection
            instituteId={selectedInstitute.id}
            csrfToken={csrfToken}
            onNotify={onNotify}
          />
        )}

        {/* Tab 3: Academic Data */}
        {detailTab === 'data' && (
          <InstituteDataSection
            instituteId={selectedInstitute.id}
            csrfToken={csrfToken}
            onNotify={onNotify}
          />
        )}

        {/* Tab 4: Feature Access */}
        {detailTab === 'access' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 panel overflow-hidden">
              <div className="panel-header">
                <div>
                  <h2 className="text-sm font-display font-semibold text-ink">
                    Active Feature Overrides
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Per-institute allow or deny overrides applied on top of plan entitlements
                  </p>
                </div>
              </div>
              <div className="divide-y divide-line">
                {restrictionEntries.length === 0 && features.length === 0 ? (
                  <div className="p-8 text-center text-xs text-ink-muted">
                    No feature overrides configured for this institute.
                  </div>
                ) : (
                  (features.length > 0
                    ? features.map((f) => {
                        const key = f.feature_id || f.key || f.id || '';
                        const entry = restrictionsMap[key];
                        const isBlocked =
                          entry === false || entry?.allowed === false || entry?.restricted === true;
                        return {
                          key,
                          name: f.feature_name || f.name || key,
                          allowed: !isBlocked,
                          reason: entry?.reason || '',
                        };
                      })
                    : restrictionEntries.map(([key, entry]) => ({
                        key,
                        name: key,
                        allowed: !(entry === false || entry?.allowed === false || entry?.restricted === true),
                        reason: entry?.reason || '',
                      }))
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-hover/50"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink truncate">{item.name}</p>
                        <p className="text-xs font-mono text-ink-muted truncate">
                          {item.key}
                          {item.reason ? ` · ${item.reason}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <StatusBadge
                          status={item.allowed ? 'enabled' : 'restricted'}
                          label={item.allowed ? 'Allowed' : 'Restricted'}
                        />
                        {canManage && (
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleToggleQuickRestriction(item.key, item.allowed)}
                            className={`btn btn-sm ${item.allowed ? 'btn-danger' : 'btn-ok'}`}
                          >
                            {item.allowed ? <X className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                            {item.allowed ? 'Restrict' : 'Allow'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {canManage && (
              <form onSubmit={handleSaveRestriction} className="lg:col-span-5 panel overflow-hidden h-fit">
                <div className="panel-header">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-ink-muted" />
                    <h2 className="text-sm font-display font-semibold text-ink">
                      Apply Custom Override
                    </h2>
                  </div>
                </div>
                <div className="p-5 space-y-4">
                  <div>
                    <label className="field-label">Feature Key</label>
                    <input
                      type="text"
                      value={restrictionForm.featureKey}
                      onChange={(e) =>
                        setRestrictionForm((r) => ({ ...r, featureKey: e.target.value }))
                      }
                      placeholder="e.g. cloud_backup, sms_alerts"
                      className="field-input font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="field-label">Access Policy</label>
                    <select
                      value={restrictionForm.allowed ? 'allow' : 'deny'}
                      onChange={(e) =>
                        setRestrictionForm((r) => ({ ...r, allowed: e.target.value === 'allow' }))
                      }
                      className="field-select w-full"
                    >
                      <option value="deny">Restrict (Deny Access)</option>
                      <option value="allow">Allow (Override Enabled)</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Audit Reason</label>
                    <input
                      type="text"
                      value={restrictionForm.reason}
                      onChange={(e) =>
                        setRestrictionForm((r) => ({ ...r, reason: e.target.value }))
                      }
                      placeholder="Optional note for audit trail"
                      className="field-input"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="btn btn-md btn-primary w-full"
                  >
                    Apply Override
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Export Slide-Over */}
        <InstituteExportSidebar
          isOpen={exportOpen}
          onClose={() => setExportOpen(false)}
          institute={selectedInstitute}
          csrfToken={csrfToken}
          onNotify={onNotify}
        />

        {/* Activate Plan Modal */}
        <Modal
          isOpen={planModalOpen}
          onClose={() => setPlanModalOpen(false)}
          title="Activate Plan"
          description={`Assign and activate a subscription plan for ${selectedInstitute.name}.`}
          footer={
            <>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="btn btn-md btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleActivatePlan}
                className="btn btn-md btn-primary"
              >
                {actionLoading ? 'Activating...' : 'Activate Plan'}
              </button>
            </>
          }
        >
          <form onSubmit={handleActivatePlan} className="space-y-4">
            <div>
              <label className="field-label">Subscription Plan</label>
              <select
                value={planForm.planId}
                onChange={(e) => setPlanForm((p) => ({ ...p, planId: e.target.value }))}
                className="field-select w-full"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">Billing Cycle</label>
                <select
                  value={planForm.billingCycle}
                  onChange={(e) =>
                    setPlanForm((p) => ({
                      ...p,
                      billingCycle: e.target.value,
                      durationDays: e.target.value === 'yearly' ? 365 : 30,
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
                  max={3650}
                  value={planForm.durationDays}
                  onChange={(e) => setPlanForm((p) => ({ ...p, durationDays: e.target.value }))}
                  className="field-input font-mono tabular-nums"
                />
              </div>
            </div>
          </form>
        </Modal>

        {/* Grant Trial Modal */}
        <Modal
          isOpen={trialModalOpen}
          onClose={() => setTrialModalOpen(false)}
          title="Grant Trial Access"
          description={`Start or extend an evaluation trial for ${selectedInstitute.name}.`}
          footer={
            <>
              <button
                type="button"
                onClick={() => setTrialModalOpen(false)}
                className="btn btn-md btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleGrantTrial}
                className="btn btn-md btn-primary"
              >
                {actionLoading ? 'Granting...' : 'Grant Trial'}
              </button>
            </>
          }
        >
          <form onSubmit={handleGrantTrial} className="space-y-4">
            <div>
              <label className="field-label">Trial Plan Tier</label>
              <select
                value={trialForm.planId}
                onChange={(e) => setTrialForm((t) => ({ ...t, planId: e.target.value }))}
                className="field-select w-full"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">Trial Length (Days)</label>
              <input
                type="number"
                min={1}
                max={365}
                value={trialForm.durationDays}
                onChange={(e) => setTrialForm((t) => ({ ...t, durationDays: e.target.value }))}
                className="field-input font-mono tabular-nums"
              />
            </div>
          </form>
        </Modal>

        {/* Confirm Dialog */}
        <ConfirmDialog
          isOpen={Boolean(confirmAction)}
          onClose={() => setConfirmAction(null)}
          onConfirm={executeConfirmedAction}
          title={confirmAction?.title}
          message={confirmAction?.message}
          confirmLabel={confirmAction?.confirmLabel}
          variant={confirmAction?.variant}
          loading={actionLoading}
        />
      </div>
    );
  }

  // ==================== DIRECTORY LIST VIEW ====================
  const columns = [
    {
      key: 'name',
      label: 'Institute',
      sortable: true,
      render: (row) => (
        <EntityCell
          name={row.name || 'Unnamed Institute'}
          subtitle={row.email || row.phone}
          id={row.id}
          onClick={() => setSelectedId(row.id)}
        />
      ),
    },
    {
      key: 'planTier',
      label: 'Plan',
      sortable: true,
      sortValue: (row) => resolvePlanLabel(row),
      render: (row) => (
        <div>
          <p className="text-sm font-medium text-ink">{resolvePlanLabel(row)}</p>
          {row.subscriptionStatus && (
            <p className="text-xs text-ink-muted capitalize">{row.subscriptionStatus}</p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (row) => <StatusBadge status={row.status || 'active'} />,
    },
    {
      key: 'expiresAt',
      label: 'Expires / Trial End',
      sortable: true,
      sortValue: (row) => row.expiresAt || row.endAt || row.subscriptionEndDate || row.trialEndsAt || '',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums text-ink-secondary">
          {formatDate(row.expiresAt || row.endAt || row.subscriptionEndDate || row.trialEndsAt) || '—'}
        </span>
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
            setSelectedId(row.id);
          }}
          className="btn btn-sm btn-secondary"
        >
          Manage
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institutes"
        description="Directory of academic institutes, subscription entitlements, rosters, and access controls."
        actions={
          <>
            <button
              type="button"
              onClick={fetchInstitutes}
              disabled={loading}
              className="btn btn-md btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="btn btn-md btn-primary"
              >
                <Plus className="w-4 h-4" />
                Add Institute
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Total" value={formatNumber(stats.total)} icon={Building2} loading={loading} />
        <MetricCard label="Active" value={formatNumber(stats.active)} tone="ok" loading={loading} />
        <MetricCard label="On Trial" value={formatNumber(stats.trial)} tone="brand" loading={loading} />
        <MetricCard
          label="Suspended"
          value={formatNumber(stats.suspended)}
          tone={stats.suspended > 0 ? 'danger' : 'default'}
          loading={loading}
        />
      </div>

      <DataTable
        columns={columns}
        data={filteredInstitutes}
        loading={loading}
        searchPlaceholder="Search institutes by name, ID, email, phone..."
        searchKeys={['name', 'id', 'email', 'phone', 'planName', 'planId']}
        onRowClick={(row) => setSelectedId(row.id)}
        emptyTitle="No institutes found"
        emptyDescription="No institutes match the active status filter or search term."
        toolbarLeft={
          <div className="segmented-track overflow-x-auto max-w-full">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`segmented-item ${
                  statusFilter === f.id ? 'segmented-item-active' : 'segmented-item-idle'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Create Institute Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add New Institute"
        description="Provision an institute record in RyuBreed Academia."
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="btn btn-md btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={actionLoading}
              onClick={handleCreateInstitute}
              className="btn btn-md btn-primary"
            >
              {actionLoading ? 'Creating...' : 'Create Institute'}
            </button>
          </>
        }
      >
        <form onSubmit={handleCreateInstitute} className="space-y-4">
          <div>
            <label className="field-label">Institute Name *</label>
            <input
              type="text"
              required
              value={createForm.name}
              onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Apex Academy"
              className="field-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">Administrator Email</label>
              <input
                type="email"
                value={createForm.email}
                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="contact@academy.edu"
                className="field-input"
              />
            </div>
            <div>
              <label className="field-label">Phone Number</label>
              <input
                type="text"
                value={createForm.phone}
                onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98765 43210"
                className="field-input"
              />
            </div>
          </div>
          <div>
            <label className="field-label">Owner / Principal Name</label>
            <input
              type="text"
              value={createForm.ownerName}
              onChange={(e) => setCreateForm((f) => ({ ...f, ownerName: e.target.value }))}
              placeholder="Full name"
              className="field-input"
            />
          </div>
          <div>
            <label className="field-label">Address</label>
            <input
              type="text"
              value={createForm.address}
              onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="City, State"
              className="field-input"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
