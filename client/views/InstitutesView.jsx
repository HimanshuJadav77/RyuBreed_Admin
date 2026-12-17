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
  Users,
  Layers,
  CreditCard,
  KeyRound,
  Calendar,
  ArrowRight,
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
  const [subscriptions, setSubscriptions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [trials, setTrials] = useState([]);
  const [instRoster, setInstRoster] = useState({ batches: [], students: [], loading: false });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');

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
  const canManageRestrictions = hasPermission(user, 'institutes.restrictions');
  const canDelete = hasPermission(user, 'institutes.delete');
  const canManageSubs = hasPermission(user, 'subscriptions.manage');
  const canExport = hasPermission(user, 'data_transfer.view');

  const fetchInstitutes = useCallback(async () => {
    setLoading(true);
    try {
      const [instRes, plansRes, featRes, subRes, payRes, trialRes] = await Promise.all([
        fetch('/api/institutes', { credentials: 'same-origin' }),
        fetch('/api/plans', { credentials: 'same-origin' }).catch(() => null),
        fetch('/api/features', { credentials: 'same-origin' }).catch(() => null),
        fetch('/api/subscriptions', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).catch(() => null),
        fetch('/api/payments', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).catch(() => null),
        fetch('/api/trials', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).catch(() => null),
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
      if (subRes?.ok) {
        const sJson = await subRes.json();
        setSubscriptions(Array.isArray(sJson.subscriptions) ? sJson.subscriptions : []);
      }
      if (payRes?.ok) {
        const payJson = await payRes.json();
        setPayments(Array.isArray(payJson.payments) ? payJson.payments : []);
      }
      if (trialRes?.ok) {
        const trJson = await trialRes.json();
        setTrials(Array.isArray(trJson.trials) ? trJson.trials : []);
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
    if (!selectedInstitute) {
      setInstRoster({ batches: [], students: [], loading: false });
      return;
    }
    setProfileForm({
      name: selectedInstitute.name || '',
      email: selectedInstitute.email || '',
      phone: selectedInstitute.phone || '',
      ownerName: selectedInstitute.ownerName || selectedInstitute.adminName || '',
      address: selectedInstitute.address || '',
    });

    let cancelled = false;
    setInstRoster((prev) => ({ ...prev, loading: true }));
    Promise.all([
      fetch(`/api/institutes/${encodeURIComponent(selectedInstitute.id)}/data/batches`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`/api/institutes/${encodeURIComponent(selectedInstitute.id)}/data/students`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([bJson, sJson]) => {
      if (cancelled) return;
      setInstRoster({
        batches: Array.isArray(bJson?.records) ? bJson.records : [],
        students: Array.isArray(sJson?.records) ? sJson.records : [],
        loading: false,
      });
    });

    return () => {
      cancelled = true;
    };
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
    return institutes.filter((inst) => {
      if (statusFilter !== 'all') {
        const st = String(inst.status || '').toLowerCase();
        const subSt = String(inst.subscriptionStatus || inst.planStatus || '').toLowerCase();
        if (statusFilter === 'trial') {
          if (st !== 'trial' && subSt !== 'trial') return false;
        } else if (st !== statusFilter) {
          return false;
        }
      }
      if (planFilter !== 'all') {
        const tier = String(inst.planTier || inst.planId || inst.currentPlanId || '').trim().toLowerCase();
        if (planFilter === 'unassigned') {
          if (tier) return false;
        } else if (tier !== planFilter) {
          return false;
        }
      }
      return true;
    });
  }, [institutes, statusFilter, planFilter]);

  const postAction = async (url, body, successMessage, { skipRefresh = false } = {}) => {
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
      if (!skipRefresh) {
        await fetchInstitutes();
      }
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

  const buildMergedRestrictionsPayload = (updates) => {
    const existing =
      selectedInstitute?.restrictedFeatures ||
      selectedInstitute?.featureRestrictions ||
      selectedInstitute?.restrictions ||
      {};
    const nextMap = {};
    for (const [k, entry] of Object.entries(existing)) {
      const isBlocked =
        entry === false || entry?.allowed === false || entry?.restricted === true;
      if (isBlocked) {
        nextMap[k] = {
          restricted: true,
          reason: (typeof entry === 'object' && entry?.reason) || 'Restricted by administrator',
        };
      }
    }
    for (const [k, val] of Object.entries(updates)) {
      if (val && val.restricted === true) {
        nextMap[k] = {
          restricted: true,
          reason: val.reason || 'Restricted by administrator',
        };
      } else {
        delete nextMap[k];
      }
    }
    return nextMap;
  };

  const applyRestrictionsMap = async (nextMap, successMessage) => {
    if (!selectedInstitute) return null;
    const targetId = selectedInstitute.id;
    const previousRestrictions = selectedInstitute.restrictedFeatures;

    // Optimistic update for instant switch feedback without full-page reload
    setInstitutes((prev) =>
      prev.map((inst) =>
        inst.id === targetId ? { ...inst, restrictedFeatures: nextMap } : inst
      )
    );

    const data = await postAction(
      '/api/institutes/restrictions',
      {
        instituteId: targetId,
        restrictedFeatures: nextMap,
      },
      successMessage,
      { skipRefresh: true }
    );
    if (data && data.restrictedFeatures) {
      setInstitutes((prev) =>
        prev.map((inst) =>
          inst.id === targetId
            ? { ...inst, restrictedFeatures: data.restrictedFeatures }
            : inst
        )
      );
    } else if (!data) {
      // Rollback optimistic update on failure
      setInstitutes((prev) =>
        prev.map((inst) =>
          inst.id === targetId
            ? { ...inst, restrictedFeatures: previousRestrictions }
            : inst
        )
      );
    }
    return data;
  };

  const handleSaveRestriction = async (event) => {
    event.preventDefault();
    if (!selectedInstitute || !restrictionForm.featureKey) {
      onNotify?.('Select a feature key first.', 'warning');
      return;
    }
    const key = restrictionForm.featureKey.trim();
    const nextMap = buildMergedRestrictionsPayload({
      [key]: {
        restricted: !restrictionForm.allowed,
        reason: restrictionForm.reason || 'Admin override',
      },
    });
    const ok = await applyRestrictionsMap(nextMap, 'Feature access rule updated');
    if (ok) {
      setRestrictionForm({ featureKey: '', allowed: false, reason: '' });
    }
  };

  const handleToggleQuickRestriction = async (featureKey, currentAllowed) => {
    if (!selectedInstitute) return;
    const nextMap = buildMergedRestrictionsPayload({
      [featureKey]: {
        restricted: currentAllowed,
        reason: currentAllowed ? 'Restricted by administrator' : 'Re-enabled by administrator',
      },
    });
    await applyRestrictionsMap(
      nextMap,
      `${featureKey} ${currentAllowed ? 'restricted' : 'enabled'}`
    );
  };

  const handleBulkToggleRestrictions = async (items, allowAll) => {
    if (!selectedInstitute || !Array.isArray(items) || items.length === 0) return;
    const updates = {};
    for (const item of items) {
      if (!item?.key) continue;
      updates[item.key] = {
        restricted: !allowAll,
        reason: allowAll ? 'Re-enabled by administrator' : 'Restricted by administrator',
      };
    }
    await applyRestrictionsMap(
      buildMergedRestrictionsPayload(updates),
      allowAll ? 'All selected items allowed' : 'All selected items restricted'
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
    const instId = selectedInstitute.id || selectedInstitute._id;
    const instStatus = String(selectedInstitute.status || selectedInstitute.accountStatus || 'active').toLowerCase();
    const restrictionsMap =
      selectedInstitute.restrictedFeatures ||
      selectedInstitute.featureRestrictions ||
      selectedInstitute.restrictions ||
      {};
    const restrictionEntries = Object.entries(restrictionsMap);

    const instSubscriptions = subscriptions.filter((s) => (s.instituteId || s.userId) === instId);
    const activeSub =
      instSubscriptions.find((s) => ['active', 'trial'].includes(String(s.status || '').toLowerCase())) ||
      instSubscriptions[0] ||
      null;
    const instPayments = payments.filter((p) => p.instituteId === instId);
    const latestPayment = instPayments[0] || null;
    const instTrials = trials.filter((t) => t.instituteId === instId);
    const latestTrial = instTrials[0] || null;

    const matchedPlan = plans.find(
      (p) =>
        String(p.id || '').toLowerCase() ===
        String(selectedInstitute.planTier || selectedInstitute.planId || activeSub?.planId || '').toLowerCase()
    );
    const planLabel = resolvePlanLabel(selectedInstitute);
    const subStatus = String(
      selectedInstitute.licenseStatus ||
        selectedInstitute.subscriptionStatus ||
        activeSub?.status ||
        'unsubscribed'
    ).toLowerCase();
    const boughtAt =
      activeSub?.startAt ||
      activeSub?.activatedAt ||
      selectedInstitute.planActivatedAt ||
      selectedInstitute.subscriptionStartDate ||
      latestPayment?.createdAt ||
      null;
    const expiresAt =
      selectedInstitute.validUntil ||
      selectedInstitute.expiresAt ||
      selectedInstitute.endAt ||
      selectedInstitute.subscriptionEndDate ||
      activeSub?.endAt ||
      activeSub?.validUntil ||
      selectedInstitute.trialEndsAt ||
      latestTrial?.trialEndsAt ||
      latestTrial?.endAt ||
      null;
    const trialStart = latestTrial?.trialStartedAt || latestTrial?.startedAt || selectedInstitute.trialStartedAt || null;
    const trialEnd = latestTrial?.trialEndsAt || latestTrial?.endAt || selectedInstitute.trialEndsAt || null;
    const trialStatus =
      latestTrial?.status ||
      (subStatus === 'trial'
        ? 'trial'
        : instTrials.length > 0 || trialStart || trialEnd
          ? trialEnd && Date.parse(trialEnd) <= Date.now()
            ? 'completed'
            : 'active'
          : null);
    const licenseKey = selectedInstitute.licenseKey || activeSub?.licenseKey || latestTrial?.licenseKey || null;

    const totalStudents =
      instRoster.students.length > 0
        ? instRoster.students.length
        : selectedInstitute.studentCount ?? selectedInstitute.studentsCount ?? 0;
    const totalBatches =
      instRoster.batches.length > 0
        ? instRoster.batches.length
        : selectedInstitute.batchesCount ?? selectedInstitute.batchCount ?? 0;

    const isExpiredByDate = Boolean(expiresAt && Date.parse(expiresAt) <= Date.now());
    const daysRemaining = expiresAt
      ? Math.ceil((Date.parse(expiresAt) - Date.now()) / (1000 * 60 * 60 * 24))
      : null;

    // Inline full-page sub-screens for Activate Plan & Grant Trial
    if (planModalOpen) {
      return (
        <div className="space-y-6 max-w-3xl">
          <PageHeader
            backLabel={`Back to ${selectedInstitute.name || 'Institute'}`}
            onBack={() => setPlanModalOpen(false)}
            title={`Activate Plan — ${selectedInstitute.name || 'Institute'}`}
            description="Assign a subscription plan, billing cycle, and duration for this institute."
          />
          <form onSubmit={handleActivatePlan} className="panel p-6 space-y-5">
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="field-label">Billing Cycle</label>
                <select
                  value={planForm.billingCycle}
                  onChange={(e) =>
                    setPlanForm((p) => ({
                      ...p,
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
                  max={3650}
                  value={planForm.durationDays}
                  onChange={(e) => setPlanForm((p) => ({ ...p, durationDays: e.target.value }))}
                  className="field-input font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="btn btn-md btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={actionLoading} className="btn btn-md btn-primary">
                {actionLoading ? 'Activating...' : 'Activate Plan'}
              </button>
            </div>
          </form>
        </div>
      );
    }

    if (trialModalOpen) {
      return (
        <div className="space-y-6 max-w-3xl">
          <PageHeader
            backLabel={`Back to ${selectedInstitute.name || 'Institute'}`}
            onBack={() => setTrialModalOpen(false)}
            title={`Grant Trial — ${selectedInstitute.name || 'Institute'}`}
            description="Start or extend a trial period for this institute."
          />
          <form onSubmit={handleGrantTrial} className="panel p-6 space-y-5">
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
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
              <button
                type="button"
                onClick={() => setTrialModalOpen(false)}
                className="btn btn-md btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={actionLoading} className="btn btn-md btn-primary">
                {actionLoading ? 'Granting...' : 'Grant Trial'}
              </button>
            </div>
          </form>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="All Institutes"
          onBack={() => {
            setSelectedId(null);
            setDetailTab('overview');
          }}
          title={selectedInstitute.name || 'Unnamed Institute'}
          meta={
            <div className="inline-flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                Account: <StatusBadge status={instStatus} />
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                Plan: <StatusBadge status={subStatus} />
              </span>
            </div>
          }
          description={
            <span className="inline-flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <CopyId id={selectedInstitute.id} prefix="ID:" maxLength={24} />
              {selectedInstitute.email && <span>{selectedInstitute.email}</span>}
              {selectedInstitute.phone && (
                <span className="font-mono tabular-nums">{selectedInstitute.phone}</span>
              )}
              {selectedInstitute.ownerName && <span>Owner: {selectedInstitute.ownerName}</span>}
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

        {/* Streamlined 4-Card Summary Strip (no duplication) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            label="Plan & Subscription"
            value={planLabel}
            icon={Award}
            tone={subStatus === 'active' ? 'ok' : subStatus === 'trial' ? 'brand' : 'default'}
            subtext={
              matchedPlan
                ? `${matchedPlan.currencySymbol || '₹'}${matchedPlan.price ?? 0}/${matchedPlan.durationDays || 30}d • ${subStatus}`
                : `Status: ${subStatus}`
            }
          />
          <MetricCard
            label="Validity & Trial"
            value={selectedInstitute.isLifetime ? 'Lifetime' : expiresAt ? formatDate(expiresAt) : '—'}
            icon={Calendar}
            tone={isExpiredByDate ? 'danger' : daysRemaining !== null && daysRemaining <= 7 ? 'warn' : 'default'}
            subtext={
              boughtAt
                ? `Bought ${formatDate(boughtAt)}${
                    daysRemaining !== null
                      ? daysRemaining > 0
                        ? ` • ${daysRemaining}d left`
                        : ' • Expired'
                      : ''
                  }`
                : trialStatus
                  ? `Trial: ${trialStatus} (${trialStart ? formatDate(trialStart) : '—'} → ${trialEnd ? formatDate(trialEnd) : '—'})`
                  : 'No active billing cycle'
            }
          />
          <MetricCard
            label="Students & Batches"
            value={`${formatNumber(totalStudents)} / ${formatNumber(totalBatches)}`}
            icon={Users}
            tone="brand"
            onClick={() => setDetailTab('roster')}
            subtext="Students / Batches — Click to manage"
          />
          <MetricCard
            label="Latest Payment"
            value={
              latestPayment
                ? `${latestPayment.currencySymbol || '₹'}${latestPayment.amount ?? 0}`
                : 'None'
            }
            icon={CreditCard}
            tone={latestPayment?.status === 'captured' || latestPayment?.status === 'paid' ? 'ok' : 'default'}
            subtext={
              latestPayment
                ? `${latestPayment.status || 'recorded'} • ${formatDate(latestPayment.createdAt)}`
                : `Joined ${formatDate(selectedInstitute.createdAt) || '—'}`
            }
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
          <div className="space-y-5">
            {/* Full Plan, Subscription, Trial, Payment & License Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="panel p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Plan & Quotas
                  </span>
                  <Award className="w-4 h-4 text-brand" />
                </div>
                <div className="text-base font-display font-semibold text-ink">{planLabel}</div>
                <div className="text-xs font-mono text-ink-secondary">
                  {selectedInstitute.planTier || selectedInstitute.planId || 'No plan ID'}
                  {matchedPlan ? ` • ${matchedPlan.currencySymbol || '₹'}${matchedPlan.price ?? 0}/${matchedPlan.durationDays || 30}d` : ''}
                </div>
                {matchedPlan?.quotas && (
                  <div className="pt-2 border-t border-line text-[11px] text-ink-secondary space-y-0.5">
                    <div>Max Students: <span className="font-mono text-ink">{matchedPlan.quotas.maxStudents < 0 || matchedPlan.quotas.maxStudents >= 999999 ? 'Unlimited' : matchedPlan.quotas.maxStudents}</span></div>
                    <div>Max Batches: <span className="font-mono text-ink">{matchedPlan.quotas.maxBatches < 0 || matchedPlan.quotas.maxBatches >= 999999 ? 'Unlimited' : matchedPlan.quotas.maxBatches}</span></div>
                    <div>Max Staff: <span className="font-mono text-ink">{matchedPlan.quotas.maxStaff < 0 || matchedPlan.quotas.maxStaff >= 999999 ? 'Unlimited' : matchedPlan.quotas.maxStaff}</span></div>
                  </div>
                )}
              </div>

              <div className="panel p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Subscription & Dates
                  </span>
                  <StatusBadge status={subStatus} />
                </div>
                <div className="text-xs font-mono text-ink-secondary break-all">
                  {activeSub ? (
                    <CopyId id={activeSub.id || activeSub._id} prefix="Sub:" maxLength={22} />
                  ) : (
                    'No subscription record'
                  )}
                </div>
                <div className="pt-2 border-t border-line text-[11px] text-ink-secondary space-y-1">
                  <div className="flex justify-between">
                    <span>Bought / Started:</span>
                    <span className="font-mono text-ink">{boughtAt ? formatDate(boughtAt) : '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Expires On:</span>
                    <span className={`font-mono ${isExpiredByDate ? 'text-danger font-semibold' : 'text-ink'}`}>
                      {selectedInstitute.isLifetime ? 'Lifetime' : expiresAt ? formatDate(expiresAt) : '—'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="panel p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Trial Details
                  </span>
                  <Clock className="w-4 h-4 text-info" />
                </div>
                <div>
                  {trialStatus ? (
                    <StatusBadge status={trialStatus} />
                  ) : (
                    <span className="text-sm font-medium text-ink-secondary">No trial on record</span>
                  )}
                </div>
                <div className="pt-2 border-t border-line text-[11px] text-ink-secondary space-y-1">
                  <div className="flex justify-between">
                    <span>Trial Started:</span>
                    <span className="font-mono text-ink">{trialStart ? formatDate(trialStart) : '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Trial Ends:</span>
                    <span className="font-mono text-ink">{trialEnd ? formatDate(trialEnd) : '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total Trials:</span>
                    <span className="font-mono text-ink">{instTrials.length}</span>
                  </div>
                </div>
              </div>

              <div className="panel p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Payment & License
                  </span>
                  <CreditCard className="w-4 h-4 text-ok" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-display font-semibold text-ink">
                    {latestPayment
                      ? `${latestPayment.currencySymbol || '₹'}${latestPayment.amount ?? 0} ${latestPayment.currency || 'INR'}`
                      : 'No payments'}
                  </span>
                  {latestPayment?.status && <StatusBadge status={latestPayment.status} />}
                </div>
                <div className="pt-2 border-t border-line text-[11px] text-ink-secondary space-y-1">
                  <div className="flex justify-between">
                    <span>Last Paid:</span>
                    <span className="font-mono text-ink">
                      {latestPayment?.createdAt ? formatDate(latestPayment.createdAt) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>License:</span>
                    {licenseKey ? (
                      <CopyId id={licenseKey} maxLength={18} />
                    ) : (
                      <span className="font-mono text-ink-muted">None</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Batches & Students Summary Card */}
            <div className="panel overflow-hidden">
              <div className="panel-header">
                <div>
                  <h2 className="text-sm font-display font-semibold text-ink">
                    Batches & Students Overview ({totalBatches} Batches • {totalStudents} Students)
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Live enrollment breakdown across batches for {selectedInstitute.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailTab('roster')}
                  className="btn btn-sm btn-primary"
                >
                  View Full Roster
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {instRoster.loading ? (
                <div className="p-6 text-center text-xs text-ink-muted">Loading batches and students...</div>
              ) : instRoster.batches.length === 0 && instRoster.students.length === 0 ? (
                <div className="p-6 text-center text-xs text-ink-muted">
                  No batches or students recorded yet.
                </div>
              ) : (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {instRoster.batches.map((b) => {
                    const bNameLower = String(b.name || '').trim().toLowerCase();
                    const matchedCount = instRoster.students.filter(
                      (s) =>
                        s.batchId === b.id ||
                        String(s.batch || '').trim().toLowerCase() === bNameLower
                    ).length;
                    return (
                      <button
                        key={b.id || b.name}
                        type="button"
                        onClick={() => setDetailTab('roster')}
                        className="text-left p-3.5 rounded-lg border border-line bg-subtle/40 hover:bg-subtle transition-colors space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-ink truncate">{b.name}</span>
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-brand/10 text-brand border border-brand/20 shrink-0">
                            {matchedCount} student{matchedCount === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="text-xs text-ink-secondary truncate">
                          {[b.subject, b.startTime && b.endTime ? `${b.startTime}-${b.endTime}` : b.time]
                            .filter(Boolean)
                            .join(' • ') || 'No schedule set'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Subscription & Payment History */}
            {(instSubscriptions.length > 0 || instPayments.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="panel overflow-hidden">
                  <div className="panel-header">
                    <h2 className="text-sm font-display font-semibold text-ink">
                      Subscription History ({instSubscriptions.length})
                    </h2>
                  </div>
                  <div className="divide-y divide-line">
                    {instSubscriptions.length === 0 ? (
                      <div className="p-4 text-xs text-ink-muted">No subscription records.</div>
                    ) : (
                      instSubscriptions.slice(0, 6).map((s) => (
                        <div key={s.id || s._id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-medium text-ink truncate">
                              {planNameById.get(String(s.planId || s.planTier || '').toLowerCase()) ||
                                s.planId ||
                                s.planTier ||
                                'Plan'}
                            </div>
                            <div className="text-[11px] font-mono text-ink-secondary">
                              {formatDate(s.startAt || s.activatedAt)} → {formatDate(s.endAt || s.validUntil)}
                            </div>
                          </div>
                          <StatusBadge status={s.status || 'unknown'} />
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="panel overflow-hidden">
                  <div className="panel-header">
                    <h2 className="text-sm font-display font-semibold text-ink">
                      Payment History ({instPayments.length})
                    </h2>
                  </div>
                  <div className="divide-y divide-line">
                    {instPayments.length === 0 ? (
                      <div className="p-4 text-xs text-ink-muted">No payment records.</div>
                    ) : (
                      instPayments.slice(0, 6).map((p) => (
                        <div key={p.id || p.orderId} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-medium text-ink">
                              {p.currencySymbol || '₹'}{p.amount ?? 0} {p.currency || 'INR'}
                            </div>
                            <div className="text-[11px] font-mono text-ink-secondary truncate">
                              {p.paymentId || p.orderId || p.id} • {formatDate(p.createdAt)}
                            </div>
                          </div>
                          <StatusBadge status={p.status || 'unknown'} />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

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
        {detailTab === 'access' && (() => {
          const allItems = features.length > 0
            ? features.map((f) => {
                const key = f.feature_id || f.key || f.id || '';
                const entry = restrictionsMap[key];
                const isBlocked =
                  entry === false || entry?.allowed === false || entry?.restricted === true;
                return {
                  key,
                  routeKey: f.route_key || '',
                  featureType: f.feature_type || (f.route_key ? 'screen' : 'feature'),
                  name: f.feature_name || f.name || key,
                  allowed: !isBlocked,
                  reason: entry?.reason || '',
                };
              })
            : restrictionEntries.map(([key, entry]) => ({
                key,
                routeKey: '',
                featureType: 'feature',
                name: key,
                allowed: !(entry === false || entry?.allowed === false || entry?.restricted === true),
                reason: entry?.reason || '',
              }));

          const appPages = allItems.filter((item) => item.featureType === 'screen' || Boolean(item.routeKey));
          const featureFlags = allItems.filter((item) => item.featureType !== 'screen' && !item.routeKey);

          const renderToggleRow = (item) => (
            <div
              key={item.key}
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-hover/50"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink truncate">{item.name}</p>
                <p className="text-xs font-mono text-ink-muted truncate">
                  {item.key}
                  {item.routeKey ? ` · ${item.routeKey}` : ''}
                  {item.reason ? ` · ${item.reason}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <StatusBadge
                  status={item.allowed ? 'enabled' : 'restricted'}
                  label={item.allowed ? 'Allowed' : 'Restricted'}
                />
                {canManageRestrictions && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.allowed}
                    aria-label={`${item.allowed ? 'Restrict' : 'Allow'} ${item.name}`}
                    disabled={actionLoading}
                    onClick={() => handleToggleQuickRestriction(item.key, item.allowed)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                      item.allowed ? 'bg-ok' : 'bg-danger/70'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        item.allowed ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                )}
              </div>
            </div>
          );

          return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-5">
              <div className="panel overflow-hidden">
                <div className="panel-header flex-wrap gap-2">
                  <div>
                    <h2 className="text-sm font-display font-semibold text-ink">
                      Flutter App Pages
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Allow or restrict individual application screens for this institute
                    </p>
                  </div>
                  {canManageRestrictions && appPages.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleBulkToggleRestrictions(appPages, true)}
                        className="btn btn-xs btn-secondary"
                      >
                        Allow All
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleBulkToggleRestrictions(appPages, false)}
                        className="btn btn-xs btn-danger"
                      >
                        Restrict All
                      </button>
                    </div>
                  )}
                </div>
                <div className="divide-y divide-line">
                  {appPages.length === 0 ? (
                    <div className="p-6 text-center text-xs text-ink-muted">
                      No Flutter app pages configured.
                    </div>
                  ) : (
                    appPages.map(renderToggleRow)
                  )}
                </div>
              </div>

              <div className="panel overflow-hidden">
                <div className="panel-header flex-wrap gap-2">
                  <div>
                    <h2 className="text-sm font-display font-semibold text-ink">
                      Feature Overrides
                    </h2>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      Per-institute allow or deny overrides applied on top of plan entitlements
                    </p>
                  </div>
                  {canManageRestrictions && featureFlags.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleBulkToggleRestrictions(featureFlags, true)}
                        className="btn btn-xs btn-secondary"
                      >
                        Allow All
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleBulkToggleRestrictions(featureFlags, false)}
                        className="btn btn-xs btn-danger"
                      >
                        Restrict All
                      </button>
                    </div>
                  )}
                </div>
                <div className="divide-y divide-line">
                  {featureFlags.length === 0 ? (
                    <div className="p-6 text-center text-xs text-ink-muted">
                      No feature overrides configured for this institute.
                    </div>
                  ) : (
                    featureFlags.map(renderToggleRow)
                  )}
                </div>
              </div>
            </div>

            {canManageRestrictions ? (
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
            ) : (
              <div className="lg:col-span-5 panel p-5 h-fit text-xs text-ink-secondary">
                Super Admin permission (<code className="font-mono">manageInstituteRestrictions</code>) is required to modify per-institute feature restrictions.
              </div>
            )}
          </div>
          );
        })()}

        {/* Export Slide-Over */}
        <InstituteExportSidebar
          isOpen={exportOpen}
          onClose={() => setExportOpen(false)}
          institute={selectedInstitute}
          csrfToken={csrfToken}
          onNotify={onNotify}
        />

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
          subtitle={row.email}
          id={row.id}
          onClick={() => setSelectedId(row.id)}
        />
      ),
    },
    {
      key: 'phone',
      label: 'Contact',
      sortable: true,
      render: (row) => (
        <div>
          <p className="font-mono text-xs tabular-nums text-ink">{row.phone || '—'}</p>
          {row.ownerName && (
            <p className="text-[11px] text-ink-secondary truncate max-w-[160px]">{row.ownerName}</p>
          )}
        </div>
      ),
    },
    {
      key: 'planTier',
      label: 'Plan & Billing',
      sortable: true,
      sortValue: (row) => resolvePlanLabel(row),
      render: (row) => {
        const subSt = String(row.licenseStatus || row.subscriptionStatus || 'unsubscribed').toLowerCase();
        return (
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink">{resolvePlanLabel(row)}</p>
            <StatusBadge status={subSt} />
          </div>
        );
      },
    },
    {
      key: 'studentsCount',
      label: 'Students & Batches',
      sortable: true,
      sortValue: (row) => Number(row.studentsCount ?? row.studentCount ?? 0),
      render: (row) => (
        <div className="text-xs">
          <span className="font-semibold text-ink tabular-nums">
            {formatNumber(row.studentsCount ?? row.studentCount ?? 0)}
          </span>{' '}
          <span className="text-ink-secondary">students</span>
          <div className="text-[11px] text-ink-muted tabular-nums">
            {formatNumber(row.batchesCount ?? row.batchCount ?? 0)} batches
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Account',
      sortable: true,
      render: (row) => <StatusBadge status={row.status || row.accountStatus || 'active'} />,
    },
    {
      key: 'expiresAt',
      label: 'Joined / Expires',
      sortable: true,
      sortValue: (row) => row.validUntil || row.expiresAt || row.endAt || row.subscriptionEndDate || row.trialEndsAt || '',
      render: (row) => {
        const exp = row.validUntil || row.expiresAt || row.endAt || row.subscriptionEndDate || row.trialEndsAt;
        const expired = Boolean(exp && Date.parse(exp) <= Date.now());
        return (
          <div className="font-mono text-xs tabular-nums">
            <div className={expired ? 'text-danger font-medium' : 'text-ink'}>
              {row.isLifetime ? 'Lifetime' : exp ? `Exp: ${formatDate(exp)}` : 'Exp: —'}
            </div>
            <div className="text-[11px] text-ink-muted">
              {row.createdAt ? `Joined: ${formatDate(row.createdAt)}` : '—'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setSelectedId(row.id)}
            className="btn btn-sm btn-secondary"
          >
            Manage
          </button>
          {canManageSubs && (
            <button
              type="button"
              onClick={() => {
                setSelectedId(row.id);
                setPlanModalOpen(true);
              }}
              className="btn btn-sm btn-primary"
            >
              Plan
            </button>
          )}
        </div>
      ),
    },
  ];

  if (createOpen) {
    return (
      <div className="space-y-6 max-w-3xl">
        <PageHeader
          backLabel="All Institutes"
          onBack={() => setCreateOpen(false)}
          title="Add New Institute"
          description="Provision an institute record in RyuBreed Academia."
        />
        <form onSubmit={handleCreateInstitute} className="panel p-6 space-y-5">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
          </div>
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="btn btn-md btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={actionLoading} className="btn btn-md btn-primary">
              {actionLoading ? 'Creating...' : 'Create Institute'}
            </button>
          </div>
        </form>
      </div>
    );
  }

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
          <div className="flex flex-wrap items-center gap-2.5 max-w-full">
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
            <select
              aria-label="Filter by plan"
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="field-input !w-auto min-w-[150px] text-xs py-1.5"
            >
              <option value="all">All Plans</option>
              {plans.map((p) => {
                const pid = String(p.id || p.planId || '').trim().toLowerCase();
                if (!pid) return null;
                return (
                  <option key={pid} value={pid}>
                    {p.name || p.id}
                  </option>
                );
              })}
              <option value="unassigned">Unassigned</option>
            </select>
          </div>
        }
      />
    </div>
  );
}
