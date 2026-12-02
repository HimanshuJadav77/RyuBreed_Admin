import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import DataTable, { StatusBadge } from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { formatDateTime } from '../utils/format.js';

export default function AuditView({ logs = [], loading, error }) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [instituteFilter, setInstituteFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState('ALL');
  const [selectedLog, setSelectedLog] = useState(null);

  const filtered = useMemo(() => {
    const fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00.000Z`) : null;
    const toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999Z`) : null;

    return logs.filter((log) => {
      const ts = log.timestamp || log.createdAt || log.date;
      const ms = ts ? Date.parse(ts) : NaN;
      if (fromMs && Number.isFinite(fromMs) && Number.isFinite(ms) && ms < fromMs) return false;
      if (toMs && Number.isFinite(toMs) && Number.isFinite(ms) && ms > toMs) return false;

      if (actorFilter) {
        const actor = String(log.performedBy || log.operator || log.adminEmail || '').toLowerCase();
        if (!actor.includes(actorFilter.trim().toLowerCase())) return false;
      }
      if (instituteFilter) {
        const inst = String(log.targetInstituteId || log.instituteId || '').toLowerCase();
        if (!inst.includes(instituteFilter.trim().toLowerCase())) return false;
      }
      if (actionFilter !== 'ALL') {
        if (!String(log.action || '').toUpperCase().includes(actionFilter)) return false;
      }
      if (categoryFilter !== 'ALL' && log.category !== categoryFilter) return false;
      if (outcomeFilter !== 'ALL' && log.outcome !== outcomeFilter) return false;
      return true;
    });
  }, [logs, dateFrom, dateTo, actorFilter, instituteFilter, actionFilter, categoryFilter, outcomeFilter]);

  const handleExportFiltered = () => {
    const params = new URLSearchParams();
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (actorFilter) params.set('actor', actorFilter);
    if (instituteFilter) params.set('instituteId', instituteFilter);
    if (actionFilter !== 'ALL') params.set('action', actionFilter);
    if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
    if (outcomeFilter !== 'ALL') params.set('outcome', outcomeFilter);
    window.location.href = `/api/audit/export?${params.toString()}`;
  };

  const columns = [
    {
      key: 'timestamp',
      label: 'Timestamp',
      sortable: true,
      sortValue: (log) => log.timestamp || log.createdAt || log.date || '',
      render: (log) => (
        <span className="font-mono text-[11px] text-zinc-400">
          {formatDateTime(log.timestamp || log.createdAt || log.date)}
        </span>
      ),
    },
    {
      key: 'action',
      label: 'Action',
      sortable: true,
      render: (log) => (
        <StatusBadge tone="neutral">{log.action || 'UNKNOWN'}</StatusBadge>
      ),
    },
    {
      key: 'outcome',
      label: 'Outcome',
      sortable: true,
      render: (log) => (
        <StatusBadge status={log.outcome || 'success'}>
          {log.outcome || 'success'}
        </StatusBadge>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      sortable: true,
      render: (log) => <span className="capitalize text-zinc-300">{log.category || 'system'}</span>,
    },
    {
      key: 'targetInstituteId',
      label: 'Institute',
      sortable: true,
      sortValue: (log) => log.targetInstituteId || log.instituteId || '',
      render: (log) => (
        <span className="font-mono text-[11px] text-zinc-300">
          {log.targetInstituteId || log.instituteId || '—'}
        </span>
      ),
    },
    {
      key: 'actor',
      label: 'Actor',
      sortable: true,
      sortValue: (log) => log.performedBy || log.operator || log.adminEmail || '',
      render: (log) => (
        <span className="font-mono text-[11px] text-zinc-300">
          {log.performedBy || log.operator || log.adminEmail || '—'}
        </span>
      ),
    },
    {
      key: 'details',
      label: 'Details',
      align: 'right',
      render: (log) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedLog(log);
          }}
          className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
        >
          Inspect
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">Audit log</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Administrative, billing, backup, and data-transfer operations.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportFiltered}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium border border-zinc-700"
        >
          <Download size={14} /> Export filtered
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 bg-zinc-900/50 border border-zinc-800 rounded-lg p-3">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Date from"
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Date to"
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        />
        <input
          type="text"
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          placeholder="Actor UID/email..."
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        />
        <input
          type="text"
          value={instituteFilter}
          onChange={(e) => setInstituteFilter(e.target.value)}
          placeholder="Institute ID..."
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        />
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        >
          <option value="ALL">All Actions</option>
          <option value="ACTIVATE">ACTIVATE</option>
          <option value="TRIAL">TRIAL</option>
          <option value="EXTEND">EXTEND</option>
          <option value="REVOKE">REVOKE</option>
          <option value="EXCEL">EXCEL</option>
          <option value="BACKUP">BACKUP</option>
          <option value="RESTORE">RESTORE</option>
          <option value="SUPPORT">SUPPORT</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        >
          <option value="ALL">All Categories</option>
          <option value="billing">Billing</option>
          <option value="backup">Backup</option>
          <option value="data_transfer">Data Transfer</option>
          <option value="security">Security</option>
          <option value="support">Support</option>
          <option value="system">System</option>
        </select>
        <select
          value={outcomeFilter}
          onChange={(e) => setOutcomeFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        >
          <option value="ALL">All Outcomes</option>
          <option value="success">Success</option>
          <option value="failure">Failure</option>
        </select>
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey={(r, idx) => r.id || `${r.timestamp}-${idx}`}
        searchPlaceholder="Search reason, actor, institute, or correlation ID..."
        searchFields={['action', 'targetInstituteId', 'instituteId', 'performedBy', 'operator', 'reason', 'correlationId', 'requestId']}
        loading={loading}
        emptyMessage="No audit records match the selected filters."
        onRowClick={(log) => setSelectedLog(log)}
        pageSize={15}
      />

      <DetailsDialog
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action || 'Audit Event Details'}
        subtitle={selectedLog?.timestamp ? formatDateTime(selectedLog.timestamp) : ''}
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded bg-zinc-950 border border-zinc-800">
                <div className="text-zinc-500">Actor</div>
                <div className="text-zinc-200 font-mono mt-0.5">
                  {selectedLog.performedBy || selectedLog.operator || selectedLog.adminEmail || '—'}
                </div>
              </div>
              <div className="p-3 rounded bg-zinc-950 border border-zinc-800">
                <div className="text-zinc-500">Target Institute</div>
                <div className="text-zinc-200 font-mono mt-0.5">
                  {selectedLog.targetInstituteId || selectedLog.instituteId || '—'}
                </div>
              </div>
              <div className="p-3 rounded bg-zinc-950 border border-zinc-800">
                <div className="text-zinc-500">Category / Outcome</div>
                <div className="text-zinc-200 mt-0.5">
                  {selectedLog.category || 'system'} / {selectedLog.outcome || 'success'}
                </div>
              </div>
              <div className="p-3 rounded bg-zinc-950 border border-zinc-800">
                <div className="text-zinc-500">Correlation / Request ID</div>
                <div className="text-zinc-200 font-mono mt-0.5">
                  {selectedLog.correlationId || selectedLog.requestId || selectedLog.id || '—'}
                </div>
              </div>
            </div>
            <div className="p-3 rounded bg-zinc-950 border border-zinc-800">
              <div className="text-zinc-500 mb-1">Reason / Summary</div>
              <div className="text-zinc-200">{selectedLog.reason || selectedLog.details || '—'}</div>
            </div>
            {selectedLog.oldValue && (
              <div className="p-3 rounded bg-zinc-950 border border-zinc-800">
                <div className="text-zinc-500 mb-1">Previous Value (Redacted)</div>
                <pre className="text-[11px] text-zinc-300 overflow-x-auto whitespace-pre-wrap">
                  {String(selectedLog.oldValue)}
                </pre>
              </div>
            )}
            {selectedLog.newValue && (
              <div className="p-3 rounded bg-zinc-950 border border-zinc-800">
                <div className="text-zinc-500 mb-1">New Value (Redacted)</div>
                <pre className="text-[11px] text-zinc-300 overflow-x-auto whitespace-pre-wrap">
                  {String(selectedLog.newValue)}
                </pre>
              </div>
            )}
          </div>
        )}
      </DetailsDialog>
    </div>
  );
}
