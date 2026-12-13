import React, { useMemo, useState, useRef, useCallback } from 'react';
import {
  Search,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
} from 'lucide-react';

const STATUS_STYLE_MAP = {
  active: { dot: 'bg-ok', text: 'text-ok' },
  paid: { dot: 'bg-ok', text: 'text-ok' },
  succeeded: { dot: 'bg-ok', text: 'text-ok' },
  success: { dot: 'bg-ok', text: 'text-ok' },
  completed: { dot: 'bg-ok', text: 'text-ok' },
  published: { dot: 'bg-ok', text: 'text-ok' },
  enabled: { dot: 'bg-ok', text: 'text-ok' },
  healthy: { dot: 'bg-ok', text: 'text-ok' },
  online: { dot: 'bg-ok', text: 'text-ok' },
  verified: { dot: 'bg-ok', text: 'text-ok' },
  ok: { dot: 'bg-ok', text: 'text-ok' },

  trial: { dot: 'bg-info', text: 'text-info' },
  scheduled: { dot: 'bg-info', text: 'text-info' },
  running: { dot: 'bg-info', text: 'text-info' },
  processing: { dot: 'bg-info', text: 'text-info' },
  in_progress: { dot: 'bg-info', text: 'text-info' },
  queued: { dot: 'bg-info', text: 'text-info' },
  info: { dot: 'bg-info', text: 'text-info' },

  pending: { dot: 'bg-warn', text: 'text-warn' },
  expiring_soon: { dot: 'bg-warn', text: 'text-warn' },
  past_due: { dot: 'bg-warn', text: 'text-warn' },
  grace: { dot: 'bg-warn', text: 'text-warn' },
  restricted: { dot: 'bg-warn', text: 'text-warn' },
  draft: { dot: 'bg-warn', text: 'text-warn' },
  maintenance: { dot: 'bg-warn', text: 'text-warn' },
  warning: { dot: 'bg-warn', text: 'text-warn' },
  degraded: { dot: 'bg-warn', text: 'text-warn' },

  suspended: { dot: 'bg-danger', text: 'text-danger' },
  revoked: { dot: 'bg-danger', text: 'text-danger' },
  expired: { dot: 'bg-danger', text: 'text-danger' },
  cancelled: { dot: 'bg-danger', text: 'text-danger' },
  canceled: { dot: 'bg-danger', text: 'text-danger' },
  failed: { dot: 'bg-danger', text: 'text-danger' },
  error: { dot: 'bg-danger', text: 'text-danger' },
  disabled: { dot: 'bg-danger', text: 'text-danger' },
  denied: { dot: 'bg-danger', text: 'text-danger' },
  blocked: { dot: 'bg-danger', text: 'text-danger' },
  deleted: { dot: 'bg-danger', text: 'text-danger' },
  offline: { dot: 'bg-danger', text: 'text-danger' },

  archived: { dot: 'bg-ink-muted', text: 'text-ink-muted' },
  inactive: { dot: 'bg-ink-muted', text: 'text-ink-muted' },
  none: { dot: 'bg-ink-muted', text: 'text-ink-muted' },
};

function formatStatusLabel(value) {
  if (!value) return 'Unknown';
  return String(value)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Clean unboxed semantic status indicator (small static state dot + crisp text).
 * Zero candy pill boxes, zero pulsing animations.
 */
export function StatusBadge({ status, label, variant }) {
  const key = String(variant || status || '').trim().toLowerCase();
  const tone = STATUS_STYLE_MAP[key] || { dot: 'bg-ink-muted', text: 'text-ink-secondary' };
  const text = label || formatStatusLabel(status);

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
      <span className={tone.text}>{text}</span>
    </span>
  );
}

