import React, { useMemo, useState } from 'react';
import DataTable, { StatusBadge } from '../components/DataTable.jsx';
import EntityCell, { CopyId } from '../components/EntityCell.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { PERMISSIONS, hasPermission, isSuperAdmin } from '../utils/rbac.js';
import { formatDate } from '../utils/format.js';
import { ArrowLeft, Check, AlertTriangle } from 'lucide-react';

export default function SubscriptionsView({
  subscriptions = [],
  payments = [],
  trials = [],
  plans = [],
  institutes = [],
  user = null,
  onAction,
  loading,
  error,
  successMsg,
}) {
  const canExtend = hasPermission(user, PERMISSIONS.EXTEND_SUBSCRIPTION);
  const canSuper = isSuperAdmin(user);

  const [subTab, setSubTab] = useState('subscriptions'); // 'subscriptions' | 'payments' | 'trials'
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');

  const [selectedSub, setSelectedSub] = useState(null);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [opMode, setOpMode] = useState(null); // 'extend' | 'cancel' | 'restore' | 'revoke' | 'revalidate'
  const [opDays, setOpDays] = useState(30);
  const [opReason, setOpReason] = useState('');
  const [reconcileNote, setReconcileNote] = useState('');
  const [modalError, setModalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredSubs = useMemo(() => {
    return subscriptions.filter((sub) => {
      if (statusFilter === 'all') return true;
      return (sub.status || '').toLowerCase() === statusFilter;
    });
  }, [subscriptions, statusFilter]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (paymentFilter === 'all') return true;
      return (p.status || '').toLowerCase() === paymentFilter;
    });
  }, [payments, paymentFilter]);

  const openSubDetails = (sub) => {
    setSelectedSub(sub);
    setOpMode(null);
    setOpDays(30);
    setOpReason('');
    setModalError(null);
  };

  const openPaymentDetails = (payment) => {
    setSelectedPayment(payment);
    setReconcileNote('');
    setModalError(null);
  };

  const closeAll = () => {
    setSelectedSub(null);
    setSelectedPayment(null);
    setOpMode(null);
    setModalError(null);
    setSubmitting(false);
  };

  const getStatusBadge = (status) => (
    <StatusBadge status={status}>{status || 'unknown'}</StatusBadge>
  );

  const handleSubOperation = async (e) => {
    e.preventDefault();
    if (!selectedSub || !opMode) return;
    setModalError(null);
    const subId = selectedSub.id || selectedSub._id;
    const instId = selectedSub.instituteId || selectedSub.userId;

    if (!opReason.trim()) {
      setModalError('A reason is required for this subscription operation.');
      return;
    }

    setSubmitting(true);
    try {
      if (opMode === 'extend') {
        await onAction('/api/subscriptions/extend', {
          subscriptionId: subId,
          days: Number(opDays),
          reason: opReason.trim(),
        });
      } else if (opMode === 'cancel') {
        await onAction('/api/subscriptions/cancel', {
          subscriptionId: subId,
          reason: opReason.trim(),
        });
      } else if (opMode === 'restore') {
        await onAction('/api/subscriptions/restore', {
          subscriptionId: subId,
          reason: opReason.trim(),
        });
      } else if (opMode === 'revoke') {
        await onAction('/api/subscriptions/revoke', {
          instituteId: instId,
          reason: opReason.trim(),
        });
      } else if (opMode === 'revalidate') {
        await onAction('/api/licenses/revalidate', {
          instituteId: instId,
          reason: opReason.trim(),
        });
      }
      closeAll();
    } catch (err) {
      setModalError(err.message || 'Operation failed.');
      setSubmitting(false);
    }
  };

  const handleReconcileSubmit = async (e) => {
    e.preventDefault();
    if (!selectedPayment || !canSuper) return;
    setModalError(null);
    if (!reconcileNote.trim()) {
      setModalError('A reconciliation note is required.');
      return;
    }
    setSubmitting(true);
    try {
      await onAction('/api/payments/reconcile', {
        targetId: selectedPayment.orderId || selectedPayment.paymentId || selectedPayment.id,
        note: reconcileNote.trim(),
      });
      closeAll();
    } catch (err) {
      setModalError(err.message || 'Failed to log reconciliation.');
      setSubmitting(false);
    }
  };

  const instById = useMemo(() => {
    const map = new Map();
    for (const inst of institutes) {
      const id = inst.instituteId || inst.id || inst._id;
      if (id) map.set(id, inst);
    }
    return map;
  }, [institutes]);

  const planNameById = useMemo(() => {
    const map = new Map();
    for (const plan of plans) {
      if (plan.id) map.set(String(plan.id).toLowerCase(), plan.name || plan.id);
    }
    return map;
  }, [plans]);

  const planLabel = (tier) => {
    if (!tier) return null;
    const name = planNameById.get(String(tier).toLowerCase());
    return { title: name || tier, id: name ? tier : null, mono: !name };
  };

  const instituteCell = (instituteId, row = null) => {
    const inst = instById.get(instituteId) || (row?.userId ? instById.get(row.userId) : null);
    const resolvedName =
      inst?.name ||
      inst?.instituteName ||
      row?.instituteName ||
      row?.institute?.name ||
      row?.name ||
      null;
    const display = resolvedName || instituteId || '—';
    return (
      <span
        className={`font-medium truncate block max-w-[240px] ${
          resolvedName ? 'text-zinc-100' : 'text-zinc-400 font-mono text-xs'
        }`}
        title={resolvedName ? `${resolvedName} (${instituteId || ''})` : `ID: ${instituteId || '—'}`}
      >
        {display}
      </span>
    );
  };

  const subColumns = [
    {
      key: 'id',
      label: 'Institute',
      sortable: true,
      sortValue: (s) => instById.get(s.instituteId)?.name || s.instituteId || s.id || '',
      render: (sub) => instituteCell(sub.instituteId, sub),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (sub) => {
        const instTrials = trials.filter((t) => t.instituteId === sub.instituteId);
        const lastPay = payments.find((p) => p.instituteId === sub.instituteId);
        return (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              {getStatusBadge(sub.status)}
              {(sub.isTrial || instTrials.length > 0) && (
                <span className="text-[10px] font-mono text-sky-400">
                  {sub.isTrial ? 'Trial' : `${instTrials.length} trial`}
                </span>
              )}
            </div>
            {lastPay && (
              <div className="font-mono text-[10px] text-zinc-400">
                Pay: {lastPay.status || 'paid'} ({lastPay.currencySymbol || '₹'}{lastPay.amount ?? '—'})
              </div>
            )}
            {(sub.revokedReason || sub.cancellationReason) && (
              <div className="text-[10px] text-red-400 truncate max-w-[160px]" title={sub.revokedReason || sub.cancellationReason}>
                Reason: {sub.revokedReason || sub.cancellationReason}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'planId',
      label: 'Plan & amount',
      sortable: true,
      render: (sub) => {
        const matchedPlan = plans.find((p) => p.id === (sub.planId || sub.planTier));
        const tier = sub.planId || sub.planTier || '';
        const label = planLabel(tier);
        const name = sub.planSnapshot?.name || sub.planName || matchedPlan?.name || label?.title;
        return (
          <div>
            <div className="text-zinc-200 font-medium">{name || '—'}</div>
            {tier && <div className="font-mono text-[10px] text-zinc-500">{tier}</div>}
            {sub.amount != null && (
              <div className="font-mono text-[10px] text-zinc-400">
                {sub.currencySymbol || matchedPlan?.currencySymbol || '₹'}{sub.amount} {sub.currency || 'INR'}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'licenseKey',
      label: 'License key',
      render: (sub) =>
        sub.licenseKey ? (
          <CopyId value={sub.licenseKey} className="text-[11px] text-zinc-400" />
        ) : (
          <span className="text-zinc-600">—</span>
        ),
    },
    {
      key: 'endAt',
      label: 'Period',
      sortable: true,
      render: (sub) => (
        <div className="font-mono text-[11px] text-zinc-400">
          <div>Start: {formatDate(sub.startAt || sub.activatedAt)}</div>
          <div>End: {formatDate(sub.endAt || sub.validUntil)}</div>
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (sub) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openSubDetails(sub);
          }}
          className="px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px]"
        >
          Details
        </button>
      ),
    },
  ];

  const paymentColumns = [
    {
      key: 'instituteId',
      label: 'Institute',
      sortable: true,
      sortValue: (p) => instById.get(p.instituteId)?.name || p.instituteId || '',
      render: (p) => instituteCell(p.instituteId, p),
    },
    {
      key: 'orderId',
      label: 'Order',
      sortable: true,
      render: (p) => (
        <EntityCell
          title={p.orderId || 'Pending order'}
          subtitle={p.paymentId || undefined}
          titleMono
        />
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (p) => getStatusBadge(p.status),
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortable: true,
      render: (p) => (
        <span className="font-mono text-zinc-200">
          {p.currency === 'INR' ? '₹' : `${p.currency} `}{p.amount ?? 0}
        </span>
      ),
    },
    {
      key: 'refundStatus',
      label: 'Refund',
      render: (p) => <span className="font-mono text-[11px] text-zinc-400">{p.refundStatus || 'none'}</span>,
    },
    {
      key: 'createdAt',
      label: 'Date',
      sortable: true,
      render: (p) => <span className="font-mono text-[11px] text-zinc-400">{formatDate(p.createdAt)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (p) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openPaymentDetails(p);
          }}
          className="px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px]"
        >
          Details
        </button>
      ),
    },
  ];

  const trialColumns = [
    {
      key: 'instituteId',
      label: 'Institute',
      sortable: true,
      sortValue: (t) => instById.get(t.instituteId)?.name || t.instituteId || '',
      render: (t) => instituteCell(t.instituteId, t),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (t) => getStatusBadge(t.status || 'trial'),
    },
    {
      key: 'planId',
      label: 'Plan',
      sortable: true,
      render: (t) => {
        const tier = t.planId || t.planTier || '';
        if (!tier) return <span className="text-zinc-600">—</span>;
        const label = planLabel(tier);
        return <EntityCell title={label.title} id={label.id} titleMono={label.mono} />;
      },
    },
    {
      key: 'licenseKey',
      label: 'License key',
      render: (t) =>
        t.licenseKey ? (
          <CopyId value={t.licenseKey} className="text-[11px] text-zinc-400" />
        ) : (
          <span className="text-zinc-600">—</span>
        ),
    },
    {
      key: 'trialStartedAt',
      label: 'Started',
      sortable: true,
      render: (t) => <span className="font-mono text-zinc-400">{formatDate(t.trialStartedAt || t.startedAt)}</span>,
    },
    {
      key: 'trialEndsAt',
      label: 'Ends',
      sortable: true,
      render: (t) => <span className="font-mono text-zinc-400">{formatDate(t.trialEndsAt || t.endAt)}</span>,
    },
  ];

  const isInlineSub = Boolean(selectedSub);
  const isInlinePayment = !isInlineSub && Boolean(selectedPayment);
  const isInlineAny = isInlineSub || isInlinePayment;

  return (
    <div className="space-y-5 max-w-7xl">
      {!isInlineAny && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div>
              <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Subscriptions</h1>
              <p className="text-xs text-zinc-400 mt-1">
                Plans, payments, licenses, and trials.
              </p>
            </div>
          </div>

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

          {/* Sub-tabs */}
          <div className="flex items-center gap-2 border-b border-zinc-800/60 pb-2">
            {[
              { id: 'subscriptions', label: `Subscriptions (${subscriptions.length})` },
              { id: 'payments', label: `Payments (${payments.length})` },
              { id: 'trials', label: `Trials (${trials.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  subTab === t.id
                    ? 'bg-zinc-800 text-zinc-100 border border-zinc-700/60'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {subTab === 'subscriptions' && (
            <DataTable
              rows={filteredSubs}
              columns={subColumns}
              rowKey={(s) => s.id || s._id}
              searchPlaceholder="Search by institute, plan, or license key..."
              searchFields={[
                'id',
                '_id',
                'instituteId',
                'planId',
                'licenseKey',
                (s) => instById.get(s.instituteId)?.name,
                (s) => instById.get(s.instituteId)?.email,
                (s) => planNameById.get(String(s.planId || s.planTier || '').toLowerCase()),
              ]}
              filters={[
                {
                  id: 'subStatus',
                  label: 'Subscription status',
                  value: statusFilter,
                  onChange: setStatusFilter,
                  options: [
                    { value: 'all', label: 'All statuses' },
                    { value: 'active', label: 'Active' },
                    { value: 'trial', label: 'Trial' },
                    { value: 'expired', label: 'Expired' },
                    { value: 'cancelled', label: 'Cancelled' },
                    { value: 'revoked', label: 'Revoked' },
                    { value: 'pending', label: 'Pending' },
                  ],
                },
              ]}
              loading={loading}
              emptyMessage="No subscriptions matching filter."
              onRowClick={openSubDetails}
            />
          )}

          {subTab === 'payments' && (
            <DataTable
              rows={filteredPayments}
              columns={paymentColumns}
              rowKey={(p) => p.id || p.orderId}
              searchPlaceholder="Search by institute, order, or payment ID..."
              searchFields={[
                'orderId',
                'paymentId',
                'instituteId',
                'planId',
                (p) => instById.get(p.instituteId)?.name,
                (p) => instById.get(p.instituteId)?.email,
              ]}
              filters={[
                {
                  id: 'payStatus',
                  label: 'Payment status',
                  value: paymentFilter,
                  onChange: setPaymentFilter,
                  options: [
                    { value: 'all', label: 'All payments' },
                    { value: 'verified', label: 'Verified' },
                    { value: 'paid', label: 'Paid' },
                    { value: 'pending', label: 'Pending' },
                    { value: 'failed', label: 'Failed' },
                  ],
                },
              ]}
              loading={loading}
              emptyMessage="No payment records found."
              onRowClick={openPaymentDetails}
            />
          )}

          {subTab === 'trials' && (
            <DataTable
              rows={trials}
              columns={trialColumns}
              rowKey={(t) => t.id || t._id || t.instituteId}
              searchPlaceholder="Search by institute or license key..."
              searchFields={[
                'instituteId',
                'id',
                '_id',
                'licenseKey',
                (t) => instById.get(t.instituteId)?.name,
                (t) => instById.get(t.instituteId)?.email,
                (t) => planNameById.get(String(t.planId || t.planTier || '').toLowerCase()),
              ]}
              loading={loading}
              emptyMessage="No trial records found."
            />
          )}
        </>
      )}

      {/* Inline Full-Page Subscription Details */}
      {isInlineSub && (() => {
          const instId = selectedSub.instituteId || selectedSub.userId || '';
          const inst = instById.get(instId);
          const instName = inst?.name || inst?.instituteName || selectedSub.instituteName || null;
          const instEmail = inst?.email || selectedSub.instituteEmail || selectedSub.email || null;
          const instPhone = inst?.phone || selectedSub.institutePhone || selectedSub.phone || null;
          const instStatus = inst?.accountStatus || selectedSub.instituteAccountStatus || null;
          const linkedPayments = payments.filter((p) => p.instituteId === instId);
          const snap = selectedSub.planSnapshot;
          const isExpiredByDate = selectedSub.endAt && new Date(selectedSub.endAt).getTime() <= Date.now();

          return (
            <div className="space-y-5 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={closeAll}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 shrink-0"
                  >
                    <ArrowLeft size={14} />
                    Back
                  </button>
                  <div className="min-w-0">
                    <h1 className="text-xl font-semibold text-zinc-100 tracking-tight truncate">
                      {instName || instId || 'Subscription'} — Subscription Details
                    </h1>
                    <p className="text-xs text-zinc-400 mt-0.5 break-all font-mono">
                      Subscription: {selectedSub.id || selectedSub._id} · Institute ID: {instId || '—'}
                    </p>
                  </div>
                </div>
                <div className="shrink-0">
                  {getStatusBadge(selectedSub.status)}
                </div>
              </div>

              {modalError && (
                <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{modalError}</div>
              )}

              {/* Institute & Subscription Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="min-w-0 p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Institute</div>
                  <div className="text-sm font-medium text-zinc-100 truncate">
                    {instName || 'Unregistered / Deleted Institute'}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {instEmail || 'No email on record'}
                  </div>
                  <div className="text-[11px] text-zinc-500 font-mono truncate">
                    {instPhone ? `${instPhone} • ` : ''}{instStatus ? `Status: ${instStatus}` : `ID: ${instId || '—'}`}
                  </div>
                </div>

                <div className="min-w-0 p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Plan & Billing</div>
                  <div className="text-sm font-medium text-zinc-100">
                    {snap?.name || planNameById.get(String(selectedSub.planId || selectedSub.planTier || '').toLowerCase()) || selectedSub.planId || selectedSub.planTier || '—'}
                  </div>
                  <div className="font-mono text-[11px] text-zinc-400">
                    {selectedSub.planId || selectedSub.planTier || '—'} • v{snap?.version || selectedSub.planVersion || 1}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {selectedSub.currencySymbol || '₹'}{selectedSub.amount ?? snap?.price ?? 0} {selectedSub.currency || 'INR'}
                  </div>
                </div>

                <div className="min-w-0 p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Validity Period</div>
                  <div className="text-zinc-200 font-medium">Start: {formatDate(selectedSub.startAt)}</div>
                  <div className="text-zinc-200 font-medium">End: {formatDate(selectedSub.endAt)}</div>
                  <div className="text-[11px] text-zinc-500">
                    {isExpiredByDate ? 'Expired by date' : 'Within active period'}
                  </div>
                </div>

                <div className="min-w-0 p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">License</div>
                  <div className="font-mono text-[11px] text-zinc-200 break-all">{selectedSub.licenseKey || '—'}</div>
                  <div className="text-[11px] text-zinc-500">Signature: Ed25519 (server-signed)</div>
                </div>
              </div>

              {/* Revocation / Cancellation, History, Payments & Restrictions */}
              {(selectedSub.revokedReason || selectedSub.cancellationReason) && (
                <div className="p-3 rounded-lg border border-red-800/50 bg-red-950/30 text-red-200">
                  <div className="font-semibold text-[11px]">Reason</div>
                  <div className="mt-0.5">{selectedSub.revokedReason || selectedSub.cancellationReason}</div>
                  {(selectedSub.revokedAt || selectedSub.cancelledAt) && (
                    <div className="text-[10px] text-red-300/80 font-mono mt-1">
                      At: {formatDate(selectedSub.revokedAt || selectedSub.cancelledAt)}
                    </div>
                  )}
                </div>
              )}

              {(() => {
                const inst = instById.get(selectedSub.instituteId);
                const instPayments = payments.filter((p) => p.instituteId === selectedSub.instituteId);
                const instTrials = trials.filter((t) => t.instituteId === selectedSub.instituteId);
                const instSubs = subscriptions.filter((s) => s.instituteId === selectedSub.instituteId);
                const restrictions = inst?.restrictedFeatures ? Object.entries(inst.restrictedFeatures) : [];
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/50 space-y-1">
                      <div className="font-semibold text-zinc-200">History ({instSubs.length} subscriptions, {instTrials.length} trials)</div>
                      {instSubs.slice(0, 4).map((s) => (
                        <div key={s.id || s._id} className="font-mono text-zinc-400">
                          {planNameById.get(String(s.planId || s.planTier || '').toLowerCase()) ||
                            s.planId ||
                            s.planTier}{' '}
                          • {s.status} • {formatDate(s.endAt || s.validUntil)}
                        </div>
                      ))}
                    </div>
                    <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/50 space-y-1">
                      <div className="font-semibold text-zinc-200">Payments ({instPayments.length}) · Restrictions ({restrictions.length})</div>
                      {instPayments.slice(0, 3).map((p) => (
                        <div key={p.id || p.orderId} className="font-mono text-zinc-400">
                          {p.paymentId || p.orderId}: {p.currencySymbol || '₹'}{p.amount ?? '—'} ({p.status})
                        </div>
                      ))}
                      {restrictions.length > 0 && (
                        <div className="text-amber-300 font-mono pt-1">
                          Restricted: {restrictions.filter(([, v]) => v?.restricted).map(([k]) => k).join(', ') || 'None'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Super Admin / Authorized Operations */}
              {(canExtend || canSuper) && (
                <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-3">
                  <div className="font-semibold text-zinc-200">Operations</div>
                  <div className="flex flex-wrap gap-2">
                    {canExtend && (
                      <button
                        type="button"
                        onClick={() => { setOpMode('extend'); setOpReason(''); setModalError(null); }}
                        className="px-2.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                      >
                        Extend expiry
                      </button>
                    )}
                    {canSuper && (
                      <>
                        <button
                          type="button"
                          onClick={() => { setOpMode('revalidate'); setOpReason(''); setModalError(null); }}
                          className="px-2.5 py-1 rounded border border-indigo-800/60 bg-indigo-950/30 text-indigo-300 hover:bg-indigo-950/60"
                        >
                          Revalidate license
                        </button>
                        {selectedSub.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => { setOpMode('cancel'); setOpReason(''); setModalError(null); }}
                            className="px-2.5 py-1 rounded border border-amber-800/60 bg-amber-950/30 text-amber-300 hover:bg-amber-950/60"
                          >
                            Cancel subscription
                          </button>
                        )}
                        {(selectedSub.status === 'cancelled' || selectedSub.status === 'revoked') && !isExpiredByDate && (
                          <button
                            type="button"
                            onClick={() => { setOpMode('restore'); setOpReason(''); setModalError(null); }}
                            className="px-2.5 py-1 rounded border border-emerald-800/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/60"
                          >
                            Restore access
                          </button>
                        )}
                        {selectedSub.status !== 'revoked' && (
                          <button
                            type="button"
                            onClick={() => { setOpMode('revoke'); setOpReason(''); setModalError(null); }}
                            className="px-2.5 py-1 rounded border border-red-900/60 bg-red-950/30 text-red-300 hover:bg-red-950/60"
                          >
                            Revoke access
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {opMode && (
                    <form onSubmit={handleSubOperation} className="p-3 rounded border border-zinc-800 bg-zinc-900 space-y-2.5">
                      {opMode === 'extend' && (
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">Extension days (1–365) *</label>
                          <input
                            type="number"
                            min="1"
                            max="365"
                            required
                            value={opDays}
                            onChange={(e) => setOpDays(e.target.value)}
                            className="w-40 bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1 font-mono text-zinc-200"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Reason (required)</label>
                        <input
                          type="text"
                          required
                          placeholder={`Reason for ${opMode}...`}
                          value={opReason}
                          onChange={(e) => setOpReason(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1 text-zinc-200"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setOpMode(null)} className="px-2.5 py-1 rounded border border-zinc-800 text-zinc-400">
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
                        >
                          {submitting ? 'Applying...' : `Confirm ${opMode}`}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Linked Payments */}
              <div>
                <div className="font-semibold text-zinc-200 mb-1.5">Linked Payments ({linkedPayments.length})</div>
                {linkedPayments.length === 0 ? (
                  <div className="p-3 rounded border border-zinc-800 bg-zinc-950/40 text-zinc-500">
                    No payments for this institute.
                  </div>
                ) : (
                  <div className="rounded border border-zinc-800 overflow-hidden">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                          <th className="py-1.5 px-3">Order ID</th>
                          <th className="py-1.5 px-3">Payment ID</th>
                          <th className="py-1.5 px-3">Amount</th>
                          <th className="py-1.5 px-3">Status</th>
                          <th className="py-1.5 px-3">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/60 font-mono">
                        {linkedPayments.map((lp) => (
                          <tr key={lp.id || lp.orderId}>
                            <td className="py-1.5 px-3 text-zinc-300">{lp.orderId || '—'}</td>
                            <td className="py-1.5 px-3 text-zinc-400">{lp.paymentId || '—'}</td>
                            <td className="py-1.5 px-3 text-zinc-200">{lp.amount} {lp.currency}</td>
                            <td className="py-1.5 px-3">{getStatusBadge(lp.status)}</td>
                            <td className="py-1.5 px-3 text-zinc-400">{formatDate(lp.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

      {/* Inline Full-Page Payment Investigation & Reconciliation */}
      {isInlinePayment && (() => {
        const payInst = instById.get(selectedPayment.instituteId);
        return (
          <div className="space-y-5 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  onClick={closeAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 shrink-0"
                >
                  <ArrowLeft size={14} />
                  Back
                </button>
                <div className="min-w-0">
                  <h1 className="text-xl font-semibold text-zinc-100 tracking-tight truncate">
                    {payInst?.name || selectedPayment.instituteId || 'Payment'} — Payment Details
                  </h1>
                  <p className="text-xs text-zinc-400 mt-0.5 font-mono break-all">
                    Order: {selectedPayment.orderId || '—'} · Payment: {selectedPayment.paymentId || 'Pending'}
                  </p>
                </div>
              </div>
              <div className="shrink-0">
                {getStatusBadge(selectedPayment.status)}
              </div>
            </div>

            {modalError && (
              <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{modalError}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 rounded-lg border border-zinc-800 bg-zinc-950/60 font-mono">
              <div><span className="text-zinc-500">Institute:</span> {payInst?.name || selectedPayment.instituteId || '—'}</div>
              <div><span className="text-zinc-500">Order ID:</span> {selectedPayment.orderId || '—'}</div>
              <div><span className="text-zinc-500">Payment ID:</span> {selectedPayment.paymentId || 'Pending'}</div>
              <div><span className="text-zinc-500">Amount:</span> {selectedPayment.currencySymbol || '₹'}{selectedPayment.amount} {selectedPayment.currency || 'INR'}</div>
              <div><span className="text-zinc-500">Status:</span> {selectedPayment.status}</div>
              <div><span className="text-zinc-500">Webhook processed:</span> {selectedPayment.webhookProcessed ? 'Yes' : 'No'}</div>
              <div><span className="text-zinc-500">Refund status:</span> {selectedPayment.refundStatus || 'none'}</div>
              {selectedPayment.failureReason && (
                <div className="sm:col-span-2 lg:col-span-3 text-red-300">Failure: {selectedPayment.failureReason}</div>
              )}
            </div>

            {canSuper && (
              <form onSubmit={handleReconcileSubmit} className="p-4 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2.5">
                <div className="font-semibold text-zinc-200">Reconciliation note</div>
                <p className="text-[11px] text-zinc-400">
                  Records an audited note. Refunds require Razorpay confirmation.
                </p>
                <input
                  type="text"
                  required
                  placeholder="Enter reconciliation note..."
                  value={reconcileNote}
                  onChange={(e) => setReconcileNote(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1.5 text-zinc-200"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
                  >
                    {submitting ? 'Saving...' : 'Save note'}
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })()}
    </div>
  );
}
