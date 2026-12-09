import React, { useMemo, useState } from 'react';
import DataTable, { StatusBadge } from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { isSuperAdmin } from '../utils/rbac.js';
import { formatDateTime } from '../utils/format.js';
import {
  ArrowLeft,
  Plus,
  Check,
  AlertTriangle,
  Users,
  Trash2,
  Send,
  Bell,
  Smartphone,
  Monitor,
  Clock3,
  RotateCw,
  Calendar,
} from 'lucide-react';

const TARGET_LABELS = {
  all: 'All Institutes / Users',
  selected: 'Selected Institutes / Users',
  plan: 'By Subscription Plan(s)',
  trial: 'Trial Users',
  active: 'Active Subscribers',
  expiring_soon: 'Subscriptions Expiring Soon',
  expired_or_revoked: 'Expired / Cancelled / Revoked',
};

const DELIVERY_OPTIONS = [
  { value: 'in_app', label: 'In-app', icon: Monitor, hint: 'Banner inside the Flutter app only.' },
  { value: 'fcm', label: 'Push (FCM)', icon: Smartphone, hint: 'Android push notification to registered devices.' },
  { value: 'both', label: 'In-app + Push', icon: Send, hint: 'In-app banner plus Android push notification.' },
];

const DELIVERY_LABELS = {
  in_app: 'In-app',
  fcm: 'FCM push',
  both: 'In-app + push',
};

const PUSH_TONES = {
  sent: 'success',
  partial: 'warning',
  failed: 'danger',
  pending: 'info',
  sending: 'info',
  skipped: 'neutral',
  not_requested: 'neutral',
};

function pushLabel(status) {
  if (!status || status === 'not_requested') return 'No push';
  return status.replace('_', ' ');
}

function windowLabel(ann) {
  if (!ann.startsAt && !ann.endsAt) return 'Always active';
  if (ann.startsAt && ann.endsAt) {
    return `${formatDateTime(ann.startsAt)} → ${formatDateTime(ann.endsAt)}`;
  }
  if (ann.startsAt) return `From ${formatDateTime(ann.startsAt)}`;
  return `Until ${formatDateTime(ann.endsAt)}`;
}

const SEND_MODES = {
  immediate: 'Send Immediately (FCM)',
  scheduled: 'Schedule (Start/End)',
};

function sendModeLabel(mode) {
  return SEND_MODES[mode] || 'Send Immediately (FCM)';
}

function isScheduledMode(ann) {
  return ann.status === 'scheduled' || !!(ann.startsAt || ann.endsAt);
}

function isImmediateMode(ann) {
  return ann.status === 'published' && !ann.startsAt && !ann.endsAt;
}

