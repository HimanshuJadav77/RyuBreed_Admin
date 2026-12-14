import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw,
  HardDrive,
  RotateCcw,
  MessageSquarePlus,
  Trash2,
  Play,
  Database,
  CheckCircle2,
  Edit3,
  AlertCircle,
  Clock,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import DataTable, { StatusBadge } from '../components/DataTable';
import { ConfirmDialog } from '../components/Modal';
import { hasPermission } from '../utils/rbac';
import { formatDate, formatNumber } from '../utils/format';

export default function SupportView({ user, csrfToken, onNotify }) {
  const [institutes, setInstitutes] = useState([]);
  const [selectedInstId, setSelectedInstId] = useState('');
  const [supportData, setSupportData] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [loadingSupport, setLoadingSupport] = useState(false);
  const [loadingJobs, setLoadingJobs] = useState(true);

  const [noteText, setNoteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [editingNote, setEditingNote] = useState(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [jobDetails, setJobDetails] = useState(null);

  const canManageSupport = hasPermission(user, 'support.manage');
  const canRestore = hasPermission(user, 'backups.restore') || user?.role === 'super_admin';

  const loadInitial = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const [instRes, jobsRes] = await Promise.all([
        fetch('/api/institutes', { credentials: 'same-origin' }),
        fetch('/api/jobs', { credentials: 'same-origin' }),
      ]);
      if (instRes.ok) {
        const ij = await instRes.json();
        const list = Array.isArray(ij.institutes) ? ij.institutes : [];
        setInstitutes(list);
        setSelectedInstId((prev) => prev || list[0]?.id || '');
      }
      if (jobsRes.ok) {
        const jj = await jobsRes.json();
        setJobs(Array.isArray(jj.jobs) ? jj.jobs : []);
      }
    } catch (err) {
      onNotify?.(err.message || 'Unable to load operations data', 'error');
    } finally {
      setLoadingJobs(false);
    }
  }, [onNotify]);

  const loadInstituteSupport = useCallback(
    async (instId) => {
      if (!instId) return;
      setLoadingSupport(true);
      try {
        const res = await fetch(`/api/support/${encodeURIComponent(instId)}`, {
          credentials: 'same-origin',
        });
        const data = await res.json();
        if (!res.ok || data.success === false) {
          throw new Error(data.error || 'Failed to load institute support context');
        }
        setSupportData(data);
      } catch (err) {
        onNotify?.(err.message || 'Failed to load support dossier', 'error');
      } finally {
        setLoadingSupport(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (selectedInstId) loadInstituteSupport(selectedInstId);
  }, [selectedInstId, loadInstituteSupport]);

  const postAction = async (url, payload, msg) => {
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
        throw new Error(data.error || 'Operation failed');
      }
      onNotify?.(msg || data.message || 'Completed', 'success');
      await Promise.all([loadInstituteSupport(selectedInstId), loadInitial()]);
      return data;
    } catch (err) {
      onNotify?.(err.message || 'Action failed', 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (event) => {
    event.preventDefault();
    if (!selectedInstId || !noteText.trim()) return;
    const ok = await postAction(
      `/api/support/${encodeURIComponent(selectedInstId)}/notes`,
      { note: noteText.trim(), content: noteText.trim() },
      'Support note recorded'
    );
    if (ok) setNoteText('');
  };

  const handleUpdateNote = async (event) => {
    event.preventDefault();
    if (!selectedInstId || !editingNote || !editNoteText.trim()) return;
    const ok = await postAction(
      `/api/support/${encodeURIComponent(selectedInstId)}/notes/${encodeURIComponent(editingNote.id)}`,
      { note: editNoteText.trim() },
      'Support note updated'
    );
    if (ok) {
      setEditingNote(null);
      setEditNoteText('');
    }
  };

  const handleDeleteNote = async () => {
    if (!selectedInstId || !editingNote) return;
    const ok = await postAction(
      `/api/support/${encodeURIComponent(selectedInstId)}/notes/${encodeURIComponent(editingNote.id)}`,
      { _method: 'DELETE' },
      'Support note deleted'
    );
    if (ok) {
      setEditingNote(null);
      setEditNoteText('');
    }
  };

  const startEditNote = (note) => {
    setEditingNote(note);
    setEditNoteText(note.note || note.content || '');
  };

  const cancelEditNote = () => {
    setEditingNote(null);
    setEditNoteText('');
  };

  const fetchJobDetails = async (jobId) => {
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load job details');
      }
      setJobDetails(data.job);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load job details', 'error');
    }
  };

  const closeJobDetails = () => {
    setJobDetails(null);
  };

  const backups = Array.isArray(supportData?.backupOverview?.history)
    ? supportData.backupOverview.history
    : Array.isArray(supportData?.backups)
      ? supportData.backups
      : [];
  const notes = Array.isArray(supportData?.supportNotes)
    ? supportData.supportNotes
    : Array.isArray(supportData?.notes)
      ? supportData.notes
      : [];
  const quotaInfo = supportData?.backupOverview?.quota || supportData?.backupQuota || {};
  const isUnlimitedQuota = quotaInfo.unlimited === true || Number(quotaInfo.limit) === -1;
  const quotaMax = isUnlimitedQuota ? -1 : Number(quotaInfo.limit ?? quotaInfo.max ?? supportData?.maxBackups ?? 10);
  const quotaUsed = Number(quotaInfo.used ?? backups.length);
  const quotaPct = !isUnlimitedQuota && quotaMax > 0 ? Math.min(100, Math.round((quotaUsed / quotaMax) * 100)) : 0;
  const schedulerAvailable = supportData?.backupOverview?.schedulerAvailable ?? false;
  const schedulerMessage = supportData?.backupOverview?.schedulerMessage ?? 'Scheduled backups unavailable (no persistent scheduler)';

  // ==================== JOB DETAILS MODAL ====================
  if (jobDetails) {
    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Jobs"
          onBack={closeJobDetails}
          title={`Job ${jobDetails.type || jobDetails.name || 'Job'}`}
          meta={<StatusBadge status={jobDetails.status || 'queued'} />}
          description={
            <span className="inline-flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <span className="font-mono tabular-nums">{formatDate(jobDetails.createdAt, true)}</span>
              <span className="font-mono text-ink-muted">{jobDetails.id || jobDetails.jobId}</span>
            </span>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Job Summary */}
          <div className="lg:col-span-7 space-y-5">
            <section className="panel overflow-hidden">
              <div className="panel-header">
                <h2 className="text-sm font-display font-semibold text-ink">Job Summary</h2>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-ink-muted block">Scope</span>
                  <span className="font-medium text-ink mt-0.5 block">{jobDetails.scope || '—'}</span>
                </div>
                <div>
                  <span className="text-ink-muted block">Categories</span>
                  <span className="font-medium text-ink mt-0.5 block">
                    {Array.isArray(jobDetails.categories) ? jobDetails.categories.join(', ') : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">Status</span>
                  <span className="font-medium text-ink mt-0.5 block">
                    <StatusBadge status={jobDetails.status || 'queued'} />
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">Institutes Processed</span>
                  <span className="font-mono text-ink mt-0.5 block">{formatNumber(jobDetails.processedInstitutes || 0)}</span>
                </div>
                <div>
                  <span className="text-ink-muted block">Total Rows</span>
                  <span className="font-mono text-ink mt-0.5 block">{formatNumber(jobDetails.totalRows || 0)}</span>
                </div>
                <div>
                  <span className="text-ink-muted block">Created</span>
                  <span className="font-mono text-ink mt-0.5 block">{formatDate(jobDetails.createdAt, true) || '—'}</span>
                </div>
                <div>
                  <span className="text-ink-muted block">Completed</span>
                  <span className="font-mono text-ink mt-0.5 block">{formatDate(jobDetails.completedAt, true) || '—'}</span>
                </div>
                {jobDetails.stale && (
                  <div className="sm:col-span-2 p-3 rounded-lg bg-warn/10 border border-warn/25">
                    <span className="text-xs text-warn font-medium flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Job appears stale (running &gt; 5 min)
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Retry / Backoff Info */}
            {(jobDetails.retryCount !== undefined || jobDetails.nextRetryAt) && (
              <section className="panel overflow-hidden">
                <div className="panel-header">
                  <h2 className="text-sm font-display font-semibold text-ink">Retry / Backoff</h2>
                </div>
                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-ink-muted block">Retry Count</span>
                    <span className="font-mono text-ink mt-0.5 block">{jobDetails.retryCount ?? 0} / 3</span>
                  </div>
                  <div>
                    <span className="text-ink-muted block">Next Retry At</span>
                    <span className="font-mono text-ink mt-0.5 block">
                      {jobDetails.nextRetryAt ? formatDate(jobDetails.nextRetryAt, true) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted block">Parent Job</span>
                    <span className="font-mono text-ink-secondary mt-0.5 block">{jobDetails.parentJobId || '—'}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.min(100, ((jobDetails.retryCount ?? 0) / 3) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Payload */}
            {jobDetails.payload && Object.keys(jobDetails.payload).length > 0 && (
              <section className="panel overflow-hidden">
                <div className="panel-header">
                  <h2 className="text-sm font-display font-semibold text-ink">Original Payload</h2>
                </div>
                <pre className="p-4 text-xs font-mono text-ink-secondary overflow-x-auto max-h-80 leading-relaxed">
                  {JSON.stringify(jobDetails.payload, null, 2)}
                </pre>
              </section>
            )}

            {/* Errors */}
            {jobDetails.errors && jobDetails.errors.length > 0 && (
              <section className="panel overflow-hidden">
                <div className="panel-header">
                  <h2 className="text-sm font-display font-semibold text-ink">Errors</h2>
                </div>
                <div className="p-4 space-y-3">
                  {jobDetails.errors.map((err, idx) => (
                    <div key={idx} className="p-3 rounded-lg bg-error/10 border border-error/25">
                      <p className="text-xs text-error font-medium">{err.message || 'Unknown error'}</p>
                      {err.timestamp && (
                        <p className="text-[11px] text-ink-muted font-mono mt-0.5">{formatDate(err.timestamp, true)}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right: Row Counts & Actions */}
          <div className="lg:col-span-5 space-y-5">
            {jobDetails.rowCounts && Object.keys(jobDetails.rowCounts).length > 0 && (
              <section className="panel overflow-hidden">
                <div className="panel-header">
                  <h2 className="text-sm font-display font-semibold text-ink">Row Counts by Category</h2>
                </div>
                <div className="p-5 grid grid-cols-2 gap-3">
                  {Object.entries(jobDetails.rowCounts).map(([cat, count]) => (
                    <div key={cat} className="p-3 rounded-lg bg-elevated border border-line">
                      <p className="text-xs text-ink-muted">{cat}</p>
                      <p className="text-xl font-display font-semibold tabular-nums text-ink">{formatNumber(count)}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="panel overflow-hidden">
              <div className="panel-header">
                <h2 className="text-sm font-display font-semibold text-ink">Actions</h2>
              </div>
              <div className="p-5 space-y-3">
                {String(jobDetails.status || '').toLowerCase() === 'failed' && canManageSupport && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      postAction(
                        `/api/jobs/${encodeURIComponent(jobDetails.id || jobDetails.jobId)}/retry`,
                        {},
                        'Job re-queued for execution'
                      )
                    }
                    className="btn btn-primary w-full"
                  >
                    <Play className="w-4 h-4" />
                    Retry Job
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeJobDetails}
                  className="btn btn-secondary w-full"
                >
                  Close
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support & Operations"
        description="Verified institute backups, disaster recovery, internal support notes, and job queue controls."
        actions={
          <button
            type="button"
            onClick={() => {
              loadInitial();
              if (selectedInstId) loadInstituteSupport(selectedInstId);
            }}
            disabled={loadingJobs || loadingSupport}
            className="btn btn-md btn-secondary"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingJobs || loadingSupport ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        }
      />

      {/* Institute Lookup Bar */}
      <div className="panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 max-w-md">
          <label className="field-label">Inspect Institute</label>
          <select
            value={selectedInstId}
            onChange={(e) => setSelectedInstId(e.target.value)}
            className="field-select w-full"
          >
            {institutes.length === 0 && <option value="">No institutes available</option>}
            {institutes.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name || inst.id} ({inst.id})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-[160px]">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-ink-secondary">Backup Quota</span>
              <span className="font-mono tabular-nums text-ink font-medium">
                {isUnlimitedQuota ? `${formatNumber(quotaUsed)} / Unlimited` : `${formatNumber(quotaUsed)} / ${formatNumber(quotaMax)}`}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
              <div
                className={`h-full rounded-full ${quotaPct >= 90 ? 'bg-warn' : 'bg-brand'}`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>

          {canManageSupport && selectedInstId && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                postAction(
                  `/api/backups/${encodeURIComponent(selectedInstId)}/backup`,
                  {},
                  'Verified backup snapshot created'
                )
              }
              className="btn btn-md btn-primary"
            >
              <HardDrive className="w-4 h-4" />
              Run Verified Backup
            </button>
          )}

          {!schedulerAvailable && selectedInstId && (
            <div className="flex items-center gap-2 text-xs text-ink-muted px-3 py-2 rounded-lg bg-warn/10 border border-warn/25">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{schedulerMessage}</span>
            </div>
          )}
        </div>
      </div>

      {/* Backups & Notes Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Backup History */}
        <div className="xl:col-span-7 space-y-3">
          <h2 className="text-sm font-display font-semibold text-ink flex items-center gap-2">
            <Database className="w-4 h-4 text-ink-muted" />
            Backup Snapshots
          </h2>
          <DataTable
            columns={[
              {
                key: 'id',
                label: 'Snapshot',
                render: (row) => (
                  <div>
                    <p className="font-mono text-xs font-medium text-ink">
                      {row.id || row.backupId}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {row.createdBy || row.triggeredBy || 'System'}
                    </p>
                  </div>
                ),
              },
              {
                key: 'status',
                label: 'Integrity',
                render: (row) => (
                  <StatusBadge
                    status={row.verified ? 'verified' : row.status || 'completed'}
                    label={row.verified ? 'Verified' : row.status || 'Completed'}
                  />
                ),
              },
              {
                key: 'createdAt',
                label: 'Captured',
                render: (row) => (
                  <span className="font-mono text-xs tabular-nums text-ink-secondary">
                    {formatDate(row.createdAt, true) || '—'}
                  </span>
                ),
              },
              {
                key: 'actions',
                label: '',
                align: 'right',
                render: (row) =>
                  canRestore ? (
                    <button
                      type="button"
                      onClick={() => setRestoreTarget(row)}
                      className="btn btn-sm btn-warn"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                  ) : null,
              },
            ]}
            data={backups}
            loading={loadingSupport}
            searchable={false}
            pageSize={6}
            emptyTitle="No backup snapshots"
            emptyDescription="Trigger a verified backup snapshot for this institute above."
          />
        </div>

        {/* Operational Support Notes */}
        <div className="xl:col-span-5 space-y-3">
          <h2 className="text-sm font-display font-semibold text-ink">
            Internal Support Notes
          </h2>
          <div className="panel overflow-hidden flex flex-col">
            {canManageSupport && !editingNote && (
              <form onSubmit={handleAddNote} className="p-4 border-b border-line space-y-2.5">
                <textarea
                  rows={2}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Record ticket context, billing arrangements, or troubleshooting steps..."
                  className="field-input text-xs"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy || !noteText.trim() || !selectedInstId}
                    className="btn btn-sm btn-primary"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    Add Note
                  </button>
                </div>
              </form>
            )}

            {canManageSupport && editingNote && (
              <form onSubmit={handleUpdateNote} className="p-4 border-b border-line space-y-2.5 bg-brand/5">
                <textarea
                  rows={2}
                  value={editNoteText}
                  onChange={(e) => setEditNoteText(e.target.value)}
                  placeholder="Edit support note..."
                  className="field-input text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={cancelEditNote}
                    disabled={busy}
                    className="btn btn-sm btn-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !editNoteText.trim() || !selectedInstId}
                    className="btn btn-sm btn-primary"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-line max-h-80 overflow-y-auto">
              {loadingSupport ? (
                <div className="p-5 space-y-3">
                  <div className="h-3.5 w-3/4 bg-subtle rounded animate-pulse" />
                  <div className="h-3.5 w-1/2 bg-subtle rounded animate-pulse" />
                </div>
              ) : notes.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-muted">
                  No support notes recorded for this institute yet.
                </div>
              ) : (
                notes.map((n, idx) => (
                  <div key={n.id || idx} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="font-medium text-ink-secondary">
                        {n.authorEmail || n.author || n.createdBy || 'Admin'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatDate(n.updatedAt || n.createdAt, true)}
                        {n.updatedAt && n.updatedAt !== n.createdAt && <span className="text-warn ml-1">(edited)</span>}
                      </span>
                    </div>
                    <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap">
                      {n.note || n.content || n.text}
                    </p>
                    {canManageSupport && (
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => startEditNote(n)}
                          disabled={busy}
                          className="btn btn-sm btn-ghost px-2"
                          aria-label="Edit note"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditNote(n)}
                          disabled={busy}
                          className="btn btn-sm btn-ghost text-danger px-2"
                          aria-label="Delete note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Background Jobs Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-display font-semibold text-ink">
            Background Jobs Queue
          </h2>
          {canManageSupport && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                postAction('/api/jobs/cleanup', {}, 'Completed old job cleanup')
              }
              className="btn btn-sm btn-secondary"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clean Up Old Jobs
            </button>
          )}
        </div>

        <DataTable
          columns={[
            {
              key: 'id',
              label: 'Job',
              render: (row) => (
                <div>
                  <p className="text-sm font-medium text-ink">{row.type || row.name || 'Job'}</p>
                  <p className="font-mono text-[11px] text-ink-muted">{row.id || row.jobId}</p>
                </div>
              ),
            },
            {
              key: 'status',
              label: 'Status',
              sortable: true,
              render: (row) => <StatusBadge status={row.status || 'queued'} />,
            },
            {
              key: 'createdAt',
              label: 'Started',
              sortable: true,
              render: (row) => (
                <span className="font-mono text-xs tabular-nums text-ink-secondary">
                  {formatDate(row.createdAt || row.updatedAt, true) || '—'}
                </span>
              ),
            },
            {
              key: 'retryInfo',
              label: 'Retries',
              render: (row) => {
                const rc = row.retryCount ?? 0;
                if (rc === 0) return <span className="text-xs text-ink-muted">—</span>;
                return (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-secondary">
                    <RotateCcw className="w-3.5 h-3.5" />
                    {rc} / 3
                    {row.nextRetryAt && (
                      <span className="text-ink-muted">· Next: {formatDate(row.nextRetryAt, true)}</span>
                    )}
                  </span>
                );
              },
            },
            {
              key: 'actions',
              label: '',
              align: 'right',
              render: (row) =>
                canManageSupport && String(row.status || '').toLowerCase() === 'failed' ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        postAction(
                          `/api/jobs/${encodeURIComponent(row.id || row.jobId)}/retry`,
                          {},
                          'Job re-queued for execution'
                        )
                      }
                      className="btn btn-sm btn-secondary"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Retry
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => fetchJobDetails(row.id || row.jobId)}
                      className="btn btn-sm btn-ghost px-2"
                      aria-label="View job details"
                    >
                      <Database className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : String(row.status || '').toLowerCase() === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-ok inline-block" />
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fetchJobDetails(row.id || row.jobId)}
                    className="btn btn-sm btn-ghost px-2"
                    aria-label="View job details"
                  >
                    <Database className="w-3.5 h-3.5" />
                  </button>
                ),
            },
          ]}
          data={jobs}
          loading={loadingJobs}
          pageSize={8}
          searchPlaceholder="Filter background jobs..."
          emptyTitle="Job queue is clear"
          emptyDescription="Background export, backup, and notification jobs will appear here."
        />
      </section>

      <ConfirmDialog
        isOpen={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        onConfirm={async () => {
          if (!restoreTarget || !selectedInstId) return;
          const ok = await postAction(
            `/api/backups/${encodeURIComponent(selectedInstId)}/restore`,
            {
              backupId: restoreTarget.id || restoreTarget.backupId,
              confirm: true,
              reason: 'Admin verified snapshot restore from support console',
            },
            'Backup restore initiated'
          );
          if (ok) setRestoreTarget(null);
        }}
        title="Restore Institute Snapshot"
        message={`Restore backup "${restoreTarget?.id || restoreTarget?.backupId}"? This overwrites current institute data with the snapshot state.`}
        confirmLabel="Confirm Restore"
        variant="danger"
        loading={busy}
      />

      {editingNote && (
        <ConfirmDialog
          isOpen={true}
          onClose={cancelEditNote}
          onConfirm={handleDeleteNote}
          title="Delete Support Note"
          message={`Delete this support note? This action cannot be undone.`}
          confirmLabel="Delete"
          variant="danger"
          loading={busy}
        />
      )}
    </div>
  );
}