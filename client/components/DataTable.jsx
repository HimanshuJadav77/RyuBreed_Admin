import React, { useMemo, useState } from 'react';
import { Search, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';

const STATUS_TONES = {
  // Zinc-based tones automatically invert via html color-scheme in index.css
  neutral: 'bg-zinc-800/60 text-zinc-300 border-zinc-600/40',
  // Emerald (success) - use base emerald that adapts with theme
  success: 'bg-emerald-600/50 text-emerald-500 border-emerald-400/30',
  // Sky (info) - use base sky that adapts with theme
  info: 'bg-sky-500/50 text-sky-400 border-sky-300/30',
  // Amber (warning) - use base amber that adapts with theme
  warning: 'bg-amber-500/50 text-amber-400 border-amber-300/30',
  // Danger (danger) - use base red that adapts with theme
  danger: 'bg-red-500/50 text-red-400 border-red-300/30',
};

export function statusTone(status) {
  const value = String(status || '').toLowerCase();
  if (['active', 'verified', 'paid', 'success', 'enabled', 'published', 'full', 'complete'].includes(value)) {
    return 'success';
  }
  if (['trial', 'scheduled', 'pending', 'read_only'].includes(value)) return 'info';
  if (['expired', 'inactive', 'draft', 'suspended', 'cancelled'].includes(value)) return 'warning';
  if (['revoked', 'failed', 'failure', 'blocked', 'disabled', 'locked'].includes(value)) return 'danger';
  return 'neutral';
}

export function StatusBadge({ status, tone, children, className = '' }) {
  const label = children ?? status ?? 'unknown';
  const resolvedTone = tone || statusTone(typeof label === 'string' ? label : '');
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border capitalize ${
        STATUS_TONES[resolvedTone] || STATUS_TONES.neutral
      } ${className}`}
    >
      {label}
    </span>
  );
}

export default function DataTable({
  rows = [],
  columns = [],
  rowKey = (row, idx) => row.id || row.feature_id || idx,
  searchPlaceholder = 'Search...',
  searchFields = [],
  filters = [], // [{ id, label, value, onChange, options: [{ value, label }] }]
  loading = false,
  emptyMessage = 'No records found.',
  pageSize = 15,
  onRowClick = null,
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((row) => {
      if (!q) return true;
      return searchFields.some((field) => {
        const val = typeof field === 'function' ? field(row) : row?.[field];
        return String(val || '').toLowerCase().includes(q);
      });
    });
  }, [rows, searchTerm, searchFields]);

  const sorted = useMemo(() => {
    if (!sortCol) return filtered;
    const col = columns.find((c) => c.key === sortCol);
    if (!col) return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const va = col.sortValue ? col.sortValue(a) : a?.[col.key];
      const vb = col.sortValue ? col.sortValue(b) : b?.[col.key];
      const sa = String(va ?? '').toLowerCase();
      const sb = String(vb ?? '').toLowerCase();
      if (sa < sb) return sortDir === 'asc' ? -1 : 1;
      if (sa > sb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return copy;
  }, [filtered, sortCol, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sorted.slice(start, start + pageSize);
  }, [sorted, safePage, pageSize]);

  const toggleSort = (key) => {
    setPage(1);
    if (sortCol === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(key);
      setSortDir('asc');
    }
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          {searchFields.length > 0 && (
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 transition-colors focus:outline-none focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          )}

          {filters.map((f) => (
            <select
              key={f.id}
              aria-label={f.label}
              value={f.value}
              onChange={(e) => {
                setPage(1);
                f.onChange(e.target.value);
              }}
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 transition-colors focus:outline-none focus:border-indigo-500/70 focus:ring-2 focus:ring-indigo-500/20"
            >
              {f.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ))}
        </div>

        <div className="text-[11px] font-mono text-zinc-500">
          {sorted.length} record{sorted.length === 1 ? '' : 's'}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/80 text-zinc-400">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    aria-sort={
                      col.sortable
                        ? sortCol === col.key
                          ? sortDir === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                        : undefined
                    }
                    className={`py-2 px-3.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500 whitespace-nowrap ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-zinc-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 rounded"
                      >
                        <span>{col.label}</span>
                        <ArrowUpDown size={11} className={sortCol === col.key ? 'text-indigo-400' : 'text-zinc-600'} />
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {loading && pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-10 text-center text-zinc-500">
                    <span className="inline-flex items-center gap-2">
                      <span className="w-3.5 h-3.5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                      Loading records...
                    </span>
                  </td>
                </tr>
              ) : pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-10 text-center text-zinc-500">
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                pagedRows.map((row, idx) => (
                  <tr
                    key={rowKey(row, idx)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`${
                      onRowClick ? 'cursor-pointer' : ''
                    } hover:bg-zinc-800/40 transition-colors duration-150`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`py-2 px-3.5 align-middle ${col.align === 'right' ? 'text-right' : 'text-left'} ${
                          col.numeric ? 'tabular-nums' : ''
                        }`}
                      >
                        {col.render ? col.render(row) : row?.[col.key]}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-zinc-400 pt-1">
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50"
              aria-label="Next page"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