export default function DataTable({
  columns = [],
  data = [],
  loading = false,
  searchable = true,
  searchPlaceholder = 'Search records...',
  searchKeys = [],
  pageSize = 15,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or active filters.',
  emptyAction = null,
  toolbarLeft = null,
  toolbarRight = null,
  onRowClick = null,
  rowKey = (row, idx) => row?.id || row?.uid || idx,
  defaultSort = null,
  compact = false,
  virtualizeThreshold = 50,
  rowHeight = 44,
}) {
  const [query, setQuery] = useState('');
  const [sortConfig, setSortConfig] = useState(defaultSort);
  const [page, setPage] = useState(1);
  const [scrollTop, setScrollTop] = useState(0);
  const tbodyRef = useRef(null);
  const containerRef = useRef(null);

  const filteredData = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) => {
      if (searchKeys.length > 0) {
        return searchKeys.some((key) => {
          const val = typeof key === 'function' ? key(row) : row?.[key];
          return String(val ?? '').toLowerCase().includes(q);
        });
      }
      return Object.values(row || {}).some((val) => {
        if (val == null) return false;
        if (typeof val === 'object') {
          try {
            return JSON.stringify(val).toLowerCase().includes(q);
          } catch {
            return false;
          }
        }
        return String(val).toLowerCase().includes(q);
      });
    });
  }, [data, query, searchKeys]);

  const sortedData = useMemo(() => {
    if (!sortConfig?.key) return filteredData;
    const { key, direction } = sortConfig;
    const col = columns.find((c) => c.key === key);
    return [...filteredData].sort((a, b) => {
      const aVal = col?.sortValue ? col.sortValue(a) : a?.[key];
      const bVal = col?.sortValue ? col.sortValue(b) : b?.[key];
      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return 1;
      if (bVal == null) return -1;
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return direction === 'asc' ? aVal - bVal : bVal - aVal;
      }
      const cmp = String(aVal).localeCompare(String(bVal), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return direction === 'asc' ? cmp : -cmp;
    });
  }, [filteredData, sortConfig, columns]);

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedRows = useMemo(
    () => sortedData.slice(startIndex, startIndex + pageSize),
    [sortedData, startIndex, pageSize]
  );

  // Virtualization: when total rows exceed threshold, render only visible rows
  const shouldVirtualize = useMemo(
    () => !loading && sortedData.length > virtualizeThreshold,
    [loading, sortedData.length, virtualizeThreshold]
  );

  const visibleRowCount = useMemo(() => {
    if (!shouldVirtualize || !containerRef.current) return paginatedRows.length;
    const containerHeight = containerRef.current.clientHeight;
    return Math.min(
      paginatedRows.length,
      Math.ceil(containerHeight / rowHeight) + 2 // buffer
    );
  }, [shouldVirtualize, paginatedRows.length, rowHeight]);

  const virtualStartIndex = useMemo(() => {
    if (!shouldVirtualize) return 0;
    return Math.max(0, Math.floor(scrollTop / rowHeight));
  }, [shouldVirtualize, scrollTop, rowHeight]);

  const virtualEndIndex = useMemo(() => {
    if (!shouldVirtualize) return paginatedRows.length;
    return Math.min(paginatedRows.length, virtualStartIndex + visibleRowCount);
  }, [shouldVirtualize, paginatedRows.length, virtualStartIndex, visibleRowCount]);

  const virtualRows = useMemo(() => {
    if (!shouldVirtualize) return paginatedRows;
    return paginatedRows.slice(virtualStartIndex, virtualEndIndex);
  }, [shouldVirtualize, paginatedRows, virtualStartIndex, virtualEndIndex]);

  const totalHeight = shouldVirtualize ? paginatedRows.length * rowHeight : 'auto';
  const offsetY = shouldVirtualize ? virtualStartIndex * rowHeight : 0;

  const handleScroll = useCallback((e) => {
    setScrollTop(e.target.scrollTop);
  }, []);

  const handleSort = (col) => {
    if (!col.sortable) return;
    setSortConfig((prev) => {
      if (prev?.key === col.key) {
        if (prev.direction === 'asc') return { key: col.key, direction: 'desc' };
        return null;
      }
      return { key: col.key, direction: 'asc' };
    });
    setPage(1);
  };

  const hasToolbar = searchable || toolbarLeft || toolbarRight;
  const cellPad = compact ? 'px-3.5 py-2' : 'px-4 py-3';

  return (
    <div className="panel overflow-hidden">
      {hasToolbar && (
        <div className="px-4 py-3 border-b border-line flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
            {searchable && (
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full bg-elevated border border-line rounded-lg pl-8 pr-8 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none transition-colors"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setPage(1);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-ink-muted hover:text-ink"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {toolbarLeft}
          </div>
          {toolbarRight && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {toolbarRight}
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto" ref={containerRef} onScroll={handleScroll}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-line bg-subtle/60">
              {columns.map((col) => {
                const isSorted = sortConfig?.key === col.key;
                return (
                  <th
                    key={col.key || col.label}
                    scope="col"
                    className={`px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted whitespace-nowrap select-none ${
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                    } ${col.headerClassName || ''}`}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col)}
                        className={`inline-flex items-center gap-1 hover:text-ink transition-colors ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sortConfig.direction === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-brand" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-brand" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-40" />
                        )}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody
            ref={tbodyRef}
            className="divide-y divide-line"
            style={{ height: totalHeight, transform: shouldVirtualize ? `translateY(${offsetY}px)` : undefined }}
          >
            {loading ? (
              Array.from({ length: Math.min(pageSize, 6) }).map((_, idx) => (
                <tr key={`skeleton-${idx}`}>
                  {columns.map((col, cIdx) => (
                    <td key={`${idx}-${cIdx}`} className={cellPad}>
                      <div
                        className="h-4 rounded bg-subtle animate-pulse"
                        style={{ width: `${55 + ((idx * 17 + cIdx * 23) % 35)}%` }}
                      />
                    </td>
                  ))}
                </tr>
              ))
            ) : paginatedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-12 text-center">
                  <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                    <div className="w-10 h-10 rounded-xl bg-subtle border border-line flex items-center justify-center mb-3">
                      <Inbox className="w-5 h-5 text-ink-muted" />
                    </div>
                    <p className="text-sm font-medium text-ink">{emptyTitle}</p>
                    <p className="text-xs text-ink-secondary mt-1">{emptyDescription}</p>
                    {emptyAction && <div className="mt-4">{emptyAction}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              virtualRows.map((row, idx) => {
                const actualIndex = virtualStartIndex + idx;
                const key = typeof rowKey === 'function' ? rowKey(row, startIndex + actualIndex) : row?.[rowKey] ?? actualIndex;
                return (
                  <tr
                    key={key}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`transition-colors duration-100 hover:bg-hover/65 ${
                      onRowClick ? 'cursor-pointer' : ''
                    }`}
                    style={{ height: shouldVirtualize ? `${rowHeight}px` : undefined }}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key || col.label}
                        className={`${cellPad} text-sm text-ink align-middle ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                        } ${col.cellClassName || ''}`}
                      >
                        {col.render ? col.render(row, startIndex + actualIndex) : row?.[col.key] ?? '—'}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {!loading && sortedData.length > 0 && (
        <div className="px-4 py-2.5 border-t border-line bg-subtle/40 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary">
          <span className="tabular-nums">
            Showing <strong className="font-medium text-ink">{startIndex + 1}</strong>–
            <strong className="font-medium text-ink">
              {Math.min(startIndex + pageSize, sortedData.length)}
            </strong>{' '}
            of <strong className="font-medium text-ink">{sortedData.length}</strong>
          </span>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                aria-label="Previous page"
                className="btn btn-sm btn-secondary px-2"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <span className="px-2 tabular-nums text-ink-secondary">
                Page <strong className="font-medium text-ink">{safePage}</strong> / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                aria-label="Next page"
                className="btn btn-sm btn-secondary px-2"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
