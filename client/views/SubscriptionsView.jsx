import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  CreditCard,
  Clock,
  CheckCircle2,
  AlertTriangle,
  CalendarPlus,
  RotateCcw,
  Ban,
  ShieldCheck,
  Receipt,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import DataTable, { StatusBadge } from '../components/DataTable';
import EntityCell, { CopyId } from '../components/EntityCell';
import Modal, { ConfirmDialog } from '../components/Modal';
import { hasPermission } from '../utils/rbac';
import { formatCurrency, formatDate, formatNumber } from '../utils/format';

export default function SubscriptionsView({ user, csrfToken, onNotify }) {
  const [activeTab, setActiveTab] = useState('subscriptions');
  const [subscriptions, setSubscriptions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [trials, setTrials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [trialFilter, setTrialFilter] = useState('all');

  const [selectedSub, setSelectedSub] = useState(null);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [selectedTrial, setSelectedTrial] = useState(null);
  const [extendModalOpen, setExtendModalOpen] = useState(false);
  const [extendDays, setExtendDays] = useState(30);
  const [extendReason, setExtendReason] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const [busy, setBusy] = useState(false);

  const canManage = hasPermission(user, 'subscriptions.manage');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, payRes, trialRes, instRes, planRes] = await Promise.all([
        fetch('/api/subscriptions', { credentials: 'same-origin' }),
        fetch('/api/payments', { credentials: 'same-origin' }),
        fetch('/api/trials', { credentials: 'same-origin' }),
        fetch('/api/institutes', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).catch(() => null),
        fetch('/api/plans', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).catch(() => null),
      ]);
      const [subJson, payJson, trialJson] = await Promise.all([
        subRes.json(),
        payRes.json(),
        trialRes.json(),
      ]);
      if (!subRes.ok || subJson.success === false) {
        throw new Error(subJson.error || 'Failed to load subscriptions');
      }

      const instMap = new Map();
      if (instRes?.ok) {
        const instJson = await instRes.json().catch(() => null);
        for (const inst of instJson?.institutes || []) {
          const id = inst.id || inst._id || inst.instituteId;
          if (id) instMap.set(String(id), inst);
        }
      }
      const planMap = new Map();
      if (planRes?.ok) {
        const planJson = await planRes.json().catch(() => null);
        for (const p of planJson?.plans || []) {
          if (p.id) planMap.set(String(p.id).toLowerCase(), p.name || p.id);
        }
      }

      const enrichRow = (row) => {
        const inst = instMap.get(String(row.instituteId || row.userId || ''));
        const pId = String(row.planId || row.planTier || '').toLowerCase();
        return {
          ...row,
          instituteName: row.instituteName || inst?.name || undefined,
          instituteEmail: row.instituteEmail || inst?.email || undefined,
          institutePhone: row.institutePhone || inst?.phone || undefined,
          planName: row.planName || (pId ? planMap.get(pId) : undefined) || undefined,
        };
      };

      const nextSubs = (Array.isArray(subJson.subscriptions) ? subJson.subscriptions : []).map(enrichRow);
      const nextPayments = (Array.isArray(payJson.payments) ? payJson.payments : []).map(enrichRow);
      const nextTrials = (Array.isArray(trialJson.trials) ? trialJson.trials : []).map((t) => {
        const e = enrichRow(t);
        return {
          ...e,
          startedAt: e.startedAt || e.trialStartedAt || e.startAt || e.startDate || e.createdAt || null,
          expiresAt:
            e.expiresAt || e.trialEndsAt || e.endAt || e.validUntil || e.trialEndDate || e.endDate || null,
        };
      });

      setSubscriptions(nextSubs);
      setPayments(nextPayments);
      setTrials(nextTrials);

      if (selectedSub) {
        const refreshed = nextSubs.find(
          (s) => (s.id || s.instituteId) === (selectedSub.id || selectedSub.instituteId)
        );
        if (refreshed) setSelectedSub(refreshed);
      }
    } catch (err) {
      onNotify?.(err.message || 'Unable to load billing data', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify, selectedSub?.id, selectedSub?.instituteId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const postAction = async (url, payload, successMsg) => {
    setBusy(true);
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
        throw new Error(data.error || 'Action failed');
      }
      onNotify?.(successMsg || data.message || 'Updated successfully', 'success');
      await loadAll();
      return data;
    } catch (err) {
      onNotify?.(err.message || 'Request failed', 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const metrics = useMemo(() => {
    const active = subscriptions.filter(
      (s) => String(s.status || '').toLowerCase() === 'active'
    ).length;
    const expiring = subscriptions.filter((s) => {
      const end = s.endAt || s.expiresAt || s.endDate || s.currentPeriodEnd;
      if (!end) return false;
      const ms = new Date(end).getTime() - Date.now();
      return ms > 0 && ms <= 14 * 24 * 60 * 60 * 1000;
    }).length;
    const totalRevenue = payments
      .filter((p) => ['paid', 'succeeded', 'captured', 'completed'].includes(String(p.status || '').toLowerCase()))
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
    const ongoingTrials = trials.filter((t) => {
      const status = String(t.status || '').toLowerCase();
      if (status === 'trial') return true;
      const end = t.expiresAt || t.trialEndsAt || t.endAt || t.validUntil || t.trialEndDate || t.endDate;
      if (!end) return false;
      const ms = new Date(end).getTime() - Date.now();
      return ms > 0;
    }).length;
    const completedTrials = trials.filter((t) => {
      const status = String(t.status || '').toLowerCase();
      if (status === 'expired' || status === 'cancelled' || status === 'revoked') return true;
      const end = t.expiresAt || t.trialEndsAt || t.endAt || t.validUntil || t.trialEndDate || t.endDate;
      if (!end) return status !== 'trial' && status !== 'active';
      const ms = new Date(end).getTime() - Date.now();
      return ms <= 0;
    }).length;
    return { active, expiring, trialCount: trials.length, ongoingTrialCount: ongoingTrials, completedTrialCount: completedTrials, totalRevenue };
  }, [subscriptions, payments, trials]);

  const filteredSubscriptions = useMemo(() => {
    if (statusFilter === 'all') return subscriptions;
    return subscriptions.filter(
      (s) => String(s.status || '').toLowerCase() === statusFilter
    );
  }, [subscriptions, statusFilter]);

  const filteredTrials = useMemo(() => {
    if (trialFilter === 'all') return trials;
    const filter = trialFilter === 'ongoing' ? 'ongoing' : 'completed';
    return trials.filter((t) => {
      const status = String(t.status || '').toLowerCase();
      if (filter === 'ongoing') {
        const end = t.expiresAt || t.trialEndsAt || t.endAt || t.validUntil || t.trialEndDate || t.endDate;
        if (!end) return status === 'trial';
        return new Date(end).getTime() > Date.now() && status === 'trial';
      } else {
        const end = t.expiresAt || t.trialEndsAt || t.endAt || t.validUntil || t.trialEndDate || t.endDate;
        if (!end) return status !== 'trial' && status !== 'active';
        return new Date(end).getTime() <= Date.now() || status !== 'trial' && status !== 'active';
      }
    });
  }, [trials, trialFilter]);

  // ==================== PAYMENT DETAILS INLINE VIEW ====================
  if (selectedPayment) {
    const payStatus = String(selectedPayment.status || 'pending').toLowerCase();
    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Payments"
          onBack={() => setSelectedPayment(null)}
          title={`Payment — ${selectedPayment.instituteName || selectedPayment.instituteId || 'Transaction'}`}
          meta={<StatusBadge status={payStatus} />}
          description={
            <span className="inline-flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <CopyId id={selectedPayment.id || selectedPayment.paymentId || selectedPayment.orderId} prefix="Ref:" maxLength={24} />
              {selectedPayment.instituteId && <CopyId id={selectedPayment.instituteId} prefix="Institute:" maxLength={20} />}
            </span>
          }
          actions={
            canManage && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const ok = await postAction(
                    '/api/payments/reconcile',
                    {
                      paymentId: selectedPayment.id || selectedPayment.paymentId,
                      instituteId: selectedPayment.instituteId,
                    },
                    'Payment reconciliation triggered'
                  );
                  if (ok) setSelectedPayment(null);
                }}
                className="btn btn-md btn-primary"
              >
                {busy ? 'Reconciling...' : 'Reconcile Payment'}
              </button>
            )
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            label="Amount Paid"
            value={formatCurrency(selectedPayment.amount, selectedPayment.currency || 'INR')}
            icon={CreditCard}
            tone={['paid', 'captured', 'succeeded', 'completed'].includes(payStatus) ? 'ok' : 'default'}
            subtext={`Status: ${selectedPayment.status || 'pending'}`}
          />
          <MetricCard
            label="Plan / Batch"
            value={selectedPayment.planName || selectedPayment.batchName || selectedPayment.batch || selectedPayment.planId || '—'}
            subtext={selectedPayment.billingCycle || selectedPayment.paymentMethod || 'Payment record'}
          />
          <MetricCard
            label="Institute"
            value={selectedPayment.instituteName || selectedPayment.instituteId || '—'}
            subtext={selectedPayment.instituteEmail || selectedPayment.institutePhone || 'Account'}
          />
          <MetricCard
            label="Recorded At"
            value={formatDate(selectedPayment.createdAt || selectedPayment.paidAt) || '—'}
            icon={Clock}
            subtext={selectedPayment.paymentMethod ? `Method: ${selectedPayment.paymentMethod}` : 'Gateway transaction'}
          />
        </div>

        <div className="panel p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div><span className="text-ink-muted block">Order ID</span><p className="font-mono text-ink mt-0.5 break-all">{selectedPayment.orderId || '—'}</p></div>
          <div><span className="text-ink-muted block">Payment ID</span><p className="font-mono text-ink mt-0.5 break-all">{selectedPayment.paymentId || selectedPayment.id || '—'}</p></div>
          <div><span className="text-ink-muted block">Currency</span><p className="font-mono text-ink mt-0.5">{selectedPayment.currency || 'INR'}</p></div>
          <div><span className="text-ink-muted block">Payment Method</span><p className="text-ink mt-0.5 capitalize">{selectedPayment.paymentMethod || '—'}</p></div>
          <div><span className="text-ink-muted block">Plan / Batch</span><p className="text-ink mt-0.5">{selectedPayment.planName || selectedPayment.batchName || selectedPayment.batch || selectedPayment.planId || '—'}</p></div>
          <div><span className="text-ink-muted block">Webhook Processed</span><p className="text-ink mt-0.5">{selectedPayment.webhookProcessed ? 'Yes' : 'No'}</p></div>
          {selectedPayment.failureReason && (
            <div className="sm:col-span-2 lg:col-span-3"><span className="text-ink-muted block">Failure Reason</span><p className="text-danger mt-0.5">{selectedPayment.failureReason}</p></div>
          )}
        </div>
      </div>
    );
  }

  // ==================== TRIAL DETAILS INLINE VIEW ====================
  if (selectedTrial) {
    const trialStatus = String(selectedTrial.status || 'trial').toLowerCase();
    const tStart = selectedTrial.startedAt || selectedTrial.trialStartedAt || selectedTrial.startAt || selectedTrial.startDate || selectedTrial.createdAt;
    const tEnd = selectedTrial.expiresAt || selectedTrial.trialEndsAt || selectedTrial.endAt || selectedTrial.validUntil || selectedTrial.trialEndDate || selectedTrial.endDate;
    const daysLeft = tEnd ? Math.ceil((new Date(tEnd).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;

    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Trials"
          onBack={() => setSelectedTrial(null)}
          title={`Trial — ${selectedTrial.instituteName || selectedTrial.instituteId || 'Institute'}`}
          meta={<StatusBadge status={trialStatus} />}
          description={
            <span className="inline-flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <CopyId id={selectedTrial.instituteId || selectedTrial.id} prefix="Institute:" maxLength={24} />
              {selectedTrial.instituteEmail && <span>{selectedTrial.instituteEmail}</span>}
              {selectedTrial.institutePhone && <span className="font-mono">{selectedTrial.institutePhone}</span>}
            </span>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            label="Trial Tier / Plan"
            value={selectedTrial.planName || selectedTrial.planId || 'Standard'}
            subtext={`Status: ${selectedTrial.status || 'trial'}`}
          />
          <MetricCard
            label="Started On"
            value={tStart ? formatDate(tStart) : '—'}
            icon={Clock}
            subtext="Trial activation date"
          />
          <MetricCard
            label="Ends On"
            value={tEnd ? formatDate(tEnd) : '—'}
            icon={Clock}
            tone={daysLeft !== null && daysLeft <= 0 ? 'danger' : daysLeft !== null && daysLeft <= 3 ? 'warn' : 'brand'}
            subtext={daysLeft !== null ? (daysLeft > 0 ? `${daysLeft} days remaining` : 'Expired') : 'Trial end date'}
          />
          <MetricCard
            label="Institute"
            value={selectedTrial.instituteName || selectedTrial.instituteId || '—'}
            subtext={selectedTrial.instituteEmail || 'Registered institute'}
          />
        </div>

        <div className="panel p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div><span className="text-ink-muted block">Trial Record ID</span><p className="font-mono text-ink mt-0.5 break-all">{selectedTrial.id || selectedTrial._id || '—'}</p></div>
          <div><span className="text-ink-muted block">Institute Name</span><p className="font-medium text-ink mt-0.5">{selectedTrial.instituteName || '—'}</p></div>
          <div><span className="text-ink-muted block">Institute ID</span><p className="font-mono text-ink mt-0.5 break-all">{selectedTrial.instituteId || '—'}</p></div>
          <div><span className="text-ink-muted block">Plan / Tier</span><p className="text-ink mt-0.5">{selectedTrial.planName || selectedTrial.planId || 'Standard'}</p></div>
          <div><span className="text-ink-muted block">Batch / Scope</span><p className="text-ink mt-0.5">{selectedTrial.batchName || selectedTrial.batch || 'All Batches'}</p></div>
          <div><span className="text-ink-muted block">License Key</span><p className="font-mono text-ink mt-0.5 break-all">{selectedTrial.licenseKey || '—'}</p></div>
          <div><span className="text-ink-muted block">Started On</span><p className="font-mono text-ink mt-0.5">{tStart ? formatDate(tStart, true) : '—'}</p></div>
          <div><span className="text-ink-muted block">Ends On</span><p className="font-mono text-ink mt-0.5">{tEnd ? formatDate(tEnd, true) : '—'}</p></div>
          <div><span className="text-ink-muted block">Duration</span><p className="font-mono text-ink mt-0.5">{selectedTrial.durationDays ? `${selectedTrial.durationDays} days` : '—'}</p></div>
        </div>
      </div>
    );
  }

  // ==================== SUBSCRIPTION INSPECTOR VIEW ====================
  if (selectedSub) {
    const instId = selectedSub.instituteId || selectedSub.id;
    const linkedPayments = payments.filter((p) => p.instituteId === instId);
    const subStatus = String(selectedSub.status || 'active').toLowerCase();

    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Subscriptions"
          onBack={() => setSelectedSub(null)}
          title={selectedSub.instituteName || instId}
          meta={<StatusBadge status={subStatus} />}
          description={
            <span className="inline-flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <CopyId id={instId} prefix="Institute:" maxLength={24} />
              <span>Plan: {selectedSub.planName || selectedSub.planId || '—'}</span>
            </span>
          }
          actions={
            canManage && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    postAction(
                      '/api/licenses/revalidate',
                      { instituteId: instId },
                      'License token revalidated'
                    )
                  }
                  className="btn btn-md btn-secondary"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Revalidate License
                </button>
                <button
                  type="button"
                  onClick={() => setExtendModalOpen(true)}
                  className="btn btn-md btn-primary"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Extend Term
                </button>
              </>
            )
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            label="Plan Tier"
            value={selectedSub.planName || selectedSub.planId || '—'}
            subtext={`Cycle: ${selectedSub.billingCycle || 'standard'}`}
          />
          <MetricCard
            label="Start Date"
            value={formatDate(selectedSub.startAt || selectedSub.startDate || selectedSub.startedAt) || '—'}
            subtext="Activation timestamp"
          />
          <MetricCard
            label="Expiry Date"
            value={formatDate(selectedSub.endAt || selectedSub.expiresAt || selectedSub.endDate) || '—'}
            subtext="Current license validity"
          />
          <MetricCard
            label="Linked Payments"
            value={formatNumber(linkedPayments.length)}
            subtext="Recorded transactions"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Linked Payments */}
          <div className="lg:col-span-8">
            <DataTable
              columns={[
                {
                  key: 'id',
                  label: 'Payment ID',
                  render: (row) => <CopyId id={row.id || row.paymentId} maxLength={16} />,
                },
                {
                  key: 'amount',
                  label: 'Amount',
                  render: (row) => (
                    <span className="font-mono text-xs tabular-nums font-medium text-ink">
                      {formatCurrency(row.amount, row.currency || 'INR')}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (row) => <StatusBadge status={row.status || 'pending'} />,
                },
                {
                  key: 'createdAt',
                  label: 'Recorded',
                  render: (row) => (
                    <span className="font-mono text-xs tabular-nums text-ink-secondary">
                      {formatDate(row.createdAt || row.paidAt, true) || '—'}
                    </span>
                  ),
                },
              ]}
              data={linkedPayments}
              searchable={false}
              pageSize={10}
              emptyTitle="No linked payments"
              emptyDescription="No billing transactions are linked to this institute yet."
            />
          </div>

          {/* Lifecycle Controls */}
          {canManage && (
            <div className="lg:col-span-4 panel overflow-hidden h-fit">
              <div className="panel-header">
                <h2 className="text-sm font-display font-semibold text-ink">
                  Subscription Controls
                </h2>
              </div>
              <div className="p-4 space-y-2.5">
                {subStatus === 'cancelled' || subStatus === 'canceled' || subStatus === 'expired' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirmState({
                        url: '/api/subscriptions/restore',
                        payload: { instituteId: instId },
                        title: 'Restore Subscription',
                        message: `Restore subscription access for ${selectedSub.instituteName || instId}?`,
                        confirmLabel: 'Restore',
                        variant: 'primary',
                      })
                    }
                    className="btn btn-md btn-ok w-full justify-start"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Restore Subscription
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirmState({
                        url: '/api/subscriptions/cancel',
                        payload: { instituteId: instId, reason: 'Cancelled from Admin Console' },
                        title: 'Cancel Subscription',
                        message: `Cancel auto-renewal / subscription for ${selectedSub.instituteName || instId}?`,
                        confirmLabel: 'Cancel Subscription',
                        variant: 'danger',
                      })
                    }
                    className="btn btn-md btn-warn w-full justify-start"
                  >
                    <AlertTriangle className="w-4 h-4" />
                    Cancel Subscription
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setConfirmState({
                      url: '/api/subscriptions/revoke',
                      payload: { instituteId: instId, reason: 'Revoked from Subscriptions Console' },
                      title: 'Revoke License Immediately',
                      message: `Immediately revoke active access for ${selectedSub.instituteName || instId}?`,
                      confirmLabel: 'Revoke Immediately',
                      variant: 'danger',
                    })
                  }
                  className="btn btn-md btn-danger w-full justify-start"
                >
                  <Ban className="w-4 h-4" />
                  Revoke License Immediately
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Extend Modal */}
        <Modal
          isOpen={extendModalOpen}
          onClose={() => setExtendModalOpen(false)}
          title="Extend Subscription Term"
          description={`Add extra days to ${selectedSub.instituteName || instId}'s license validity.`}
          footer={
            <>
              <button
                type="button"
                onClick={() => setExtendModalOpen(false)}
                className="btn btn-md btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const subscriptionId = selectedSub.id || selectedSub.subscriptionId;
                  if (!subscriptionId) {
                    onNotify?.('Subscription ID not found for this record', 'error');
                    return;
                  }
                  const ok = await postAction(
                    '/api/subscriptions/extend',
                    {
                      subscriptionId,
                      days: Number(extendDays) || 30,
                      reason: extendReason || 'Admin extension',
                    },
                    `Extended subscription by ${extendDays} days`
                  );
                  if (ok) {
                    setExtendModalOpen(false);
                    setExtendReason('');
                  }
                }}
                className="btn btn-md btn-primary"
              >
                {busy ? 'Extending...' : 'Apply Extension'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="field-label">Additional Days</label>
              <input
                type="number"
                min={1}
                max={3650}
                value={extendDays}
                onChange={(e) => setExtendDays(e.target.value)}
                className="field-input font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="field-label">Reason (Audit Log)</label>
              <input
                type="text"
                value={extendReason}
                onChange={(e) => setExtendReason(e.target.value)}
                placeholder="e.g. Offline bank transfer confirmed"
                className="field-input"
              />
            </div>
          </div>
        </Modal>

        <ConfirmDialog
          isOpen={Boolean(confirmState)}
          onClose={() => setConfirmState(null)}
          onConfirm={async () => {
            if (!confirmState) return;
            const ok = await postAction(
              confirmState.url,
              confirmState.payload,
              `${confirmState.title} completed`
            );
            if (ok) setConfirmState(null);
          }}
          title={confirmState?.title}
          message={confirmState?.message}
          confirmLabel={confirmState?.confirmLabel}
          variant={confirmState?.variant}
          loading={busy}
        />
      </div>
    );
  }

  // ==================== MAIN LIST VIEW ====================
  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions & Billing"
        description="Manage institute licenses, trial periods, renewals, and payment reconciliation."
        actions={
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="btn btn-md btn-secondary"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Active Licenses"
          value={formatNumber(metrics.active)}
          icon={CheckCircle2}
          tone="ok"
          loading={loading}
        />
        <MetricCard
          label="Expiring (14d)"
          value={formatNumber(metrics.expiring)}
          icon={AlertTriangle}
          tone={metrics.expiring > 0 ? 'warn' : 'default'}
          loading={loading}
        />
        <MetricCard
          label="Active Trials"
          value={formatNumber(metrics.trialCount)}
          icon={Clock}
          tone="brand"
          loading={loading}
        />
        <MetricCard
          label="Ongoing Trials"
          value={formatNumber(metrics.ongoingTrialCount)}
          icon={Clock}
          tone="brand"
          loading={loading}
        />
        <MetricCard
          label="Completed Trials"
          value={formatNumber(metrics.completedTrialCount)}
          icon={AlertTriangle}
          tone={metrics.completedTrialCount > 0 ? 'warn' : 'default'}
          loading={loading}
        />
        <MetricCard
          label="Recorded Revenue"
          value={formatCurrency(metrics.totalRevenue, 'INR')}
          icon={CreditCard}
          loading={loading}
        />
      </div>

      {/* Primary Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="segmented-track">
          {[
            { id: 'subscriptions', label: `Subscriptions (${subscriptions.length})` },
            { id: 'payments', label: `Payments (${payments.length})` },
            { id: 'trials', label: `Trials (${trials.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`segmented-item ${
                activeTab === tab.id ? 'segmented-item-active' : 'segmented-item-idle'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'subscriptions' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter subscription status"
            className="field-select text-xs py-1.5"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="trial">Trial</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
            <option value="revoked">Revoked</option>
          </select>
        )}
        {activeTab === 'subscriptions' && (
          <select
            value={trialFilter}
            onChange={(e) => setTrialFilter(e.target.value)}
            aria-label="Filter trial status"
            className="field-select text-xs py-1.5 ml-3"
          >
            <option value="all">All Trials</option>
            <option value="ongoing">Ongoing</option>
            <option value="completed">Completed/Expired</option>
          </select>
        )}
      </div>

      {activeTab === 'subscriptions' && (
        <DataTable
          columns={[
            {
              key: 'instituteName',
              label: 'Institute',
              sortable: true,
              render: (row) => (
                <EntityCell
                  name={row.instituteName || row.instituteId}
                  id={row.instituteId || row.id}
                  onClick={() => setSelectedSub(row)}
                />
              ),
            },
            {
              key: 'planName',
              label: 'Plan',
              sortable: true,
              render: (row) => (
                <span className="text-sm font-medium text-ink">
                  {row.planName || row.planId || '—'}
                </span>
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
              label: 'Expires',
              sortable: true,
              sortValue: (row) => row.endAt || row.expiresAt || row.endDate || '',
              render: (row) => (
                <span className="font-mono text-xs tabular-nums text-ink-secondary">
                  {formatDate(row.endAt || row.expiresAt || row.endDate) || '—'}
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
                    setSelectedSub(row);
                  }}
                  className="btn btn-sm btn-secondary"
                >
                  Inspect
                </button>
              ),
            },
          ]}
          data={filteredSubscriptions}
          loading={loading}
          searchPlaceholder="Search subscriptions by institute or plan..."
          onRowClick={(row) => setSelectedSub(row)}
          emptyTitle="No subscriptions found"
        />
      )}

      {activeTab === 'payments' && (
        <DataTable
          columns={[
            {
              key: 'id',
              label: 'Payment Ref',
              render: (row) => <CopyId id={row.id || row.paymentId || row.orderId} maxLength={16} />,
            },
            {
              key: 'instituteName',
              label: 'Institute',
              sortable: true,
              render: (row) => (
                <EntityCell
                  name={row.instituteName || row.instituteId}
                  subtitle={row.instituteEmail || row.planName || row.planId}
                  id={row.instituteId}
                />
              ),
            },
            {
              key: 'planName',
              label: 'Plan / Batch',
              sortable: true,
              render: (row) => (
                <div className="text-xs">
                  <p className="font-medium text-ink">{row.planName || row.planId || '—'}</p>
                  {(row.batchName || row.batch) && (
                    <p className="text-ink-muted">{row.batchName || row.batch}</p>
                  )}
                </div>
              ),
            },
            {
              key: 'amount',
              label: 'Amount',
              sortable: true,
              render: (row) => (
                <span className="font-mono text-xs tabular-nums font-medium text-ink">
                  {formatCurrency(row.amount, row.currency || 'INR')}
                </span>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (row) => <StatusBadge status={row.status || 'pending'} />,
            },
            {
              key: 'createdAt',
              label: 'Date',
              sortable: true,
              render: (row) => (
                <span className="font-mono text-xs tabular-nums text-ink-secondary">
                  {formatDate(row.createdAt || row.paidAt, true) || '—'}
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
                    setSelectedPayment(row);
                  }}
                  className="btn btn-sm btn-secondary"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Details
                </button>
              ),
            },
          ]}
          data={payments}
          loading={loading}
          searchPlaceholder="Search payments by reference, institute, or status..."
          onRowClick={(row) => setSelectedPayment(row)}
          emptyTitle="No payment records found"
        />
      )}

      {activeTab === 'trials' && (
        <DataTable
          columns={[
            {
              key: 'instituteName',
              label: 'Institute',
              sortable: true,
              render: (row) => (
                <EntityCell
                  name={row.instituteName || row.instituteId}
                  id={row.instituteId || row.id}
                />
              ),
            },
            {
              key: 'planName',
              label: 'Trial Tier / Batch',
              render: (row) => (
                <div className="text-xs">
                  <span className="text-sm font-medium text-ink">{row.planName || row.planId || 'Standard'}</span>
                  {(row.batchName || row.batch) && (
                    <p className="text-ink-muted">{row.batchName || row.batch}</p>
                  )}
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              render: (row) => <StatusBadge status={row.status || 'trial'} />,
            },
            {
              key: 'expiresAt',
              label: 'Ends On',
              sortable: true,
              render: (row) => (
                <span className="font-mono text-xs tabular-nums text-ink-secondary">
                  {formatDate(
                    row.expiresAt ||
                      row.trialEndsAt ||
                      row.endAt ||
                      row.validUntil ||
                      row.trialEndDate ||
                      row.endDate
                  ) || '—'}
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
                    setSelectedTrial(row);
                  }}
                  className="btn btn-sm btn-secondary"
                >
                  Details
                </button>
              ),
            },
          ]}
          data={filteredTrials}
          loading={loading}
          searchPlaceholder="Search active trials..."
          onRowClick={(row) => setSelectedTrial(row)}
          emptyTitle="No trials found"
          emptyDescription={trialFilter === 'ongoing' ? 'No ongoing trials' : 'No completed/expired trials'}
        />
      )}
    </div>
  );
}
