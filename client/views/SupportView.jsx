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

  const backups = Array.isArray(supportData?.backups) ? supportData.backups : [];
  const notes = Array.isArray(supportData?.notes) ? supportData.notes : [];
  const quotaMax = Number(supportData?.backupQuota?.max ?? supportData?.maxBackups ?? 10);
  const quotaUsed = backups.length;
  const quotaPct = quotaMax > 0 ? Math.min(100, Math.round((quotaUsed / quotaMax) * 100)) : 0;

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
                {formatNumber(quotaUsed)} / {formatNumber(quotaMax)}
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
            {canManageSupport && (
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
                        {formatDate(n.createdAt, true)}
                      </span>
                    </div>
                    <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap">
                      {n.note || n.content || n.text}
                    </p>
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
              key: 'actions',
              label: '',
              align: 'right',
              render: (row) =>
                canManageSupport && String(row.status || '').toLowerCase() === 'failed' ? (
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
                ) : String(row.status || '').toLowerCase() === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-ok inline-block" />
                ) : null,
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
            { backupId: restoreTarget.id || restoreTarget.backupId },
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
    </div>
  );
}
