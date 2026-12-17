import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Edit3,
  Users,
  Bell,
  Smartphone,
  Calendar,
  Megaphone,
  AlertTriangle,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import DataTable, { StatusBadge } from '../components/DataTable';
import { ConfirmDialog } from '../components/Modal';
import { hasPermission } from '../utils/rbac';
import { formatDate, formatNumber } from '../utils/format';

const EMPTY_FORM = {
  title: '',
  message: '',
  severity: 'info',
  channel: 'in_app',
  audienceType: 'all',
  targetPlanId: '',
  targetInstituteIds: [],
  sendMode: 'immediate',
  startsAt: '',
  endsAt: '',
  actionUrl: '',
  resendPush: false,
};

export default function AnnouncementsView({ user, csrfToken, onNotify }) {
  const [announcements, setAnnouncements] = useState([]);
  const [institutes, setInstitutes] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  const [composing, setComposing] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [previewResult, setPreviewResult] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [queueProgress, setQueueProgress] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const canManage = hasPermission(user, 'announcements.manage');

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [annRes, instRes, planRes] = await Promise.all([
        fetch('/api/announcements', { credentials: 'same-origin' }),
        fetch('/api/institutes', { credentials: 'same-origin' }).catch(() => null),
        fetch('/api/plans', { credentials: 'same-origin' }).catch(() => null),
      ]);
      const annJson = await annRes.json();
      if (!annRes.ok || annJson.success === false) {
        throw new Error(annJson.error || 'Failed to load announcements');
      }
      setAnnouncements(Array.isArray(annJson.announcements) ? annJson.announcements : []);
      if (instRes?.ok) {
        const ij = await instRes.json();
        setInstitutes(Array.isArray(ij.institutes) ? ij.institutes : []);
      }
      if (planRes?.ok) {
        const pj = await planRes.json();
        setPlans(Array.isArray(pj.plans) ? pj.plans : []);
      }
    } catch (err) {
      onNotify?.(err.message || 'Unable to load announcements', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const buildPayload = () => ({
    id: editingId || undefined,
    title: form.title.trim(),
    message: form.message.trim(),
    body: form.message.trim(),
    type: 'announcement',
    priority: form.severity === 'critical' ? 'high' : 'normal',
    severity: form.severity,
    channel: form.channel,
    deliveryChannel: form.channel,
    targetType: form.audienceType,
    audienceType: form.audienceType,
    targetPlanId: form.audienceType === 'plan' ? form.targetPlanId : undefined,
    targetPlanIds:
      form.audienceType === 'plan' && form.targetPlanId ? [form.targetPlanId] : undefined,
    targetInstituteIds: form.audienceType === 'selected' ? form.targetInstituteIds : undefined,
    sendMode: form.sendMode,
    startsAt: form.sendMode === 'scheduled' && form.startsAt ? new Date(form.startsAt).toISOString() : undefined,
    endsAt: form.sendMode === 'scheduled' && form.endsAt ? new Date(form.endsAt).toISOString() : undefined,
    actionUrl: form.actionUrl.trim() || undefined,
    resendPush: Boolean(form.resendPush),
    _csrf: csrfToken,
  });

  const drainAnnouncementQueue = useCallback(
    async (annId) => {
      if (!annId) return;
      let latestQueue = null;
      let latestAnn = null;
      let prevSignature = '';
      let stalledSteps = 0;
      setQueueProgress({ announcementId: annId, delivered: 0, totalDevices: 0, remaining: null });
      try {
        for (let step = 0; step < 500; step++) {
          const res = await fetch(
            `/api/announcements/${encodeURIComponent(annId)}/process-queue`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'x-csrf-token': csrfToken || '',
              },
              credentials: 'same-origin',
              body: JSON.stringify({ _csrf: csrfToken }),
            }
          );
          const data = await res.json();
          if (!res.ok || data.success === false) {
            throw new Error(data.error || 'Queue batch processing failed');
          }
          latestQueue = data.queue || null;
          latestAnn = data.announcement || null;
          if (latestQueue) {
            setQueueProgress({
              announcementId: annId,
              delivered: latestQueue.delivered ?? 0,
              totalDevices: latestQueue.totalDevices ?? 0,
              remainingInstitutes: latestQueue.remainingInstitutes ?? 0,
              remainingTokens: latestQueue.remainingTokens ?? 0,
            });
            const sig = [
              latestQueue.delivered ?? 0,
              latestQueue.failed ?? 0,
              latestQueue.resolvedInstitutes ?? 0,
              latestQueue.remainingInstitutes ?? 0,
              latestQueue.remainingTokens ?? 0,
              latestQueue.retryTokens ?? 0,
            ].join(':');
            if (sig === prevSignature) {
              stalledSteps += 1;
              if (stalledSteps >= 2) {
                onNotify?.(
                  'Push queue paused because batch processing made no progress. Remaining deliveries will retry via background cron.',
                  'warning'
                );
                break;
              }
            } else {
              stalledSteps = 0;
              prevSignature = sig;
            }
          }
          if (!latestQueue || latestQueue.done) break;
        }
        if (latestAnn && stalledSteps < 2) {
          if (latestAnn.pushStatus === 'failed' || latestAnn.pushStatus === 'skipped') {
            onNotify?.(
              `Push ${latestAnn.pushStatus}: ${latestAnn.lastPushError || 'No FCM tokens'}`,
              'error'
            );
          } else {
            onNotify?.(
              `Push ${latestAnn.pushStatus} (${latestAnn.pushDelivered ?? 0}/${latestAnn.pushDeviceCount ?? 0} devices)`,
              'success'
            );
          }
        }
        await fetchData();
      } catch (err) {
        onNotify?.(err.message || 'Unable to process push queue', 'error');
      } finally {
        setQueueProgress(null);
      }
    },
    [csrfToken, fetchData, onNotify]
  );

  const handlePreviewAudience = async () => {
    setPreviewLoading(true);
    try {
      const res = await fetch('/api/announcements/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          ...buildPayload(),
          status: form.sendMode === 'scheduled' ? 'scheduled' : 'published',
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Audience preview failed');
      }
      setPreviewResult(data.preview || data);
    } catch (err) {
      onNotify?.(err.message || 'Unable to preview audience', 'error');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePublish = async (event) => {
    event.preventDefault();
    // Client-side validations
    if (!form.title.trim() || !form.message.trim()) {
      onNotify?.('Title and message body are required.', 'warning');
      return;
    }
    if (form.title.trim().length > 200) {
      onNotify?.('Title must be 200 characters or less.', 'warning');
      return;
    }
    if (form.message.trim().length > 5000) {
      onNotify?.('Message body must be 5000 characters or less.', 'warning');
      return;
    }
    if (form.audienceType === 'plan' && !form.targetPlanId) {
      onNotify?.('Select a target plan for plan-specific announcements.', 'warning');
      return;
    }
    if (form.audienceType === 'selected' && form.targetInstituteIds.length === 0) {
      onNotify?.('Select at least one institute for targeted announcements.', 'warning');
      return;
    }
    if (form.sendMode === 'scheduled' && !form.startsAt) {
      onNotify?.('Choose a start date and time for scheduled announcements.', 'warning');
      return;
    }
    if (form.sendMode === 'scheduled' && form.endsAt && new Date(form.endsAt) <= new Date(form.startsAt)) {
      onNotify?.('End date must be after start date.', 'warning');
      return;
    }
    if (form.actionUrl && !/^https?:\/\//.test(form.actionUrl.trim())) {
      onNotify?.('Action URL must be a valid HTTP/HTTPS URL.', 'warning');
      return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/announcements', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          ...buildPayload(),
          status: form.sendMode === 'scheduled' ? 'scheduled' : 'published',
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to publish announcement');
      }
      const ann = data.announcement || {};
      const queue = data.queue || null;
      const isQueued =
        ann.pushStatus === 'queued' ||
        ann.pushStatus === 'sending' ||
        (queue && !queue.done);

      setForm(EMPTY_FORM);
      setPreviewResult(null);
      setEditingId(null);
      setComposing(false);

      if (isQueued && ann.id) {
        onNotify?.(
          `Announcement published & queued for ${ann.pushRecipients ?? queue?.totalRecipients ?? 0} institutes. Sending batches...`,
          'info'
        );
        await fetchData();
        await drainAnnouncementQueue(ann.id);
      } else {
        if (ann.pushStatus === 'failed' || ann.pushStatus === 'skipped') {
          onNotify?.(
            `Published, but push ${ann.pushStatus}: ${ann.lastPushError || 'No FCM tokens'}`,
            'error'
          );
        } else if (ann.pushStatus === 'sent' || ann.pushStatus === 'partial') {
          onNotify?.(
            `Published & push ${ann.pushStatus} (${ann.pushDelivered ?? 0}/${ann.pushDeviceCount ?? 0} devices)`,
            'success'
          );
        } else {
          onNotify?.(
            form.sendMode === 'scheduled'
              ? 'Announcement scheduled successfully'
              : 'Announcement published',
            'success'
          );
        }
        await fetchData();
      }
    } catch (err) {
      onNotify?.(err.message || 'Unable to send announcement', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSending(true);
    try {
      const res = await fetch(`/api/announcements/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ _csrf: csrfToken }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Delete failed');
      }
      onNotify?.('Announcement deleted', 'success');
      setDeleteTarget(null);
      await fetchData();
    } catch (err) {
      onNotify?.(err.message || 'Unable to delete announcement', 'error');
    } finally {
      setSending(false);
    }
  };

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return announcements;
    return announcements.filter(
      (a) => String(a.status || 'published').toLowerCase() === statusFilter
    );
  }, [announcements, statusFilter]);

  const activeCount = announcements.filter((a) =>
    ['active', 'published'].includes(String(a.status || 'published').toLowerCase())
  ).length;
  const scheduledCount = announcements.filter(
    (a) => String(a.status || '').toLowerCase() === 'scheduled'
  ).length;

  // ==================== COMPOSER VIEW ====================
  if (composing) {
    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Announcements"
          onBack={() => {
            setComposing(false);
            setEditingId(null);
            setForm(EMPTY_FORM);
            setPreviewResult(null);
          }}
          title="Compose Announcement"
          description="Broadcast targeted in-app notices and Android FCM push notifications."
          actions={
            <>
              <button
                type="button"
                onClick={handlePreviewAudience}
                disabled={previewLoading}
                className="btn btn-md btn-secondary"
              >
                <Users className="w-4 h-4" />
                {previewLoading ? 'Calculating...' : 'Preview Audience'}
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={handlePublish}
                className="btn btn-md btn-primary"
              >
                <Send className="w-4 h-4" />
                {sending
                  ? 'Sending...'
                  : form.sendMode === 'scheduled'
                  ? 'Schedule Broadcast'
                  : 'Publish Now'}
              </button>
            </>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Composer Form */}
          <form onSubmit={handlePublish} className="lg:col-span-7 space-y-5">
            <section className="panel p-5 space-y-4">
              <div>
                <label className="field-label">Headline *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Scheduled Billing Update"
                  className="field-input"
                />
              </div>

              <div>
                <label className="field-label">Message Body *</label>
                <textarea
                  rows={4}
                  required
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  placeholder="Write a clear, actionable announcement for institute administrators..."
                  className="field-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="field-label">Delivery Channel</label>
                  <div className="segmented-track w-full grid grid-cols-3">
                    {[
                      { id: 'in_app', label: 'In-App' },
                      { id: 'fcm', label: 'Push' },
                      { id: 'both', label: 'Both' },
                    ].map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, channel: ch.id }))}
                        className={`segmented-item text-center ${
                          form.channel === ch.id ? 'segmented-item-active' : 'segmented-item-idle'
                        }`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="field-label">Severity Tone</label>
                  <select
                    value={form.severity}
                    onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
                    className="field-select w-full"
                  >
                    <option value="info">Information</option>
                    <option value="warning">Warning / Reminder</option>
                    <option value="critical">Urgent Alert</option>
                  </select>
                </div>
              </div>

              {/* Audience Targeting */}
              <div className="pt-3 border-t border-line space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="field-label">Target Audience</label>
                    <select
                      value={form.audienceType}
                      onChange={(e) => setForm((f) => ({ ...f, audienceType: e.target.value }))}
                      className="field-select w-full"
                    >
                      <option value="all">All Institutes</option>
                      <option value="active">Active Subscribers</option>
                      <option value="trial">Trial Institutes</option>
                      <option value="expiring_soon">Expiring Soon</option>
                      <option value="plan">Specific Plan Tier</option>
                      <option value="selected">Selected Institutes</option>
                    </select>
                  </div>

                  {form.audienceType === 'plan' && (
                    <div>
                      <label className="field-label">Target Plan</label>
                      <select
                        value={form.targetPlanId}
                        onChange={(e) => setForm((f) => ({ ...f, targetPlanId: e.target.value }))}
                        className="field-select w-full"
                      >
                        <option value="">Select plan...</option>
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {form.audienceType === 'selected' && (
                  <div>
                    <label className="field-label">
                      Select Institutes ({form.targetInstituteIds.length} chosen)
                    </label>
                    <div className="max-h-40 overflow-y-auto rounded-lg border border-line bg-elevated divide-y divide-line">
                      {institutes.map((inst) => {
                        const checked = form.targetInstituteIds.includes(inst.id);
                        return (
                          <label
                            key={inst.id}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs text-ink cursor-pointer hover:bg-hover"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setForm((f) => ({
                                  ...f,
                                  targetInstituteIds: checked
                                    ? f.targetInstituteIds.filter((id) => id !== inst.id)
                                    : [...f.targetInstituteIds, inst.id],
                                }))
                              }
                              className="rounded accent-brand"
                            />
                            <span className="truncate flex-1">{inst.name || inst.id}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Delivery Schedule */}
              <div className="pt-3 border-t border-line space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <label className="field-label mb-0">Delivery Timing</label>
                  <div className="segmented-track">
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, sendMode: 'immediate' }))}
                      className={`segmented-item ${
                        form.sendMode === 'immediate' ? 'segmented-item-active' : 'segmented-item-idle'
                      }`}
                    >
                      Send Immediately
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, sendMode: 'scheduled' }))}
                      className={`segmented-item ${
                        form.sendMode === 'scheduled' ? 'segmented-item-active' : 'segmented-item-idle'
                      }`}
                    >
                      Schedule Window
                    </button>
                  </div>
                </div>

                {form.sendMode === 'scheduled' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="field-label">Starts At *</label>
                      <input
                        type="datetime-local"
                        required
                        value={form.startsAt}
                        onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
                        className="field-input font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="field-label">Ends At (optional)</label>
                      <input
                        type="datetime-local"
                        value={form.endsAt}
                        onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
                        className="field-input font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                {editingId && (form.channel === 'fcm' || form.channel === 'both') && (
                  <label className="flex items-center gap-2 pt-1 text-xs text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.resendPush)}
                      onChange={(e) => setForm((f) => ({ ...f, resendPush: e.target.checked }))}
                      className="rounded accent-brand"
                    />
                    <span>Re-send FCM push notifications on save</span>
                  </label>
                )}
              </div>
            </section>
          </form>

          {/* Right: Live Previews & Audience Estimate */}
          <div className="lg:col-span-5 space-y-5">
            {previewResult && (
              <section className="panel p-5 space-y-2 border-brand/30">
                <p className="text-xs font-semibold uppercase tracking-wider text-brand">
                  Audience Estimate
                </p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-lg bg-elevated border border-line">
                    <p className="text-[11px] text-ink-muted">Institutes</p>
                    <p className="text-xl font-display font-semibold tabular-nums text-ink">
                      {formatNumber(
                        previewResult.instituteCount ??
                          previewResult.estimatedCount ??
                          previewResult.matchedInstitutes ??
                          0
                      )}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-elevated border border-line">
                    <p className="text-[11px] text-ink-muted">Push Tokens</p>
                    <p className="text-xl font-display font-semibold tabular-nums text-ink">
                      {formatNumber(previewResult.tokenCount ?? previewResult.pushTargets ?? 0)}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* In-App Preview */}
            {(form.channel === 'in_app' || form.channel === 'both') && (
              <section className="panel p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  <Bell className="w-3.5 h-3.5" />
                  <span>In-App Notice Preview</span>
                </div>
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {form.title || 'Announcement headline'}
                    </p>
                    <StatusBadge
                      status={
                        form.severity === 'critical'
                          ? 'error'
                          : form.severity === 'warning'
                          ? 'warning'
                          : 'info'
                      }
                      label={form.severity}
                    />
                  </div>
                  <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-wrap">
                    {form.message || 'Your message body will appear here inside the app.'}
                  </p>
                </div>
              </section>
            )}

            {/* Android Push Preview */}
            {(form.channel === 'fcm' || form.channel === 'both') && (
              <section className="panel p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Android Push Preview</span>
                </div>
                <div className="p-3.5 rounded-xl bg-elevated border border-line flex items-start gap-3">
                  <img
                    src="/public/images/app_icon.png"
                    alt="RyuBreed"
                    className="w-8 h-8 rounded-lg border border-line shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-ink-muted">
                        RyuBreed Academia · now
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-ink mt-0.5 truncate">
                      {form.title || 'Notification title'}
                    </p>
                    <p className="text-xs text-ink-secondary line-clamp-2 mt-0.5">
                      {form.message || 'Push notification body preview'}
                    </p>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== LIST VIEW ====================
  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Broadcast in-app notices and FCM push notifications to targeted institutes."
        actions={
          <>
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              className="btn btn-md btn-secondary"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                  setPreviewResult(null);
                  setComposing(true);
                }}
                className="btn btn-md btn-primary"
              >
                <Plus className="w-4 h-4" />
                New Announcement
              </button>
            )}
          </>
        }
      />

      {queueProgress && (
        <div className="panel px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-brand/40">
          <div className="text-xs text-ink flex items-center gap-2">
            <span className="font-semibold text-brand">Processing Push Queue:</span>{' '}
            {formatNumber(queueProgress.delivered)} / {formatNumber(queueProgress.totalDevices)} devices sent
            {queueProgress.remainingInstitutes > 0
              ? ` · ${formatNumber(queueProgress.remainingInstitutes)} institutes queued`
              : ''}
            {queueProgress.remainingTokens > 0
              ? ` · ${formatNumber(queueProgress.remainingTokens)} tokens pending`
              : ''}
            {queueProgress.retryTokens > 0
              ? ` · ${formatNumber(queueProgress.retryTokens)} retrying`
              : ''}
          </div>
          <div className="flex items-center gap-3">
            {queueProgress.lastError && (
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(queueProgress.lastError)}
                className="btn btn-xs btn-ghost text-danger hover:text-danger-hover"
                title="Copy error to clipboard"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Error
              </button>
            )}
            <RefreshCw className="w-4 h-4 text-brand animate-spin shrink-0" />
          </div>
          {queueProgress.lastError && (
            <div className="w-full sm:hidden">
              <div className="panel p-3 text-[11px] text-danger bg-danger/5 border-danger/20 rounded font-mono break-all select-all" role="alert">
                {queueProgress.lastError}
              </div>
            </div>
          )}
          {queueProgress.lastError && !queueProgress.lastError.includes('queued') && (
            <div className="hidden sm:block w-72">
              <div className="panel p-3 text-[11px] text-danger bg-danger/5 border-danger/20 rounded font-mono break-all select-all" role="alert">
                {queueProgress.lastError}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard
          label="Total Broadcasts"
          value={formatNumber(announcements.length)}
          icon={Megaphone}
          loading={loading}
        />
        <MetricCard label="Active / Sent" value={formatNumber(activeCount)} tone="ok" loading={loading} />
        <MetricCard
          label="Scheduled"
          value={formatNumber(scheduledCount)}
          icon={Calendar}
          tone="brand"
          loading={loading}
        />
      </div>

      <DataTable
        columns={[
          {
            key: 'title',
            label: 'Announcement',
            sortable: true,
            render: (row) => (
              <div className="min-w-0 max-w-md">
                <p className="text-sm font-medium text-ink truncate">{row.title}</p>
                <p className="text-xs text-ink-secondary line-clamp-1 mt-0.5">
                  {row.message || row.body}
                </p>
              </div>
            ),
          },
          {
            key: 'audienceType',
            label: 'Audience & Channel',
            render: (row) => (
              <div className="text-xs text-ink-secondary">
                <span className="capitalize font-medium text-ink">
                  {String(row.targetType || row.audienceType || 'all').replace(/_/g, ' ')}
                </span>
                <span className="text-ink-muted">
                  {' '}
                  · {String(row.deliveryChannel || row.channel || 'in_app').replace(/_/g, ' ')}
                </span>
                {row.lastPushError ? (
                  <p className="text-[11px] text-danger mt-0.5 truncate max-w-xs" title={row.lastPushError}>
                    {row.lastPushError}
                  </p>
                ) : null}
              </div>
            ),
          },
          {
            key: 'pushStats',
            label: 'Push Delivery',
            render: (row) => {
              const st = row.pushStatus;
              if (!st || st === 'not_requested') {
                return <span className="text-xs text-ink-muted">—</span>;
              }
              const delivered = row.pushDelivered ?? 0;
              const total = row.pushDeviceCount ?? 0;
              const failed = row.pushFailed ?? 0;
              const isError = st === 'failed' || (st === 'partial' && failed > 0);
              return (
                <div className="text-xs text-ink-secondary font-mono tabular-nums">
                  <span className={`capitalize ${isError ? 'text-danger' : ''}`}>{st}</span>
                  {total > 0 || delivered > 0 ? (
                    <span className="text-ink-muted">
                      {' '}
                      · {formatNumber(delivered)}/{formatNumber(total)}
                      {failed > 0 ? ` (${formatNumber(failed)} failed)` : ''}
                    </span>
                  ) : null}
                  {isError && row.lastPushError && (
                    <div className="mt-1">
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(row.lastPushError)}
                        className="btn btn-xs btn-ghost text-danger hover:text-danger-hover underline"
                        title="Copy error to clipboard"
                      >
                        <AlertTriangle className="w-3 h-3 inline" />
                        View Error
                      </button>
                      <div className="panel p-2 mt-1 text-[10px] text-danger bg-danger/5 border-danger/20 rounded font-mono break-all select-all" role="alert">
                        {row.lastPushError}
                      </div>
                    </div>
                  )}
                </div>
              );
            },
          },
          {
            key: 'status',
            label: 'Status',
            sortable: true,
            render: (row) => <StatusBadge status={row.status || 'published'} />,
          },
          {
            key: 'createdAt',
            label: 'Schedule / Sent',
            sortable: true,
            render: (row) => (
              <span className="font-mono text-xs tabular-nums text-ink-secondary">
                {formatDate(row.startsAt || row.createdAt, true) || '—'}
              </span>
            ),
          },
          {
            key: 'actions',
            label: '',
            align: 'right',
            render: (row) =>
              canManage ? (
                <div className="inline-flex items-center gap-1">
                  {(row.pushStatus === 'queued' ||
                    row.pushStatus === 'sending' ||
                    row.pushStatus === 'pending') && (
                    <button
                      type="button"
                      disabled={Boolean(queueProgress)}
                      onClick={() => drainAnnouncementQueue(row.id)}
                      aria-label="Process push queue"
                      title="Process queued push notifications now"
                      className="btn btn-sm btn-ghost text-brand px-2"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(row.id || null);
                      setForm({
                        ...EMPTY_FORM,
                        title: row.title || '',
                        message: row.message || '',
                        severity:
                          row.priority === 'high'
                            ? 'critical'
                            : row.type === 'subscription_reminder'
                            ? 'warning'
                            : 'info',
                        channel: row.deliveryChannel || row.channel || 'both',
                        audienceType: row.audienceType || row.targetType || 'all',
                        targetPlanId:
                          (Array.isArray(row.targetPlanIds) && row.targetPlanIds[0]) ||
                          row.targetPlanId ||
                          '',
                        targetInstituteIds: Array.isArray(row.targetInstituteIds) ? row.targetInstituteIds : [],
                        sendMode: row.status === 'scheduled' ? 'scheduled' : 'immediate',
                        startsAt: row.startsAt ? String(row.startsAt).slice(0, 16) : '',
                        endsAt: row.endsAt ? String(row.endsAt).slice(0, 16) : '',
                        actionUrl: row.actionUrl || '',
                        resendPush: false,
                      });
                      setComposing(true);
                    }}
                    aria-label="Edit announcement"
                    className="btn btn-sm btn-ghost px-2"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(row)}
                    aria-label="Delete announcement"
                    className="btn btn-sm btn-ghost text-danger px-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : null,
          },
        ]}
        data={filtered}
        loading={loading}
        searchPlaceholder="Search announcements by headline or message..."
        toolbarLeft={
          <div className="segmented-track">
            {['all', 'published', 'scheduled', 'expired'].map((st) => (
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
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Announcement"
        message={`Delete "${deleteTarget?.title}"? It will immediately be removed from client apps.`}
        confirmLabel="Delete"
        variant="danger"
        loading={sending}
      />
    </div>
  );
}