import React, { useMemo, useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { PERMISSIONS, hasPermission, isSuperAdmin } from '../utils/rbac.js';
import { Check, Copy, AlertTriangle } from 'lucide-react';

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
}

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
  const [copiedKey, setCopiedKey] = useState(null);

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

  const handleCopy = (key) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const openSubDetails = (sub) => {
    setSelectedSub(sub);
    setOpMode(null);
    setOpDays(30);
    setOpReason('');
    setModalError(null);
  };

  const closeAll = () => {
    setSelectedSub(null);
    setSelectedPayment(null);
    setOpMode(null);
    setModalError(null);
    setSubmitting(false);
  };

  const getStatusBadge = (status) => {
    const s = (status || '').toLowerCase();
    const styles = {
      active: 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40',
      verified: 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40',
      paid: 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40',
      trial: 'bg-sky-950/60 text-sky-400 border-sky-800/40',
      expired: 'bg-amber-950/60 text-amber-400 border-amber-800/40',
      pending: 'bg-amber-950/60 text-amber-400 border-amber-800/40',
      cancelled: 'bg-zinc-800 text-zinc-400 border-zinc-700',
      revoked: 'bg-red-950/60 text-red-400 border-red-800/40',
      failed: 'bg-red-950/60 text-red-400 border-red-800/40',
    };
    return (
      <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-mono border capitalize ${styles[s] || 'bg-zinc-800 text-zinc-400 border-zinc-700'}`}>
        {status || 'unknown'}
      </span>
    );
  };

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

  const subColumns = [
    {
      key: 'id',
      label: 'Institute & Contact',
      sortable: true,
      sortValue: (s) => instById.get(s.instituteId)?.name || s.instituteId || s.id || '',
      render: (sub) => {
        const inst = instById.get(sub.instituteId);
        return (
          <div>
            <div className="text-zinc-200 font-medium">{inst?.name || sub.instituteId || '—'}</div>
            <div className="font-mono text-[10px] text-zinc-400">
              {sub.instituteId || '—'} {inst?.email ? `• ${inst.email}` : ''}
            </div>
            <div className="font-mono text-[10px] text-zinc-500">Sub: {sub.id || sub._id}</div>
          </div>
        );
      },
    },
    {
      key: 'planId',
      label: 'Plan & Amount',
      sortable: true,
      render: (sub) => {
        const matchedPlan = plans.find((p) => p.id === (sub.planId || sub.planTier));
        const name = sub.planSnapshot?.name || sub.planName || matchedPlan?.name || sub.planId || sub.planTier || '—';
        return (
          <div>
            <div className="text-zinc-200 font-medium">{name}</div>
            <div className="font-mono text-[10px] text-zinc-500">ID: {sub.planId || sub.planTier || '—'}</div>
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
      key: 'status',
      label: 'Sub / Trial / Pay',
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
      key: 'licenseKey',
      label: 'License Key',
      render: (sub) =>
        sub.licenseKey ? (
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
            <span>{sub.licenseKey}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCopy(sub.licenseKey);
              }}
              className="text-zinc-500 hover:text-zinc-300"
              title="Copy license key"
            >
              {copiedKey === sub.licenseKey ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
            </button>
          </div>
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
          <div>Start: {fmtDate(sub.startAt || sub.activatedAt)}</div>
          <div>End: {fmtDate(sub.endAt || sub.validUntil)}</div>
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
      key: 'orderId',
      label: 'Order / Payment ID',
      sortable: true,
      render: (p) => (
        <div className="font-mono text-[11px]">
          <div className="text-zinc-200">{p.orderId || '—'}</div>
          <div className="text-zinc-500 text-[10px]">Pay: {p.paymentId || 'Pending'}</div>
        </div>
      ),
    },
    {
      key: 'instituteId',
      label: 'Institute',
      sortable: true,
      render: (p) => <span className="font-mono text-[11px] text-zinc-300">{p.instituteId || '—'}</span>,
    },
    {
      key: 'amount',
      label: 'Amount',
      sortable: true,
      render: (p) => (
        <span className="font-mono text-zinc-200">
          {p.currency === 'INR' ? '₹' : `${p.currency} `}{p.amount ?? 0}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (p) => getStatusBadge(p.status),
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
      render: (p) => <span className="font-mono text-[11px] text-zinc-400">{fmtDate(p.createdAt)}</span>,
    },
  ];

  const trialColumns = [
    {
      key: 'instituteId',
      label: 'Institute ID',
      sortable: true,
      render: (t) => <span className="font-mono text-zinc-200">{t.instituteId || t.id || t._id}</span>,
    },
    {
      key: 'planId',
      label: 'Trial Plan',
      sortable: true,
      render: (t) => <span className="font-mono text-zinc-300">{t.planId || '—'}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (t) => getStatusBadge(t.status || 'trial'),
    },
    {
      key: 'trialStartedAt',
      label: 'Started',
      sortable: true,
      render: (t) => <span className="font-mono text-zinc-400">{fmtDate(t.trialStartedAt || t.startedAt)}</span>,
    },
    {
      key: 'trialEndsAt',
      label: 'Ends',
      sortable: true,
      render: (t) => <span className="font-mono text-zinc-400">{fmtDate(t.trialEndsAt || t.endAt)}</span>,
    },
    {
      key: 'licenseKey',
      label: 'License Key',
      render: (t) => <span className="font-mono text-[11px] text-zinc-400">{t.licenseKey || '—'}</span>,
    },
  ];

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Subscriptions, payments & licenses</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Inspect active subscriptions, purchased plan snapshots, Razorpay transactions, one-time 7-day trials, and signed licenses.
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
          { id: 'trials', label: `7-Day Trials (${trials.length})` },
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
          searchPlaceholder="Search by subscription ID, institute ID, or license key..."
          searchFields={['id', '_id', 'instituteId', 'planId', 'licenseKey']}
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
          searchPlaceholder="Search by Razorpay order ID, payment ID, or institute..."
          searchFields={['orderId', 'paymentId', 'instituteId', 'planId']}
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
          onRowClick={(p) => {
            setSelectedPayment(p);
            setReconcileNote('');
            setModalError(null);
          }}
        />
      )}

      {subTab === 'trials' && (
        <DataTable
          rows={trials}
          columns={trialColumns}
          rowKey={(t) => t.id || t._id || t.instituteId}
          searchPlaceholder="Search trials by institute ID or license key..."
          searchFields={['instituteId', 'id', '_id', 'licenseKey']}
          loading={loading}
          emptyMessage="No trial records found."
        />
      )}

      {/* DetailsDialog: Subscription, License & Linked Payments */}
      <DetailsDialog
        isOpen={Boolean(selectedSub)}
        onClose={closeAll}
        title={selectedSub ? `Subscription — ${selectedSub.id || selectedSub._id}` : 'Subscription Details'}
        subtitle={selectedSub ? `Institute: ${selectedSub.instituteId || '—'} • Status: ${(selectedSub.status || 'unknown').toUpperCase()}` : ''}
        footer={
          <button type="button" onClick={closeAll} className="px-4 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-200">
            Close
          </button>
        }
      >
        {selectedSub && (() => {
          const instId = selectedSub.instituteId || '';
          const linkedPayments = payments.filter((p) => p.instituteId === instId);
          const snap = selectedSub.planSnapshot;
          const isExpiredByDate = selectedSub.endAt && new Date(selectedSub.endAt).getTime() <= Date.now();

          return (
            <div className="space-y-4">
              {modalError && (
                <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{modalError}</div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 font-mono">
                <div><span className="text-zinc-500">Plan:</span> {snap?.name || selectedSub.planId || selectedSub.planTier || '—'}</div>
                <div><span className="text-zinc-500">Version:</span> v{snap?.version || selectedSub.planVersion || 1}</div>
                <div><span className="text-zinc-500">Start:</span> {fmtDate(selectedSub.startAt)}</div>
                <div><span className="text-zinc-500">End:</span> {fmtDate(selectedSub.endAt)}</div>
                <div className="col-span-2"><span className="text-zinc-500">License Key:</span> {selectedSub.licenseKey || '—'}</div>
                <div className="col-span-2"><span className="text-zinc-500">Signature:</span> Ed25519 (server-signed)</div>
              </div>

              {/* Revocation / Cancellation, History, Payments & Restrictions */}
              {(selectedSub.revokedReason || selectedSub.cancellationReason) && (
                <div className="p-3 rounded-lg border border-red-800/50 bg-red-950/30 text-red-200">
                  <div className="font-semibold text-[11px]">Revocation / Cancellation Reason</div>
                  <div className="mt-0.5">{selectedSub.revokedReason || selectedSub.cancellationReason}</div>
                  {(selectedSub.revokedAt || selectedSub.cancelledAt) && (
                    <div className="text-[10px] text-red-300/80 font-mono mt-1">
                      At: {fmtDate(selectedSub.revokedAt || selectedSub.cancelledAt)}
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
                      <div className="font-semibold text-zinc-200">Institute History ({instSubs.length} subs, {instTrials.length} trials)</div>
                      {instSubs.slice(0, 4).map((s) => (
                        <div key={s.id || s._id} className="font-mono text-zinc-400">
                          {s.planId || s.planTier} • {s.status} • {fmtDate(s.endAt || s.validUntil)}
                        </div>
                      ))}
                    </div>
                    <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/50 space-y-1">
                      <div className="font-semibold text-zinc-200">Payments ({instPayments.length}) & Restrictions ({restrictions.length})</div>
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
                  <div className="font-semibold text-zinc-200">Subscription & License Operations</div>
                  <div className="flex flex-wrap gap-2">
                    {canExtend && (
                      <button
                        type="button"
                        onClick={() => { setOpMode('extend'); setOpReason(''); setModalError(null); }}
                        className="px-2.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                      >
                        Extend Expiry
                      </button>
                    )}
                    {canSuper && (
                      <>
                        <button
                          type="button"
                          onClick={() => { setOpMode('revalidate'); setOpReason(''); setModalError(null); }}
                          className="px-2.5 py-1 rounded border border-indigo-800/60 bg-indigo-950/30 text-indigo-300 hover:bg-indigo-950/60"
                        >
                          Revalidate License
                        </button>
                        {selectedSub.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => { setOpMode('cancel'); setOpReason(''); setModalError(null); }}
                            className="px-2.5 py-1 rounded border border-amber-800/60 bg-amber-950/30 text-amber-300 hover:bg-amber-950/60"
                          >
                            Cancel Subscription
                          </button>
                        )}
                        {(selectedSub.status === 'cancelled' || selectedSub.status === 'revoked') && !isExpiredByDate && (
                          <button
                            type="button"
                            onClick={() => { setOpMode('restore'); setOpReason(''); setModalError(null); }}
                            className="px-2.5 py-1 rounded border border-emerald-800/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/60"
                          >
                            Restore Access
                          </button>
                        )}
                        {selectedSub.status !== 'revoked' && (
                          <button
                            type="button"
                            onClick={() => { setOpMode('revoke'); setOpReason(''); setModalError(null); }}
                            className="px-2.5 py-1 rounded border border-red-900/60 bg-red-950/30 text-red-300 hover:bg-red-950/60"
                          >
                            Revoke Access
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {opMode && (
                    <form onSubmit={handleSubOperation} className="p-3 rounded border border-zinc-800 bg-zinc-900 space-y-2.5">
                      {opMode === 'extend' && (
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">Extension Days (1–365) *</label>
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
                        <label className="block text-[11px] text-zinc-400 mb-1">Mandatory Audit Reason *</label>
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
                    No Razorpay payment records associated with this institute.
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
                            <td className="py-1.5 px-3 text-zinc-400">{fmtDate(lp.createdAt)}</td>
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
      </DetailsDialog>

      {/* DetailsDialog: Payment Investigation & Reconciliation */}
      <DetailsDialog
        isOpen={Boolean(selectedPayment)}
        onClose={closeAll}
        title={selectedPayment ? `Payment — ${selectedPayment.orderId || selectedPayment.paymentId}` : 'Payment Details'}
        subtitle={selectedPayment ? `Institute: ${selectedPayment.instituteId || '—'}` : ''}
        footer={
          <button type="button" onClick={closeAll} className="px-4 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-200">
            Close
          </button>
        }
      >
        {selectedPayment && (
          <div className="space-y-4">
            {modalError && (
              <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{modalError}</div>
            )}
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 font-mono">
              <div><span className="text-zinc-500">Order ID:</span> {selectedPayment.orderId || '—'}</div>
              <div><span className="text-zinc-500">Payment ID:</span> {selectedPayment.paymentId || 'Pending'}</div>
              <div><span className="text-zinc-500">Amount:</span> {selectedPayment.amount} {selectedPayment.currency}</div>
              <div><span className="text-zinc-500">Status:</span> {selectedPayment.status}</div>
              <div><span className="text-zinc-500">Webhook Processed:</span> {selectedPayment.webhookProcessed ? 'Yes' : 'No'}</div>
              <div><span className="text-zinc-500">Refund Status:</span> {selectedPayment.refundStatus || 'none'}</div>
              {selectedPayment.failureReason && (
                <div className="col-span-2 text-red-300">Failure: {selectedPayment.failureReason}</div>
              )}
            </div>

            {canSuper && (
              <form onSubmit={handleReconcileSubmit} className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60 space-y-2.5">
                <div className="font-semibold text-zinc-200">Reconciliation & Investigation Log</div>
                <p className="text-[11px] text-zinc-400">
                  Logs an audited investigation note. Refunds and payment settlements require Razorpay provider confirmation and are never fabricated.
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
                    {submitting ? 'Logging...' : 'Log Reconciliation Note'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </DetailsDialog>
    </div>
  );
}
