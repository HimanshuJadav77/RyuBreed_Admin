import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import DataTable, { StatusBadge } from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import EntityCell from '../components/EntityCell.jsx';
import { formatDateTime } from '../utils/format.js';

export default function AuditView({ logs = [], institutes = [], admins = [], loading, error }) {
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

  const instituteById = useMemo(() => {
    const map = new Map();
    for (const inst of institutes) {
      const id = inst.instituteId || inst.id || inst._id;
      if (id) map.set(String(id), inst);
    }
    return map;
  }, [institutes]);

  const adminByUid = useMemo(() => {
    const map = new Map();
    for (const adm of admins) {
      if (adm.uid) map.set(String(adm.uid), adm);
      if (adm.email) map.set(String(adm.email).toLowerCase(), adm);
    }
    return map;
  }, [admins]);

  const resolveInstitute = (log) => {
    const id = log.targetInstituteId || log.instituteId || '';
    return id ? instituteById.get(String(id)) : null;
  };

  const resolveActor = (log) => {
    const raw = log.performedBy || log.operator || log.adminEmail || '';
    if (!raw) return null;
    return adminByUid.get(String(raw)) || adminByUid.get(String(raw).toLowerCase()) || null;
  };

  const selectedActor = selectedLog ? resolveActor(selectedLog) : null;
  const selectedInstitute = selectedLog ? resolveInstitute(selectedLog) : null;
  const selectedActorRaw = selectedLog
    ? selectedLog.performedBy || selectedLog.operator || selectedLog.adminEmail || ''
    : '';
  const selectedInstituteId = selectedLog
    ? selectedLog.targetInstituteId || selectedLog.instituteId || ''
    : '';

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
      sortValue: (log) => instituteById.get(String(log.targetInstituteId || log.instituteId || ''))?.name || log.targetInstituteId || log.instituteId || '',
      render: (log) => {
        const id = log.targetInstituteId || log.instituteId || '';
        if (!id) return <span className="text-zinc-600">—</span>;
        const inst = instituteById.get(String(id));
        return (
          <EntityCell
            title={inst?.name || id}
            subtitle={inst?.email || undefined}
            id={inst?.name ? id : null}
            titleMono={!inst?.name}
          />
        );
      },
    },
    {
      key: 'actor',
      label: 'Actor',
      sortable: true,
      sortValue: (log) => log.performedBy || log.operator || log.adminEmail || '',
      render: (log) => {
        const raw = log.performedBy || log.operator || log.adminEmail || '';
        if (!raw) return <span className="text-zinc-600">—</span>;
        const adm = resolveActor(log);
        const title = adm?.name || adm?.email || raw;
        const looksLikeEmail = String(title).includes('@');
        return (
          <EntityCell
            title={title}
            subtitle={adm?.name && adm?.email ? adm.email : undefined}
            id={adm && (adm.name || adm.email) ? raw : looksLikeEmail ? null : raw}
            titleMono={!adm && !looksLikeEmail}
          />
        );
      },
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

  const isInlineLog = Boolean(selectedLog);

  return (
    <div className="space-y-6 max-w-7xl">
      {!isInlineLog && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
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
          placeholder="Actor name or email..."
          className="px-2.5 py-1.5 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
        />
        <input
          type="text"
          value={instituteFilter}
          onChange={(e) => setInstituteFilter(e.target.value)}
          placeholder="Institute name or ID..."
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
        searchPlaceholder="Search by institute, actor, reason, or correlation ID..."
        searchFields={[
          'action',
          'targetInstituteId',
          'instituteId',
          'performedBy',
          'operator',
          'reason',
          'correlationId',
          'requestId',
          (log) => resolveInstitute(log)?.name,
          (log) => resolveInstitute(log)?.email,
          (log) => resolveActor(log)?.name,
          (log) => resolveActor(log)?.email,
        ]}
        loading={loading}
        emptyMessage="No audit records match the selected filters."
        onRowClick={(log) => setSelectedLog(log)}
        pageSize={15}
      />
        </>
      )}

      {isInlineLog && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-800/80">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 shrink-0"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-zinc-100 tracking-tight truncate">
                  {selectedLog.action || 'Audit event'}
                </h1>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono">
                  {selectedLog.timestamp ? formatDateTime(selectedLog.timestamp) : '—'}
                </p>
              </div>
            </div>
            <div className="shrink-0">
              <StatusBadge status={selectedLog.outcome || 'success'}>
                {selectedLog.outcome || 'success'}
              </StatusBadge>
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-lg bg-zinc-950/60 border border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Actor</div>
                <div className="text-zinc-200 font-medium mt-1">
                  {selectedActor?.name || selectedActor?.email || selectedActorRaw || '—'}
                </div>
                {selectedActor?.uid && selectedActorRaw && (
                  <div className="text-[10px] font-mono text-zinc-500 mt-0.5 break-all">
                    {selectedActorRaw}
                  </div>
                )}
              </div>
              <div className="p-3.5 rounded-lg bg-zinc-950/60 border border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Target institute</div>
                <div className="text-zinc-200 font-medium mt-1">
                  {selectedInstitute?.name || selectedInstituteId || '—'}
                </div>
                {selectedInstitute?.name && selectedInstituteId && (
                  <div className="text-[10px] font-mono text-zinc-500 mt-0.5 break-all">
                    {selectedInstituteId}
                  </div>
                )}
              </div>
              <div className="p-3.5 rounded-lg bg-zinc-950/60 border border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Category / Outcome</div>
                <div className="text-zinc-200 font-medium mt-1">
                  {selectedLog.category || 'system'} / {selectedLog.outcome || 'success'}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-zinc-950/60 border border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Correlation / Request ID</div>
                <div className="text-zinc-200 font-mono mt-1 break-all">
                  {selectedLog.correlationId || selectedLog.requestId || selectedLog.id || '—'}
                </div>
              </div>
            </div>
            <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono mb-1.5">Reason / Summary</div>
              <div className="text-zinc-200 leading-relaxed">{selectedLog.reason || selectedLog.details || '—'}</div>
            </div>
            {selectedLog.oldValue && (
              <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono mb-1.5">Previous Value (Redacted)</div>
                <pre className="text-[11px] text-zinc-300 overflow-x-auto whitespace-pre-wrap">
                  {String(selectedLog.oldValue)}
                </pre>
              </div>
            )}
            {selectedLog.newValue && (
              <div className="p-4 rounded-lg bg-zinc-950/60 border border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-mono mb-1.5">New Value (Redacted)</div>
                <pre className="text-[11px] text-zinc-300 overflow-x-auto whitespace-pre-wrap">
                  {String(selectedLog.newValue)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
