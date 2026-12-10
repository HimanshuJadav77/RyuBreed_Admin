import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, X, Eye } from 'lucide-react';
import DetailsDialog from './DetailsDialog';
import { formatDate } from '../utils/format';

const ENTITIES = [
  { key: 'staff', label: 'Staff' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'feeStructures', label: 'Fee Structures' },
  { key: 'feePayments', label: 'Fee Payments' },
  { key: 'homeworks', label: 'Homeworks' },
  { key: 'tests', label: 'Tests' },
  { key: 'studyMaterials', label: 'Study Materials' },
  { key: 'lessonPlans', label: 'Lesson Plans' },
];

export default function InstituteDataSection({ instituteId }) {
  const [entity, setEntity] = useState('staff');
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);

  const loadEntity = async (targetEntity = entity) => {
    if (!instituteId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/${encodeURIComponent(targetEntity)}`
      );
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || `Failed to load ${targetEntity}`);
      }
      setRecords(Array.isArray(data.records) ? data.records : []);
    } catch (err) {
      setError(err.message || 'Unable to load records');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSearch('');
    loadEntity(entity);
  }, [instituteId, entity]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) => {
      try {
        return JSON.stringify(rec).toLowerCase().includes(q);
      } catch {
        return false;
      }
    });
  }, [records, search]);

  const previewKeys = useMemo(() => {
    const preferred = ['name', 'title', 'email', 'phone', 'role', 'subject', 'status', 'amount', 'date', 'createdAt'];
    const sample = records[0] || {};
    const available = Object.keys(sample).filter(
      (k) => k !== 'id' && sample[k] !== null && typeof sample[k] !== 'object'
    );
    const chosen = preferred.filter((k) => available.includes(k)).slice(0, 4);
    if (chosen.length < 3) {
      for (const k of available) {
        if (!chosen.includes(k) && chosen.length < 4) chosen.push(k);
      }
    }
    return chosen;
  }, [records]);

  const renderCellValue = (key, value) => {
    if (value == null || value === '') return <span className="text-ink-muted">—</span>;
    if (key.toLowerCase().includes('date') || key.toLowerCase().includes('at')) {
      const formatted = formatDate(value);
      return <span className="font-mono text-xs tabular-nums text-ink-secondary">{formatted || String(value)}</span>;
    }
    if (typeof value === 'boolean') {
      return <span className="text-xs font-medium">{value ? 'Yes' : 'No'}</span>;
    }
    return <span className="text-xs text-ink truncate block max-w-[220px]">{String(value)}</span>;
  };

  return (
    <div className="space-y-4">
      {/* Entity Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {ENTITIES.map((item) => {
            const active = entity === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setEntity(item.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                  active
                    ? 'bg-brand/12 text-brand border-brand/25'
                    : 'bg-surface text-ink-secondary border-line hover:text-ink hover:bg-hover'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => loadEntity(entity)}
          disabled={loading}
          className="btn btn-sm btn-secondary"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Records Table */}
      <div className="panel overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">
              {ENTITIES.find((e) => e.key === entity)?.label || entity}
            </h3>
            <span className="text-xs font-mono text-ink-muted tabular-nums">
              ({filteredRecords.length} {filteredRecords.length === 1 ? 'record' : 'records'})
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter records..."
              className="w-full bg-elevated border border-line rounded-lg pl-8 pr-7 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {error ? (
          <div className="p-6 text-xs text-danger">{error}</div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-subtle border-b border-line">
                <tr>
                  <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Record ID
                  </th>
                  {previewKeys.map((k) => (
                    <th
                      key={k}
                      className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted"
                    >
                      {k.replace(/([A-Z])/g, ' $1')}
                    </th>
                  ))}
                  <th className="px-4 py-2.5 text-right text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3"><div className="h-3.5 w-24 bg-subtle rounded animate-pulse" /></td>
                      {previewKeys.map((k) => (
                        <td key={k} className="px-4 py-3"><div className="h-3.5 w-28 bg-subtle rounded animate-pulse" /></td>
                      ))}
                      <td className="px-4 py-3"><div className="h-3.5 w-10 ml-auto bg-subtle rounded animate-pulse" /></td>
                    </tr>
                  ))
                ) : filteredRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={previewKeys.length + 2}
                      className="px-4 py-10 text-center text-xs text-ink-muted"
                    >
                      No records found in this collection.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.slice(0, 100).map((rec, idx) => (
                    <tr key={rec.id || idx} className="hover:bg-hover/60">
                      <td className="px-4 py-2.5 font-mono text-xs text-ink-secondary tabular-nums">
                        {rec.id ? String(rec.id).slice(0, 16) : `#${idx + 1}`}
                      </td>
                      {previewKeys.map((k) => (
                        <td key={k} className="px-4 py-2.5">
                          {renderCellValue(k, rec[k])}
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedRecord(rec)}
                          className="btn btn-sm btn-ghost px-2"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          JSON
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <DetailsDialog
        isOpen={Boolean(selectedRecord)}
        onClose={() => setSelectedRecord(null)}
        title={`Record Details — ${selectedRecord?.id || entity}`}
        subtitle={`Collection: ${entity}`}
        size="lg"
      >
        <pre className="p-4 rounded-lg bg-elevated border border-line text-xs font-mono text-ink-secondary overflow-x-auto leading-relaxed">
          {selectedRecord ? JSON.stringify(selectedRecord, null, 2) : ''}
        </pre>
      </DetailsDialog>
    </div>
  );
}