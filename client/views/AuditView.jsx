import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Download, RotateCcw, Eye } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import DataTable, { StatusBadge } from '../components/DataTable';
import { CopyId } from '../components/EntityCell';
import { formatDate } from '../utils/format';

const EMPTY_FILTERS = {
  dateFrom: '',
  dateTo: '',
  actor: '',
  instituteId: '',
  action: '',
  category: '',
  outcome: '',
};

export default function AuditView({ onNotify }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [selectedEvent, setSelectedEvent] = useState(null);

  const buildQueryString = (f) => {
    const params = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => {
      if (v && String(v).trim()) params.set(k, String(v).trim());
    });
    return params.toString();
  };

  const fetchLogs = useCallback(
    async (activeFilters = filters) => {
      setLoading(true);
      try {
        const qs = buildQueryString(activeFilters);
        const res = await fetch(`/api/audit${qs ? `?${qs}` : ''}`, {
          credentials: 'same-origin',
        });
        const data = await res.json();
        if (!res.ok || data.success === false) {
          throw new Error(data.error || 'Failed to load audit log');
        }
        setLogs(Array.isArray(data.logs) ? data.logs : Array.isArray(data.entries) ? data.entries : []);
      } catch (err) {
        onNotify?.(err.message || 'Unable to fetch audit trail', 'error');
      } finally {
        setLoading(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    fetchLogs(EMPTY_FILTERS);
  }, [fetchLogs]);

  const handleApplyFilters = (event) => {
    event.preventDefault();
    fetchLogs(filters);
  };

  const handleReset = () => {
    setFilters(EMPTY_FILTERS);
    fetchLogs(EMPTY_FILTERS);
  };

  // ==================== AUDIT EVENT INSPECTOR ====================
  if (selectedEvent) {
    return (
      <div className="space-y-6">
        <PageHeader
          backLabel="Back to Audit Trail"
          onBack={() => setSelectedEvent(null)}
          title={selectedEvent.action || 'Audit Event'}
          meta={<StatusBadge status={selectedEvent.outcome || selectedEvent.status || 'success'} />}
          description={
            <span className="inline-flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
              <CopyId id={selectedEvent.id} prefix="Event:" maxLength={24} />
              <span className="font-mono tabular-nums">
                {formatDate(selectedEvent.timestamp || selectedEvent.createdAt, true)}
              </span>
            </span>
          }
        />

        <div className="panel p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-ink-muted block">Actor</span>
            <span className="font-medium text-ink mt-0.5 block">
              {selectedEvent.actorEmail ||
                selectedEvent.performedBy ||
                selectedEvent.actor ||
                selectedEvent.adminEmail ||
                'System'}
            </span>
          </div>
          <div>
            <span className="text-ink-muted block">Category / Reason</span>
            <span className="font-medium text-ink mt-0.5 block">
              {selectedEvent.reason || selectedEvent.category || 'general'}
            </span>
          </div>
          <div>
            <span className="text-ink-muted block">Target Institute</span>
            <span className="font-mono text-ink mt-0.5 block">
              {selectedEvent.instituteId || selectedEvent.targetId || '—'}
            </span>
          </div>
          <div>
            <span className="text-ink-muted block">Source IP</span>
            <span className="font-mono text-ink-secondary mt-0.5 block">
              {selectedEvent.ip || selectedEvent.ipAddress || '—'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="panel overflow-hidden">
            <div className="panel-header">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Before State
              </h2>
            </div>
            <pre className="p-4 text-xs font-mono text-ink-secondary overflow-x-auto max-h-96 leading-relaxed">
              {selectedEvent.before != null || selectedEvent.oldValue != null
                ? JSON.stringify(selectedEvent.before ?? selectedEvent.oldValue, null, 2)
                : 'No prior state recorded'}
            </pre>
          </section>

          <section className="panel overflow-hidden">
            <div className="panel-header">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                After State / Payload
              </h2>
            </div>
            <pre className="p-4 text-xs font-mono text-ink-secondary overflow-x-auto max-h-96 leading-relaxed">
              {JSON.stringify(
                selectedEvent.after ??
                  selectedEvent.newValue ??
                  selectedEvent.details ??
                  selectedEvent.metadata ??
                  selectedEvent,
                null,
                2
              )}
            </pre>
          </section>
        </div>
      </div>
    );
  }

  const exportQs = buildQueryString(filters);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Immutable security and operational trail across administrator actions."
        actions={
          <>
            <a
              href={`/api/audit/export?format=csv${exportQs ? `&${exportQs}` : ''}`}
              className="btn btn-md btn-secondary"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => fetchLogs(filters)}
              disabled={loading}
              className="btn btn-md btn-primary"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </>
        }
      />

      {/* Multi-Facet Filter Bar */}
      <form onSubmit={handleApplyFilters} className="panel p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="field-label">From Date</label>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              className="field-input text-xs py-1.5"
            />
          </div>
          <div>
            <label className="field-label">To Date</label>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
              className="field-input text-xs py-1.5"
            />
          </div>
          <div>
            <label className="field-label">Actor Email</label>
            <input
              type="text"
              value={filters.actor}
              onChange={(e) => setFilters((f) => ({ ...f, actor: e.target.value }))}
              placeholder="admin@..."
              className="field-input text-xs py-1.5"
            />
          </div>
          <div>
            <label className="field-label">Action</label>
            <input
              type="text"
              value={filters.action}
              onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value }))}
              placeholder="e.g. plan.update"
              className="field-input text-xs py-1.5 font-mono"
            />
          </div>
          <div>
            <label className="field-label">Outcome</label>
            <select
              value={filters.outcome}
              onChange={(e) => setFilters((f) => ({ ...f, outcome: e.target.value }))}
              className="field-select w-full text-xs py-1.5"
            >
              <option value="">Any outcome</option>
              <option value="success">Success</option>
              <option value="failure">Failure</option>
              <option value="denied">Denied</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className="btn btn-sm btn-primary flex-1 h-[34px]">
              Filter
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Reset filters"
              className="btn btn-sm btn-secondary px-2.5 h-[34px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </form>

      <DataTable
        columns={[
          {
            key: 'timestamp',
            label: 'Timestamp',
            sortable: true,
            sortValue: (row) => row.timestamp || row.createdAt || '',
            render: (row) => (
              <span className="font-mono text-xs tabular-nums text-ink-secondary whitespace-nowrap">
                {formatDate(row.timestamp || row.createdAt, true) || '—'}
              </span>
            ),
          },
          {
            key: 'action',
            label: 'Action',
            sortable: true,
            render: (row) => (
              <div>
                <p className="font-mono text-xs font-medium text-ink">{row.action || 'event'}</p>
                {row.category && (
                  <p className="text-[11px] text-ink-muted capitalize">{row.category}</p>
                )}
              </div>
            ),
          },
          {
            key: 'actor',
            label: 'Actor',
            sortable: true,
            sortValue: (row) => row.actorEmail || row.performedBy || row.actor || row.adminEmail || '',
            render: (row) => (
              <span className="text-xs text-ink font-mono">
                {row.actorEmail || row.performedBy || row.actor || row.adminEmail || 'System'}
              </span>
            ),
          },
          {
            key: 'instituteId',
            label: 'Target',
            render: (row) =>
              row.instituteId || row.targetId ? (
                <CopyId id={row.instituteId || row.targetId} maxLength={16} />
              ) : (
                <span className="text-xs text-ink-muted">Global</span>
              ),
          },
          {
            key: 'outcome',
            label: 'Outcome',
            sortable: true,
            render: (row) => <StatusBadge status={row.outcome || row.status || 'success'} />,
          },
          {
            key: 'inspect',
            label: '',
            align: 'right',
            render: (row) => (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedEvent(row);
                }}
                className="btn btn-sm btn-ghost px-2"
              >
                <Eye className="w-3.5 h-3.5" />
                Diff
              </button>
            ),
          },
        ]}
        data={logs}
        loading={loading}
        onRowClick={(row) => setSelectedEvent(row)}
        searchPlaceholder="Quick filter loaded events..."
        emptyTitle="No audit events matched"
        emptyDescription="Adjust your filter criteria or clear active filters."
      />
    </div>
  );
}