export default function AnnouncementsView({
  announcements = [],
  institutes = [],
  plans = [],
  csrfToken = '',
  user = null,
  onAction,
  loading,
  error,
  successMsg,
}) {
  const canPublish = isSuperAdmin(user);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState('announcement');
  const [priority, setPriority] = useState('normal');
  const [targetType, setTargetType] = useState('all');
  const [targetInstituteIds, setTargetInstituteIds] = useState([]);
  const [targetPlanIds, setTargetPlanIds] = useState([]);
  const [expiringWithinDays, setExpiringWithinDays] = useState(7);
  const [deliveryChannel, setDeliveryChannel] = useState('both');
  const [status, setStatus] = useState('draft');
  const [isActive, setIsActive] = useState(true);
  const [dismissible, setDismissible] = useState(true);
  const [sendMode, setSendMode] = useState('immediate');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [resendPush, setResendPush] = useState(false);
  const [audiencePreview, setAudiencePreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    return announcements.filter((a) => {
      if (statusFilter === 'all') return true;
      return a.status === statusFilter;
    });
  }, [announcements, statusFilter]);

  const summary = useMemo(() => {
    const live = announcements.filter((a) => a.status === 'published' && a.isActive !== false).length;
    const pushEnabled = announcements.filter(
      (a) => a.deliveryChannel === 'fcm' || a.deliveryChannel === 'both'
    ).length;
    const scheduled = announcements.filter((a) => a.status === 'scheduled').length;
    return { live, pushEnabled, scheduled };
  }, [announcements]);

  const instById = useMemo(() => {
    const map = new Map();
    for (const inst of institutes) {
      const id = inst.instituteId || inst.id || inst._id;
      if (id) map.set(String(id), inst);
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

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setMessage('');
    setType('announcement');
    setPriority('normal');
    setTargetType('all');
    setTargetInstituteIds([]);
    setTargetPlanIds([]);
    setExpiringWithinDays(7);
    setDeliveryChannel('both');
    setSendMode('immediate');
    setStatus('draft');
    setIsActive(true);
    setDismissible(true);
    setStartsAt('');
    setEndsAt('');
    setResendPush(false);
    setAudiencePreview(null);
    setLocalError(null);
    setDialogOpen(true);
  };

  const openEdit = (ann) => {
    setEditing(ann);
    setTitle(ann.title || '');
    setMessage(ann.message || '');
    setType(ann.type || 'announcement');
    setPriority(ann.priority || 'normal');
    setTargetType(ann.targetType || 'all');
    setTargetInstituteIds(Array.isArray(ann.targetInstituteIds) ? ann.targetInstituteIds : []);
    setTargetPlanIds(Array.isArray(ann.targetPlanIds) ? ann.targetPlanIds : []);
    setExpiringWithinDays(ann.expiringWithinDays || 7);
    setDeliveryChannel(ann.deliveryChannel || 'in_app');
    
    // NEW: Set send mode based on announcement state
    if (isImmediateMode(ann)) {
      setSendMode('immediate');
      setStatus('published');
    } else if (isScheduledMode(ann)) {
      setSendMode('scheduled');
      setStatus('scheduled');
    } else {
      setSendMode('immediate');
      setStatus('draft');
    }
    
    setStartsAt(ann.startsAt ? ann.startsAt.slice(0, 16) : '');
    setEndsAt(ann.endsAt ? ann.endsAt.slice(0, 16) : '');
    setDismissible(ann.dismissible !== false);
    setResendPush(false);
    setAudiencePreview(null);
    setLocalError(null);
    setDialogOpen(true);
  };

  const toggleSelection = (list, setList, value) => {
    setAudiencePreview(null);
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handlePreviewAudience = async () => {
    setLocalError(null);
    setPreviewLoading(true);
    try {
      const res = await fetch('/api/announcements/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          targetType,
          targetInstituteIds: targetType === 'selected' ? targetInstituteIds : [],
          targetPlanIds: targetType === 'plan' ? targetPlanIds : [],
          expiringWithinDays,
          deliveryChannel,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not preview audience.');
      }
      setAudiencePreview(json);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!editing?.id || !canPublish) return;
    if (!window.confirm(`Delete announcement "${editing.title}"? This action is audited.`)) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      await onAction(`/api/announcements/${encodeURIComponent(editing.id)}`, {}, 'DELETE');
      setDialogOpen(false);
    } catch (err) {
      setLocalError(err.message || 'Failed to delete announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!canPublish) return;
    setLocalError(null);

    if (!title.trim() || !message.trim()) {
      setLocalError('Title and message are required.');
      return;
    }
    if (targetType === 'selected' && targetInstituteIds.length === 0) {
      setLocalError('Select at least one target institute.');
      return;
    }
    if (sendMode === 'scheduled' && !startsAt) {
      setLocalError('Choose a start time for scheduled announcements.');
      return;
    }
    if (targetType === 'plan' && targetPlanIds.length === 0) {
      setLocalError('Select at least one subscription plan.');
      return;
    }
    if (targetType === 'expiring_soon') {
      const days = Number(expiringWithinDays);
      if (!Number.isFinite(days) || days < 1 || days > 90) {
        setLocalError('Expiring window must be between 1 and 90 days.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await onAction('/api/announcements', {
        ...(editing?.id ? { id: editing.id } : {}),
        title: title.trim(),
        message: message.trim(),
        type,
        priority,
        targetType,
        targetInstituteIds: targetType === 'selected' ? targetInstituteIds : [],
        targetPlanIds: targetType === 'plan' ? targetPlanIds : [],
        expiringWithinDays: Number(expiringWithinDays) || 7,
        deliveryChannel,
        status,
        isActive,
        dismissible,
        resendPush,
        sendMode,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
      });
      setDialogOpen(false);
    } catch (err) {
      setLocalError(err.message || 'Failed to save announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    {
      key: 'title',
      label: 'Announcement',
      sortable: true,
      render: (a) => (
        <div className="min-w-0">
          <div className="font-medium text-zinc-200 truncate max-w-[18rem]">{a.title}</div>
          <div className="text-[11px] text-zinc-400 truncate max-w-[18rem]">{a.message}</div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (a) => {
        const statusValue = a.isActive === false ? 'inactive' : (a.status || 'draft');
        return <StatusBadge status={statusValue}>{statusValue}</StatusBadge>;
      },
    },
    {
      key: 'type',
      label: 'Type',
      sortable: true,
      render: (a) => <span className="text-[11px] text-zinc-300 capitalize">{a.type}</span>,
    },
    {
      key: 'priority',
      label: 'Priority',
      sortable: true,
      render: (a) => <span className="capitalize text-zinc-300">{a.priority}</span>,
    },
    {
      key: 'targetType',
      label: 'Audience',
      sortable: true,
      sortValue: (a) => TARGET_LABELS[a.targetType] || a.targetType || '',
      render: (a) => {
        if (a.targetType === 'selected') {
          const ids = a.targetInstituteIds || [];
          const names = ids.map((id) => instById.get(String(id))?.name).filter(Boolean);
          return (
            <div className="min-w-0 max-w-[16rem]">
              <div className="text-zinc-200">
                {ids.length} institute{ids.length === 1 ? '' : 's'}
              </div>
              {names.length > 0 && (
                <div className="text-[11px] text-zinc-400 truncate">
                  {names.slice(0, 2).join(', ')}
                  {names.length > 2 ? ` +${names.length - 2} more` : ''}
                </div>
              )}
            </div>
          );
        }
        if (a.targetType === 'plan') {
          const ids = a.targetPlanIds || [];
          const labels = ids.map((id) => planNameById.get(String(id).toLowerCase()) || id);
          return (
            <div className="min-w-0 max-w-[16rem] text-[11px] text-zinc-300 truncate">
              {labels.join(', ') || 'No plans selected'}
            </div>
          );
        }
        if (a.targetType === 'expiring_soon') {
          return (
            <span className="text-[11px] text-zinc-300">
              Expiring within {a.expiringWithinDays || 7} days
            </span>
          );
        }
        return <span className="text-[11px] text-zinc-300">{TARGET_LABELS[a.targetType] || 'All institutes'}</span>;
      },
    },
    {
      key: 'deliveryChannel',
      label: 'Delivery',
      sortable: true,
      render: (a) => (
        <div className="flex flex-col gap-1">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-300">
            {a.deliveryChannel === 'fcm' || a.deliveryChannel === 'both' ? (
              <Smartphone size={11} className="text-indigo-400" />
            ) : (
              <Monitor size={11} className="text-zinc-500" />
            )}
            {DELIVERY_LABELS[a.deliveryChannel] || 'In-app'}
          </span>
          {(a.deliveryChannel === 'fcm' || a.deliveryChannel === 'both') && (
            <StatusBadge status={a.pushStatus} tone={PUSH_TONES[a.pushStatus] || 'neutral'}>
              {pushLabel(a.pushStatus)}
            </StatusBadge>
          )}
        </div>
      ),
    },
    {
      key: 'startsAt',
      label: 'Schedule',
      sortable: true,
      sortValue: (a) => a.startsAt || a.createdAt || '',
      render: (a) => {
        // Show the send mode indicator
        const mode = a.sendMode || 'immediate';
        const modeLabel = sendModeLabel(mode);
        
        if (isScheduledMode(a) && a.startsAt) {
          return (
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 whitespace-nowrap">
              <Calendar size={11} className="text-zinc-600" />
              {formatDateTime(a.startsAt)} → {formatDateTime(a.endsAt || a.createdAt)}
              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 whitespace-nowrap">
                <Calendar size={11} className="text-zinc-600" />
                {modeLabel}
              </span>
            </span>
          );
        }
        if (isImmediateMode(a)) {
          return (
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 whitespace-nowrap">
              <Smartphone size={11} className="text-indigo-400" />
              {modeLabel}
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 whitespace-nowrap">
            <Calendar size={11} className="text-zinc-600" />
            {modeLabel}
          </span>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (a) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openEdit(a);
          }}
          className="px-2.5 py-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60"
        >
          {canPublish ? 'Edit' : 'View'}
        </button>
      ),
    },
  ];

  const pushSelected = deliveryChannel === 'fcm' || deliveryChannel === 'both';
  const hasPushHistory = ['sent', 'partial', 'failed', 'skipped'].includes(editing?.pushStatus);
  const saveLabel = submitting
    ? 'Saving...'
    : status === 'published' && pushSelected
    ? 'Save & Send Push'
    : 'Save Announcement';

  return (
    <div className="space-y-5 max-w-7xl">
      {!dialogOpen && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div>
              <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Announcements</h1>
              <p className="text-xs text-zinc-400 mt-1 max-w-2xl leading-relaxed">
                Target institutes, plans, or subscriptions nearing expiry. Deliver in-app, push, or both.
              </p>
            </div>
            {canPublish && (
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-xs font-medium text-white shadow-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
              >
                <Plus size={14} />
                <span>New announcement</span>
              </button>
            )}
          </div>

          {successMsg && (
            <div className="p-3 rounded-lg border border-emerald-800/50 bg-emerald-950/30 text-emerald-300 text-xs flex items-center gap-2 animate-in" role="status" aria-live="polite">
              <Check size={14} />
              <span>{successMsg}</span>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg border border-red-800/50 bg-red-950/30 text-red-300 text-xs flex items-center gap-2 animate-in" role="alert">
              <AlertTriangle size={14} />
              <span>{error}</span>
            </div>
          )}

          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(a) => a.id}
            searchPlaceholder="Search announcements by title, message, target, or channel..."
            searchFields={[
              'title',
              'message',
              'type',
              'targetType',
              'deliveryChannel',
              'priority',
              (a) =>
                (a.targetInstituteIds || [])
                  .map((id) => instById.get(String(id))?.name)
                  .filter(Boolean)
                  .join(' '),
              (a) =>
                (a.targetPlanIds || [])
                  .map((id) => planNameById.get(String(id).toLowerCase()))
                  .filter(Boolean)
                  .join(' '),
            ]}
            filters={[
              {
                id: 'annStatus',
                label: 'Status',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { value: 'all', label: 'All statuses' },
                  { value: 'draft', label: 'Draft' },
                  { value: 'scheduled', label: 'Scheduled' },
                  { value: 'published', label: 'Published' },
                  { value: 'expired', label: 'Expired' },
                  { value: 'cancelled', label: 'Cancelled' },
                ],
              },
            ]}
            loading={loading}
            emptyMessage="No announcements created yet."
            onRowClick={openEdit}
          />
        </>
      )}

      {dialogOpen && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 shrink-0"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-zinc-100 tracking-tight truncate">
                  {editing ? `Edit announcement — ${editing.title}` : 'New announcement'}
                </h1>
                <p className="text-xs text-zinc-400 mt-0.5">
                  In-app banners and Android push delivery.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canPublish && editing?.id && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 hover:bg-red-900/50 transition-colors"
                >
                  <Trash2 size={13} /> Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors"
              >
                {canPublish ? 'Cancel' : 'Close'}
              </button>
              {canPublish && (
                <button
                  type="submit"
                  form="announcement-form"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-medium disabled:opacity-50 transition-all duration-200"
                >
                  {pushSelected && status === 'published' && <Send size={13} />}
                  {saveLabel}
                </button>
              )}
            </div>
          </div>

          <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-900/40">
            <form id="announcement-form" onSubmit={handleSave} className="space-y-4">
              {localError && (
                <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{localError}</div>
              )}

          <div className="space-y-3">
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Title *</label>
              <input
                type="text"
                disabled={!canPublish}
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Scheduled maintenance this Sunday"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-200 placeholder-zinc-600 disabled:opacity-60 focus:outline-none focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 transition"
              />
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Message *</label>
              <textarea
                rows={3}
                disabled={!canPublish}
                required
                maxLength={1000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write a concise message for institute owners..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-200 placeholder-zinc-600 disabled:opacity-60 focus:outline-none focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20 transition"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Type</label>
              <select disabled={!canPublish} value={type} onChange={(e) => setType(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-200 focus:outline-none focus:border-indigo-500/70 transition">
                <option value="announcement">Announcement</option>
                <option value="maintenance">Maintenance Notice</option>
                <option value="subscription_reminder">Subscription Reminder</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Priority</label>
              <select disabled={!canPublish} value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-200 focus:outline-none focus:border-indigo-500/70 transition">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Status</label>
              <select disabled={!canPublish} value={status} onChange={(e) => setStatus(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-200 focus:outline-none focus:border-indigo-500/70 transition">
                <option value="draft">Draft</option>
                <option value="scheduled">Scheduled</option>
                <option value="published">Published</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between mb-1.5">
            <label className="block font-medium text-zinc-300">Delivery</label>
            <span className="hidden sm:inline text-[10px] text-zinc-500 text-right ml-3">
              {DELIVERY_OPTIONS.find((o) => o.value === deliveryChannel)?.hint}
            </span>
          </div>
          <div role="group" aria-label="Delivery channel" className="grid grid-cols-3 gap-1.5 p-1 rounded-lg border border-zinc-800 bg-zinc-950">
            {DELIVERY_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = deliveryChannel === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!canPublish}
                  aria-pressed={selected}
                  onClick={() => setDeliveryChannel(opt.value)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium transition-all duration-200 disabled:opacity-50 ${
                    selected ? 'bg-indigo-600 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  <Icon size={13} />
                  {opt.label}
                </button>
              );
            })}
          </div>
          {pushSelected && (
            <p className="mt-1.5 text-[10px] text-zinc-500 leading-relaxed">
              Sent on publish. Scheduled announcements go out when the hourly worker reaches the start time.
            </p>
          )}

          <div className="flex flex-wrap gap-6 py-1">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" disabled={!canPublish} checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              Active (visible when published)
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" disabled={!canPublish} checked={dismissible} onChange={(e) => setDismissible(e.target.checked)} />
              Dismissible by institute users
            </label>
            {canPublish && editing?.id && pushSelected && hasPushHistory && (
              <label className="inline-flex items-center gap-2 text-xs text-amber-300">
                <input type="checkbox" checked={resendPush} onChange={(e) => setResendPush(e.target.checked)} />
                <RotateCw size={12} /> Re-send push on save
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Send Mode</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  value="immediate"
                  onClick={() => setSendMode('immediate')}
                  className={`px-3 py-1.5 rounded border border-zinc-800 ${sendMode === 'immediate' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200 bg-zinc-900/50'}`}
                >
                  Send Immediately (FCM)
                </button>
                <button
                  type="button"
                  value="scheduled"
                  onClick={() => setSendMode('scheduled')}
                  className={`px-3 py-1.5 rounded border border-zinc-800 ${sendMode === 'scheduled' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200 bg-zinc-900/50'}`}
                >
                  Schedule (Start/End)
                </button>
              </div>
              {sendMode === 'scheduled' && (
                <p className="mt-2 text-[10px] text-zinc-500">
                  Announcement will be sent when the hourly worker reaches the start time.
                </p>
              )}
            </div>
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Audience</label>
              <button
                type="button"
                onClick={handlePreviewAudience}
                disabled={previewLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-[11px] text-zinc-200 transition-colors disabled:opacity-50"
              >
                <Users size={12} />
                {previewLoading ? 'Calculating...' : 'Preview'}
              </button>
            </div>
            <select
              disabled={!canPublish}
              value={targetType}
              onChange={(e) => {
                setTargetType(e.target.value);
                setAudiencePreview(null);
              }}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-zinc-200 focus:outline-none focus:border-indigo-500/70 transition"
            >
              {Object.entries(TARGET_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>

            {targetType === 'expiring_soon' && (
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <Clock3 size={13} className="text-amber-400" />
                <span>Expiring within</span>
                <input
                  type="number"
                  min={1}
                  max={90}
                  disabled={!canPublish}
                  value={expiringWithinDays}
                  onChange={(e) => {
                    setExpiringWithinDays(e.target.value);
                    setAudiencePreview(null);
                  }}
                  className="w-16 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-zinc-200 focus:outline-none focus:border-indigo-500/70 transition"
                />
                <span>days</span>
              </div>
            )}

            {targetType === 'selected' && (
              <div className="max-h-36 overflow-y-auto p-2 rounded-lg border border-zinc-800 bg-zinc-950 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {institutes.map((inst) => {
                  const id = inst.instituteId || inst.id;
                  return (
                    <label key={id} className="inline-flex items-center gap-2 text-xs text-zinc-300 rounded px-1 py-0.5 hover:bg-zinc-900/60 transition-colors">
                      <input
                        type="checkbox"
                        disabled={!canPublish}
                        checked={targetInstituteIds.includes(id)}
                        onChange={() => toggleSelection(targetInstituteIds, setTargetInstituteIds, id)}
                      />
                      <span className="truncate">{inst.name || id} ({id})</span>
                    </label>
                  );
                })}
              </div>
            )}

            {targetType === 'plan' && (
              <div className="max-h-32 overflow-y-auto p-2 rounded-lg border border-zinc-800 bg-zinc-950 flex flex-wrap gap-3">
                {plans.map((p) => (
                  <label key={p.id} className="inline-flex items-center gap-2 text-xs text-zinc-300 rounded px-1 py-0.5 hover:bg-zinc-900/60 transition-colors">
                    <input
                      type="checkbox"
                      disabled={!canPublish}
                      checked={targetPlanIds.includes(p.id)}
                      onChange={() => toggleSelection(targetPlanIds, setTargetPlanIds, p.id)}
                    />
                    <span>{p.name} ({p.id})</span>
                  </label>
                ))}
              </div>
            )}

            {audiencePreview && (
              <div className="p-2.5 rounded-lg border border-indigo-800/50 bg-indigo-950/20 text-indigo-200 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Estimated recipients: <strong>{audiencePreview.estimatedCount}</strong> of{' '}
                    {audiencePreview.totalEvaluated} institute(s).
                  </span>
                  {pushSelected && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-indigo-300/80">
                      <Bell size={10} /> Push to registered devices
                    </span>
                  )}
                </div>
                {audiencePreview.matchedInstituteNames?.length > 0 && (
                  <div className="mt-1 text-[10px] text-indigo-300/70 truncate">
                    Includes: {audiencePreview.matchedInstituteNames.join(', ')}
                  </div>
                )}
              </div>
            )}

            {editing?.id && pushSelected && (
              <div className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/60 text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <Bell size={11} className="text-indigo-400" />
                  Last push: <StatusBadge status={editing.pushStatus} tone={PUSH_TONES[editing.pushStatus] || 'neutral'}>{pushLabel(editing.pushStatus)}</StatusBadge>
                </span>
                <span>Recipients: {editing.pushRecipients || 0}</span>
                <span>Devices: {editing.pushDeviceCount || 0}</span>
                <span>Delivered: {editing.pushDelivered || 0}</span>
                {editing.pushFailed > 0 && <span className="text-amber-400">Failed: {editing.pushFailed}</span>}
                {editing.pushSentAt && <span>Sent: {formatDateTime(editing.pushSentAt)}</span>}
              </div>
            )}

            {editing?.id && !pushSelected && (
              <div className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/60 text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>In-app delivery only</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-950/60">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
                <Monitor size={11} /> In-app preview
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                <div className="font-semibold text-zinc-100">{title || 'Untitled announcement'}</div>
                <div className="text-zinc-400 mt-0.5 leading-relaxed">{message || 'Message preview...'}</div>
              </div>
            </div>

            {pushSelected && (
              <div className="p-3 rounded-xl border border-zinc-800 bg-zinc-950/60">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Smartphone size={11} /> Android push preview
                  </span>
                  <span className="font-mono normal-case">{priority}</span>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 p-2.5">
                  <div className="flex items-start gap-2">
                    <img
                      src="/public/images/app_logo.png"
                      alt=""
                      className="w-7 h-7 rounded-md object-contain bg-zinc-950 p-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[10px] text-zinc-500">RyuBreed Academia · now</div>
                      <div className="text-xs font-semibold text-zinc-100 truncate">
                        {title || 'Announcement title'}
                      </div>
                      <div className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                        {message || 'Push notification message preview...'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {editing?.id && pushSelected && (
            <div className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/60 text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <Bell size={11} className="text-indigo-400" />
                Last push: <StatusBadge status={editing.pushStatus} tone={PUSH_TONES[editing.pushStatus] || 'neutral'}>{pushLabel(editing.pushStatus)}</StatusBadge>
              </span>
              <span>Recipients: {editing.pushRecipients || 0}</span>
              <span>Devices: {editing.pushDeviceCount || 0}</span>
              <span>Delivered: {editing.pushDelivered || 0}</span>
              {editing.pushFailed > 0 && <span className="text-amber-400">Failed: {editing.pushFailed}</span>}
              {editing.pushSentAt && <span>Sent: {formatDateTime(editing.pushSentAt)}</span>}
            </div>
          )}

          {editing?.id && !pushSelected && (
            <div className="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/60 text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>In-app delivery only</span>
            </div>
          )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}