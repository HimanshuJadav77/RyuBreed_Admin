import React, { useMemo, useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { isSuperAdmin } from '../utils/rbac.js';
import { Plus, Check, AlertTriangle, Users, Trash2 } from 'lucide-react';

const TARGET_LABELS = {
  all: 'All Institutes',
  selected: 'Selected Institutes',
  plan: 'By Subscription Plan(s)',
  trial: 'Trial Users',
  active: 'Active Subscribers',
  expired_or_revoked: 'Expired / Cancelled / Revoked',
};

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
  const [status, setStatus] = useState('draft');
  const [isActive, setIsActive] = useState(true);
  const [dismissible, setDismissible] = useState(true);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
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

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setMessage('');
    setType('announcement');
    setPriority('normal');
    setTargetType('all');
    setTargetInstituteIds([]);
    setTargetPlanIds([]);
    setStatus('draft');
    setIsActive(true);
    setDismissible(true);
    setStartsAt('');
    setEndsAt('');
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
    setStatus(ann.status || 'draft');
    setIsActive(ann.isActive !== false);
    setDismissible(ann.dismissible !== false);
    setStartsAt(ann.startsAt ? ann.startsAt.slice(0, 16) : '');
    setEndsAt(ann.endsAt ? ann.endsAt.slice(0, 16) : '');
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
      if (targetType === 'plan' && targetPlanIds.length === 0) {
        setLocalError('Select at least one subscription plan.');
        return;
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
          status,
          isActive,
          dismissible,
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
          <div>
            <div className="font-medium text-zinc-200">{a.title}</div>
            <div className="text-[11px] text-zinc-400 truncate max-w-xs">{a.message}</div>
          </div>
        ),
      },
      {
        key: 'type',
        label: 'Type',
        sortable: true,
        render: (a) => <span className="font-mono text-[11px] text-zinc-300">{a.type}</span>,
      },
      {
        key: 'priority',
        label: 'Priority',
        sortable: true,
        render: (a) => <span className="capitalize text-zinc-300">{a.priority}</span>,
      },
      {
        key: 'targetType',
        label: 'Target Audience',
        render: (a) => (
          <span className="font-mono text-[11px] text-zinc-400">
            {a.targetType === 'selected'
              ? `${(a.targetInstituteIds || []).length} institute(s)`
            : a.targetType === 'plan'
            ? `Plan(s): ${(a.targetPlanIds || []).join(', ')}`
            : TARGET_LABELS[a.targetType] || 'All institutes'}
          </span>
        ),
      },
      {
        key: 'deliveryChannel',
        label: 'Channel',
        render: () => <span className="font-mono text-[11px] text-zinc-400">in_app</span>,
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (a) => (
          <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-mono border border-zinc-700 bg-zinc-800 text-zinc-200 capitalize">
            {a.isActive === false ? 'inactive' : a.status}
          </span>
        ),
      },
    ];

    return (
      <div className="space-y-5 max-w-7xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-zinc-800/80">
          <div>
            <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">In-app notifications & announcements</h1>
            <p className="text-xs text-zinc-400 mt-1">
              Target institutes by selection, subscription plan, trial, active, or expired/revoked state via in-app delivery.
            </p>
          </div>
          {canPublish && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
            >
              <Plus size={14} />
              <span>New Announcement</span>
            </button>
          )}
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

        <DataTable
          rows={filtered}
          columns={columns}
          rowKey={(a) => a.id}
          searchPlaceholder="Search announcements by title, message, or target..."
          searchFields={['title', 'message', 'type', 'targetType']}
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

        <DetailsDialog
          isOpen={dialogOpen}
          onClose={() => setDialogOpen(false)}
          title={editing ? `Edit Announcement — ${editing.title}` : 'New In-App Announcement'}
          subtitle="Delivered inside the Flutter app via /app/config (does not send external WhatsApp, SMS, email, or push)."
          footer={
            <>
              {canPublish && editing?.id && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 hover:bg-red-900/50 mr-auto"
                >
                  <Trash2 size={13} /> Delete
                </button>
              )}
              <button type="button" onClick={() => setDialogOpen(false)} className="px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-400">
                {canPublish ? 'Cancel' : 'Close'}
              </button>
              {canPublish && (
                <button
                  type="submit"
                  form="announcement-form"
                  disabled={submitting}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Save Announcement'}
                </button>
              )}
            </>
          }
        >
          <form id="announcement-form" onSubmit={handleSave} className="space-y-3">
            {localError && (
              <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300">{localError}</div>
            )}
            <div>
              <label className="block font-medium text-zinc-300 mb-1">Title *</label>
              <input
                type="text"
                disabled={!canPublish}
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200 disabled:opacity-60"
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
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-zinc-200 disabled:opacity-60"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Category / Type</label>
                <select disabled={!canPublish} value={type} onChange={(e) => setType(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-zinc-200">
                  <option value="announcement">Announcement</option>
                  <option value="maintenance">Maintenance Notice</option>
                  <option value="subscription_reminder">Subscription Reminder</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Priority</label>
                <select disabled={!canPublish} value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-zinc-200">
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Status</label>
                <select disabled={!canPublish} value={status} onChange={(e) => setStatus(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-zinc-200">
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-6 py-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" disabled={!canPublish} checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Active (visible when published)
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" disabled={!canPublish} checked={dismissible} onChange={(e) => setDismissible(e.target.checked)} />
                Dismissible by institute users
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Starts At (optional)</label>
                <input type="datetime-local" disabled={!canPublish} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200" />
              </div>
              <div>
                <label className="block font-medium text-zinc-300 mb-1">Expires At (optional)</label>
                <input type="datetime-local" disabled={!canPublish} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200" />
              </div>
            </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block font-medium text-zinc-300">Target Audience</label>
                    <button
                      type="button"
                      onClick={handlePreviewAudience}
                      disabled={previewLoading}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200"
                    >
                      <Users size={12} />
                      {previewLoading ? 'Calculating...' : 'Preview Audience'}
                    </button>
                  </div>
                  <select
                    disabled={!canPublish}
                    value={targetType}
                    onChange={(e) => {
                      setTargetType(e.target.value);
                      setAudiencePreview(null);
                    }}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-zinc-200"
                  >
                    {Object.entries(TARGET_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>

                  {targetType === 'selected' && (
              <div className="max-h-36 overflow-y-auto p-2 rounded border border-zinc-800 bg-zinc-950 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {institutes.map((inst) => {
                  const id = inst.instituteId || inst.id;
                  return (
                    <label key={id} className="inline-flex items-center gap-2 text-xs text-zinc-300">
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
                    <div className="max-h-32 overflow-y-auto p-2 rounded border border-zinc-800 bg-zinc-950 flex flex-wrap gap-3">
                      {plans.map((p) => (
                        <label key={p.id} className="inline-flex items-center gap-2 text-xs text-zinc-300">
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
                    <div className="p-2.5 rounded border border-indigo-800/50 bg-indigo-950/30 text-indigo-200 text-xs">
                      Estimated recipients: <strong>{audiencePreview.estimatedCount}</strong> of {audiencePreview.totalEvaluated} institute(s).
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-zinc-800 bg-zinc-950/60">
                  <div className="text-[11px] text-zinc-500 mb-1">In-App Preview</div>
                  <div className="font-semibold text-zinc-100">{title || 'Untitled Announcement'}</div>
                  <div className="text-zinc-300 mt-0.5">{message || 'Message preview...'}</div>
                </div>
              </form>
            </DetailsDialog>
          </div>
          );
}
