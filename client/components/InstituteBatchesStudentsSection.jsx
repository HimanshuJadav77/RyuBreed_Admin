import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Layers,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { StatusBadge } from './DataTable.jsx';

function formatCurrency(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '₹0';
  return `₹${num.toLocaleString('en-IN')}`;
}

function formatAnyValue(val) {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'object') {
    if (typeof val._seconds === 'number') {
      return new Date(val._seconds * 1000).toLocaleString();
    }
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

export default function InstituteBatchesStudentsSection({ institute }) {
  const instId = institute ? institute.id || institute._id || '' : '';
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [viewMode, setViewMode] = useState('batches'); // 'batches' | 'students'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBatchFilter, setSelectedBatchFilter] = useState('all');
  const [expandedBatches, setExpandedBatches] = useState({});
  const [expandedStudentId, setExpandedStudentId] = useState(null);

  const loadData = useCallback(async () => {
    if (!instId) return;
    setLoading(true);
    setError(null);
    try {
      const [batchesRes, studentsRes] = await Promise.all([
        fetch(`/api/institutes/${encodeURIComponent(instId)}/data/batches`, {
          headers: { Accept: 'application/json' },
        }),
        fetch(`/api/institutes/${encodeURIComponent(instId)}/data/students`, {
          headers: { Accept: 'application/json' },
        }),
      ]);

      const [batchesJson, studentsJson] = await Promise.all([
        batchesRes.json(),
        studentsRes.json(),
      ]);

      if (!batchesRes.ok || batchesJson.success === false) {
        throw new Error(batchesJson.error || 'Failed to load batches.');
      }
      if (!studentsRes.ok || studentsJson.success === false) {
        throw new Error(studentsJson.error || 'Failed to load students.');
      }

      const loadedBatches = Array.isArray(batchesJson.records) ? batchesJson.records : [];
      const loadedStudents = Array.isArray(studentsJson.records) ? studentsJson.records : [];
      setBatches(loadedBatches);
      setStudents(loadedStudents);

      if (loadedBatches.length > 0 && loadedBatches.length <= 8) {
        const nextExpanded = {};
        for (const b of loadedBatches) {
          nextExpanded[b.id || b.name] = true;
        }
        setExpandedBatches(nextExpanded);
      }
    } catch (err) {
      setError(err.message || 'Could not load students and batches.');
    } finally {
      setLoading(false);
    }
  }, [instId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const batchByNameLower = useMemo(() => {
    const map = new Map();
    for (const b of batches) {
      if (b.name) map.set(String(b.name).trim().toLowerCase(), b);
    }
    return map;
  }, [batches]);

  const studentsByBatchKey = useMemo(() => {
    const map = new Map();
    for (const s of students) {
      const key = String(s.batch || '').trim().toLowerCase() || '__unassigned__';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    return map;
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      const batchName = String(s.batch || '').trim();
      if (selectedBatchFilter !== 'all') {
        if (selectedBatchFilter === '__unassigned__') {
          if (batchName) return false;
        } else if (batchName.toLowerCase() !== selectedBatchFilter.toLowerCase()) {
          return false;
        }
      }
      if (!q) return true;
      const hay = [
        s.name,
        s.studentId,
        s.rollNo,
        s.batch,
        s.phone,
        s.parentName,
        s.parentPhone,
        s.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [students, searchQuery, selectedBatchFilter]);

  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter((b) => {
      const bKey = String(b.name || '').trim().toLowerCase();
      const bStudents = studentsByBatchKey.get(bKey) || [];
      const batchMatch = [b.name, b.subject, b.teacher, b.room, b.time]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
      const studentMatch = bStudents.some((s) =>
        [s.name, s.studentId, s.rollNo, s.phone, s.parentName, s.parentPhone]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
      return batchMatch || studentMatch;
    });
  }, [batches, studentsByBatchKey, searchQuery]);

  const unassignedStudents = useMemo(() => {
    return students.filter((s) => {
      const bKey = String(s.batch || '').trim().toLowerCase();
      return !bKey || !batchByNameLower.has(bKey);
    });
  }, [students, batchByNameLower]);

  const toggleBatch = (key) => {
    setExpandedBatches((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderStudentDetailPanel = (s, matchedBatch) => (
    <div className="mt-2 pt-2 border-t border-zinc-800/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-[11px] bg-zinc-950/60 p-3 rounded-lg">
      <div>
        <span className="text-zinc-500 block text-[10px]">Record ID</span>
        <span className="font-mono text-zinc-300 break-all">{s.id || '—'}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Student Code</span>
        <span className="font-mono text-zinc-200">{s.studentId || '—'}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Roll No</span>
        <span className="font-mono text-zinc-200">{s.rollNo || '—'}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Batch</span>
        <span className="text-indigo-300 font-medium">
          {s.batch || 'Unassigned'}
          {matchedBatch?.subject ? ` (${matchedBatch.subject})` : ''}
        </span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Student Phone</span>
        <span className="text-zinc-200">{s.phone || '—'}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Parent / Guardian</span>
        <span className="text-zinc-200">{s.parentName || '—'}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Parent Phone</span>
        <span className="text-zinc-200">{s.parentPhone || '—'}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Attendance</span>
        <span className="text-zinc-200">
          {s.attendancePct !== undefined && s.attendancePct !== null ? `${s.attendancePct}%` : '—'}
          {s.attendanceToday ? ` • Today: ${s.attendanceToday}` : ''}
        </span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Fee Paid</span>
        <span className="text-emerald-400 font-medium">{formatCurrency(s.feePaid)}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Fee Due</span>
        <span className={Number(s.feeDue) > 0 ? 'text-amber-400 font-medium' : 'text-zinc-300'}>
          {formatCurrency(s.feeDue)}
        </span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Recent Rank</span>
        <span className="text-zinc-200">{formatAnyValue(s.recentRank)}</span>
      </div>
      <div>
        <span className="text-zinc-500 block text-[10px]">Last Synced / Modified</span>
        <span className="text-zinc-400">
          {s.syncedAt
            ? formatAnyValue(s.syncedAt)
            : s.lastModified
              ? new Date(Number(s.lastModified)).toLocaleString()
              : '—'}
        </span>
      </div>
    </div>
  );

  const renderStudentsTable = (rows, showBatchCol = true) => {
    if (rows.length === 0) {
      return (
        <div className="p-4 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-lg">
          No students match the current filter.
        </div>
      );
    }

    return (
      <div className="overflow-x-auto border border-zinc-800 rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-zinc-950/80 text-zinc-400 text-[10px] uppercase tracking-wider font-mono border-b border-zinc-800">
            <tr>
              <th className="py-2 px-3">Student</th>
              <th className="py-2 px-3">Roll / Code</th>
              {showBatchCol && <th className="py-2 px-3">Batch</th>}
              <th className="py-2 px-3">Contact & Parent</th>
              <th className="py-2 px-3">Attendance</th>
              <th className="py-2 px-3">Fees (Paid / Due)</th>
              <th className="py-2 px-3">Status</th>
              <th className="py-2 px-3 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 bg-zinc-950/30">
            {rows.map((s) => {
              const matchedBatch = batchByNameLower.get(String(s.batch || '').trim().toLowerCase());
              const isExpanded = expandedStudentId === s.id;
              return (
                <React.Fragment key={s.id}>
                  <tr className="hover:bg-zinc-900/60 transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-zinc-100">{s.name || 'Unnamed'}</div>
                      {s.recentRank !== undefined && s.recentRank !== null && s.recentRank !== '' && (
                        <div className="text-[10px] text-zinc-500">Rank: {s.recentRank}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-300">
                      <div>Roll: {s.rollNo || '—'}</div>
                      <div className="text-[10px] text-zinc-500">{s.studentId || s.id}</div>
                    </td>
                    {showBatchCol && (
                      <td className="py-2.5 px-3">
                        {s.batch ? (
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[11px] font-medium">
                              {s.batch}
                            </span>
                            {matchedBatch && (
                              <div className="text-[10px] text-zinc-500 mt-0.5">
                                {[matchedBatch.subject, matchedBatch.time].filter(Boolean).join(' • ')}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-500">Unassigned</span>
                        )}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-[11px]">
                      <div className="text-zinc-200 flex items-center gap-1">
                        <Phone size={11} className="text-zinc-500" /> {s.phone || '—'}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Parent: {s.parentName || '—'} {s.parentPhone ? `(${s.parentPhone})` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <div className="text-zinc-200 font-medium">
                        {s.attendancePct !== undefined && s.attendancePct !== null
                          ? `${s.attendancePct}%`
                          : '—'}
                      </div>
                      {s.attendanceToday && (
                        <div className="text-[10px] text-zinc-500">Today: {s.attendanceToday}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      <div className="text-emerald-400">Paid: {formatCurrency(s.feePaid)}</div>
                      <div className={Number(s.feeDue) > 0 ? 'text-amber-400' : 'text-zinc-500'}>
                        Due: {formatCurrency(s.feeDue)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={s.status || 'active'}>{s.status || 'active'}</StatusBadge>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => setExpandedStudentId(isExpanded ? null : s.id)}
                        className="px-2 py-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-[11px] text-zinc-300"
                      >
                        {isExpanded ? 'Hide' : 'All details'}
                      </button>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr>
                      <td colSpan={showBatchCol ? 8 : 7} className="p-2 bg-zinc-900/40">
                        {renderStudentDetailPanel(s, matchedBatch)}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border border-zinc-800 bg-zinc-950/60">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('batches')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              viewMode === 'batches'
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
            }`}
          >
            <Layers size={13} />
            Batches & Students ({batches.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('students')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              viewMode === 'students'
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
            }`}
          >
            <Users size={13} />
            All Students ({students.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search batch, student, roll, phone..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 placeholder:text-zinc-500"
            />
          </div>

          {viewMode === 'students' && (
            <select
              value={selectedBatchFilter}
              onChange={(e) => setSelectedBatchFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-200"
            >
              <option value="all">All Batches</option>
              {batches.map((b) => (
                <option key={b.id || b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
              {unassignedStudents.length > 0 && (
                <option value="__unassigned__">Unassigned / Other</option>
              )}
            </select>
          )}

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-300 disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-zinc-400">
          Loading batches and students...
        </div>
      ) : viewMode === 'batches' ? (
        <div className="space-y-3">
          {filteredBatches.length === 0 && unassignedStudents.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-lg">
              No batches found for this institute.
            </div>
          ) : (
            <>
              {filteredBatches.map((batch) => {
                const batchKey = batch.id || batch.name;
                const isExpanded = Boolean(expandedBatches[batchKey]);
                const batchStudents =
                  studentsByBatchKey.get(String(batch.name || '').trim().toLowerCase()) || [];
                const q = searchQuery.trim().toLowerCase();
                const visibleStudents = q
                  ? batchStudents.filter((s) =>
                      [s.name, s.studentId, s.rollNo, s.phone, s.parentName, s.parentPhone, batch.name]
                        .filter(Boolean)
                        .join(' ')
                        .toLowerCase()
                        .includes(q)
                    )
                  : batchStudents;

                return (
                  <div
                    key={batchKey}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/60 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleBatch(batchKey)}
                      className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-900/60 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isExpanded ? (
                          <ChevronDown size={15} className="text-zinc-400 shrink-0" />
                        ) : (
                          <ChevronRight size={15} className="text-zinc-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-zinc-100">{batch.name}</span>
                            {batch.subject && (
                              <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px]">
                                {batch.subject}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            {[
                              batch.time && `Time: ${batch.time}`,
                              batch.room && `Room: ${batch.room}`,
                              batch.teacher && `Teacher: ${batch.teacher}`,
                            ]
                              .filter(Boolean)
                              .join(' • ') || 'No schedule details'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[11px] font-medium">
                          <UserCheck size={12} />
                          {batchStudents.length} student{batchStudents.length === 1 ? '' : 's'}
                          {batch.capacity ? ` / ${batch.capacity}` : ''}
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-4 pt-1 border-t border-zinc-800/70">
                        {renderStudentsTable(visibleStudents, true)}
                      </div>
                    )}
                  </div>
                );
              })}

              {unassignedStudents.length > 0 && (
                <div className="rounded-lg border border-amber-900/40 bg-zinc-950/60 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-amber-300">
                      Students with Unmatched / Unassigned Batch ({unassignedStudents.length})
                    </span>
                  </div>
                  <div className="p-3">{renderStudentsTable(unassignedStudents, true)}</div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        renderStudentsTable(filteredStudents, true)
      )}
    </div>
  );
}
