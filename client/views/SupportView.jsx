import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw, Trash2, ShieldAlert } from 'lucide-react';
import DataTable, { StatusBadge } from '../components/DataTable.jsx';
import EntityCell from '../components/EntityCell.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { PERMISSIONS, hasPermission, isSuperAdmin } from '../utils/rbac.js';

const humanize = (value) =>
  String(value || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export default function SupportView({
  user,
  institutes = [],
  csrfToken = '',
  jobs = [],
  onRefreshJobs,
}) {
  const superAdmin = isSuperAdmin(user);
  const canWriteNote = hasPermission(user, PERMISSIONS.MANAGE_SUPPORT_NOTES);
  const canBackup = hasPermission(user, PERMISSIONS.MANAGE_BACKUPS);

  const instById = useMemo(() => {
    const map = new Map();
    for (const inst of institutes) {
      const id = inst.instituteId || inst.id || inst._id;
      if (id) map.set(String(id), inst);
    }
    return map;
  }, [institutes]);

  const [selectedInstId, setSelectedInstId] = useState('');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState(null);
  const [okMsg, setOkMsg] = useState(null);

  const [noteText, setNoteText] = useState('');
  const [restoreDialog, setRestoreDialog] = useState(null);
  const [restoreReason, setRestoreReason] = useState('');
  const [restoreConfirm, setRestoreConfirm] = useState(false);

  const loadInstituteSummary = async (instId) => {
    if (!instId) {
      setSummary(null);
      return;
    }
    setLoading(true);
    setErrMsg(null);
    try {
      const res = await fetch(`/api/support/${encodeURIComponent(instId)}`, {
        headers: { Accept: 'application/json' },
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to load support summary');
      setSummary(json.summary);
    } catch (err) {
      setErrMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!selectedInstId || !noteText.trim()) return;
    setErrMsg(null);
    setOkMsg(null);
    try {
      const res = await fetch(`/api/support/${encodeURIComponent(selectedInstId)}/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ note: noteText }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Could not save support note');
      setNoteText('');
      setOkMsg('Support note recorded.');
      await loadInstituteSummary(selectedInstId);
    } catch (err) {
      setErrMsg(err.message);
    }
  };

  const handleTriggerBackup = async () => {
    if (!selectedInstId) return;
    setErrMsg(null);
    setOkMsg(null);
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(selectedInstId)}/backup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Backup failed');
      setOkMsg(`Verified backup ${json.backupId} completed.`);
      await loadInstituteSummary(selectedInstId);
    } catch (err) {
      setErrMsg(err.message);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreDialog || !restoreConfirm || !selectedInstId) return;
    setErrMsg(null);
    setOkMsg(null);
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(selectedInstId)}/restore`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          backupId: restoreDialog.id,
          confirm: true,
          reason: restoreReason,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Restore failed');
      setRestoreDialog(null);
      setRestoreReason('');
      setRestoreConfirm(false);
      setOkMsg(`Restore ${json.restoreId} completed from ${json.sourceBackupId}.`);
      await loadInstituteSummary(selectedInstId);
    } catch (err) {
      setErrMsg(err.message);
    }
  };

  const handleRetryJob = async (jobId) => {
    setErrMsg(null);
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Retry failed');
      setOkMsg(`Started retry job ${json.jobId}.`);
      if (onRefreshJobs) onRefreshJobs();
    } catch (err) {
      setErrMsg(err.message);
    }
  };

  const handleCleanupJobs = async () => {
    setErrMsg(null);
    try {
      const res = await fetch('/api/jobs/cleanup', {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken },
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Cleanup failed');
      setOkMsg(`Cleaned up ${json.removed} expired job(s).`);
      if (onRefreshJobs) onRefreshJobs();
    } catch (err) {
      setErrMsg(err.message);
    }
  };

  const backupColumns = [
    {
      key: 'operation',
      label: 'Operation',
      sortable: true,
      render: (b) => <EntityCell title={humanize(b.operation) || 'Backup'} id={b.id} />,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (b) => <StatusBadge status={b.status}>{b.status}</StatusBadge>,
    },
    {
      key: 'verified',
      label: 'Verified',
      render: (b) => (
        <span className={b.verified ? 'text-emerald-400' : 'text-zinc-500'}>
          {b.verified ? 'Yes' : 'No'}
        </span>
      ),
    },
    {
      key: 'timestamp',
      label: 'Timestamp',
      sortable: true,
      render: (b) => (
        <span className="text-[11px] text-zinc-400">
          {b.timestamp ? new Date(b.timestamp).toLocaleString('en-IN') : '—'}
        </span>
      ),
    },
    {
      key: 'action',
      label: '',
      align: 'right',
      render: (b) =>
        superAdmin && b.operation === 'backup' && b.verified ? (
          <button
            type="button"
            onClick={() => {
              setRestoreDialog(b);
              setRestoreReason('');
              setRestoreConfirm(false);
            }}
            className="text-xs text-amber-400 hover:text-amber-300 font-medium"
          >
            Restore...
          </button>
        ) : (
          '—'
        ),
    },
  ];

  const jobColumns = [
    {
      key: 'jobId',
      label: 'Job',
      sortable: true,
      render: (j) => <EntityCell title={humanize(j.operation) || 'Job'} id={j.jobId} />,
    },
    {
      key: 'scope',
      label: 'Scope',
      sortable: true,
      render: (j) => {
        const scope = j.scope || '';
        if (!scope) return <span className="text-zinc-600">—</span>;
        const inst = instById.get(String(scope));
        return inst ? (
          <EntityCell title={inst.name} subtitle={inst.email || undefined} id={scope} />
        ) : (
          <span className="font-mono text-[11px] text-zinc-400">{humanize(scope) || scope}</span>
        );
      },
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (j) => (
        <StatusBadge status={j.stale ? 'stale' : j.status}>
          {j.stale ? `${j.status} (stale)` : j.status}
        </StatusBadge>
      ),
    },
    {
      key: 'progress',
      label: 'Progress',
      render: (j) => `${j.processedInstitutes || 0} inst / ${j.totalRows || 0} rows`,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (j) =>
        j.retryEligible ? (
          <button
            type="button"
            onClick={() => handleRetryJob(j.jobId)}
            className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300"
          >
            <RotateCcw size={12} /> Retry
          </button>
        ) : (
          <span className="text-xs text-zinc-500">{j.error || '—'}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Support & operations</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Institute lookup, backups, support notes, and background jobs.
          </p>
        </div>
        <select
          value={selectedInstId}
          onChange={(e) => {
            setSelectedInstId(e.target.value);
            loadInstituteSummary(e.target.value);
          }}
          className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 min-w-64"
        >
          <option value="">Select an institute</option>
          {institutes.map((inst) => (
            <option key={inst.instituteId || inst.id} value={inst.instituteId || inst.id}>
              {inst.name} ({inst.instituteId || inst.id})
            </option>
          ))}
        </select>
      </div>

      {errMsg && (
        <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
          {errMsg}
        </div>
      )}
      {okMsg && (
        <div className="p-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 text-emerald-300 text-xs">
          {okMsg}
        </div>
      )}

      {loading && <div className="text-xs text-zinc-400">Loading summary...</div>}

      {summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-lg border border-zinc-800 bg-zinc-900/50 space-y-1">
              <div className="text-zinc-400">Institute</div>
              <div className="text-sm font-semibold text-zinc-100">{summary.institute.name}</div>
              <div className="text-zinc-400 font-mono">
                Plan: {summary.institute.planTier || 'free'} | Status: {summary.institute.status || 'active'}
              </div>
            </div>
            <div className="p-4 rounded-lg border border-zinc-800 bg-zinc-900/50 space-y-1">
              <div className="text-zinc-400">Daily backup / restore quota</div>
              <div className="text-sm font-semibold text-zinc-100">
                {summary.backupOverview.quota.used} / {summary.backupOverview.quota.limit} used today
              </div>
              <div className="text-zinc-400">
                Last verified:{' '}
                {summary.backupOverview.lastVerifiedBackup
                  ? new Date(summary.backupOverview.lastVerifiedBackup.timestamp).toLocaleString('en-IN')
                  : 'No verified backup recorded'}
              </div>
            </div>
            <div className="p-4 rounded-lg border border-zinc-800 bg-zinc-900/50 flex items-center justify-between">
              <div>
                <div className="text-zinc-400">Backup operations</div>
              </div>
              {canBackup && (
                <button
                  type="button"
                  onClick={handleTriggerBackup}
                  className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                >
                  Run backup
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-zinc-200">Backup history</h2>
            <DataTable
              rows={summary.backupOverview.history}
              columns={backupColumns}
              rowKey={(b) => b.id}
              searchPlaceholder="Search backup history..."
              searchFields={['id', 'operation', 'status']}
              emptyMessage="No backup or restore records for this institute."
              pageSize={5}
            />
          </div>

          {/* Support Notes */}
          <div className="p-4 rounded-lg border border-zinc-800 bg-zinc-900/50 space-y-3">
            <h2 className="text-sm font-semibold text-zinc-200">Support notes</h2>
            {canWriteNote && (
              <form onSubmit={handleAddNote} className="flex gap-2">
                <input
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Add an operational support note..."
                  className="flex-1 px-3 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-100 font-medium"
                >
                  Save note
                </button>
              </form>
            )}
            <div className="space-y-2">
              {summary.supportNotes.length === 0 ? (
                <div className="text-xs text-zinc-500">No support notes yet.</div>
              ) : (
                summary.supportNotes.map((n) => (
                  <div key={n.id} className="p-2.5 rounded bg-zinc-950 border border-zinc-800 text-xs">
                    <div className="text-zinc-200">{n.note}</div>
                    <div className="text-[11px] text-zinc-500 mt-1">
                      {n.authorEmail || n.authorUid} • {new Date(n.createdAt).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Operational Jobs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-200">Jobs</h2>
          <div className="flex items-center gap-2">
            {onRefreshJobs && (
              <button
                type="button"
                onClick={onRefreshJobs}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200"
              >
                <RefreshCw size={12} /> Refresh
              </button>
            )}
            <button
              type="button"
              onClick={handleCleanupJobs}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200"
            >
              <Trash2 size={12} /> Clean up
            </button>
          </div>
        </div>
        <DataTable
          rows={summary ? summary.jobs : jobs}
          columns={jobColumns}
          rowKey={(j) => j.jobId}
          searchPlaceholder="Search operational jobs..."
          searchFields={['jobId', 'operation', 'scope', 'status', (j) => instById.get(String(j.scope || ''))?.name]}
          emptyMessage="No active or recent operational jobs."
          pageSize={8}
        />
      </div>

      <DetailsDialog
        isOpen={Boolean(restoreDialog)}
        onClose={() => setRestoreDialog(null)}
        title="Confirm restore"
        subtitle={`Institute ${selectedInstId} · Snapshot ${restoreDialog?.id || ''}`}
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 rounded border border-amber-800/60 bg-amber-950/30 text-amber-200 flex items-start gap-2">
            <ShieldAlert size={16} className="shrink-0 mt-0.5" />
            <span>
              Restoring snapshot {restoreDialog?.id} uses one daily quota slot and cannot be undone.
            </span>
          </div>
          <div>
            <label className="block text-zinc-300 mb-1">Reason (required)</label>
            <input
              type="text"
              value={restoreReason}
              onChange={(e) => setRestoreReason(e.target.value)}
              placeholder="Explain why this restore is needed..."
              className="w-full px-3 py-2 rounded bg-zinc-950 border border-zinc-800 text-zinc-100"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-zinc-300">
            <input
              type="checkbox"
              checked={restoreConfirm}
              onChange={(e) => setRestoreConfirm(e.target.checked)}
            />
            I understand this overwrites current data.
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRestoreDialog(null)}
              className="px-3 py-1.5 rounded bg-zinc-800 text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!restoreConfirm || restoreReason.trim().length < 5}
              onClick={handleConfirmRestore}
              className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-medium"
            >
              Execute restore
            </button>
          </div>
        </div>
      </DetailsDialog>
    </div>
  );
}

