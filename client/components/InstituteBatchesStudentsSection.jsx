import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Layers, Users, X } from 'lucide-react';
import { StatusBadge } from './DataTable';
import DetailsDialog from './DetailsDialog';

export default function InstituteBatchesStudentsSection({ instituteId }) {
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedBatchId, setSelectedBatchId] = useState('all');
  const [search, setSearch] = useState('');
  const [showStudentDetails, setShowStudentDetails] = useState(false);
  const [currentStudent, setCurrentStudent] = useState(null);
  const studentDetails = showStudentDetails ? (
    <DetailsDialog
      isOpen={showStudentDetails}
      onClose={() => setShowStudentDetails(false)}
      title="Student Details"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4">
        <div>
          <span className="text-ink-muted block text-xs">Name</span>
          <p className="font-medium text-ink mt-0.5">{currentStudent?.name}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Student ID</span>
          <p className="font-mono text-ink mt-0.5">{currentStudent?.studentId}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Batch</span>
          <p className="text-ink mt-0.5">{currentStudent?.batch}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Roll No.</span>
          <p className="font-mono text-ink mt-0.5">{currentStudent?.rollNo}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Phone</span>
          <p className="text-ink mt-0.5">{currentStudent?.phone}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Parent Phone</span>
          <p className="text-ink mt-0.5">{currentStudent?.parentPhone}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Email</span>
          <p className="text-ink mt-0.5">{currentStudent?.email}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Fee Status</span>
          <p className="text-ink mt-0.5">{currentStudent?.feeStatus}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Admission Date</span>
          <p className="text-ink mt-0.5">{currentStudent?.admissionDate}</p>
        </div>
        <div>
          <span className="text-ink-muted block text-xs">Status</span>
          <p className="text-ink mt-0.5">{currentStudent?.status}</p>
        </div>
      </div>
    </DetailsDialog>
  ) : null;

  const fetchData = async () => {
    if (!instituteId) return;
    setLoading(true);
    setError(null);
    try {
      const [batchRes, studentRes] = await Promise.all([
        fetch(`/api/institutes/${encodeURIComponent(instituteId)}/data/batches`),
        fetch(`/api/institutes/${encodeURIComponent(instituteId)}/data/students`),
      ]);
      const batchJson = await batchRes.json();
      const studentJson = await studentRes.json();
      if (!batchRes.ok || batchJson.success === false) {
        throw new Error(batchJson.error || 'Failed to load batches');
      }
      if (!studentRes.ok || studentJson.success === false) {
        throw new Error(studentJson.error || 'Failed to load students');
      }
      setBatches(Array.isArray(batchJson.records) ? batchJson.records : []);
      setStudents(Array.isArray(studentJson.records) ? studentJson.records : []);
    } catch (err) {
      setError(err.message || 'Unable to load batches and students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedBatchId('all');
    setSearch('');
    fetchData();
  }, [instituteId]);

  const batchMap = useMemo(() => {
    const map = new Map();
    for (const batch of batches) {
      map.set(String(batch.id || batch.batchId), batch);
    }
    return map;
  }, [batches]);

  const studentCounts = useMemo(() => {
    const counts = new Map();
    for (const s of students) {
      const ids = Array.isArray(s.batchIds)
        ? s.batchIds
        : s.batchId
        ? [s.batchId]
        : [];
      for (const bId of ids) {
        const key = String(bId);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return counts;
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (selectedBatchId !== 'all') {
        const ids = Array.isArray(s.batchIds)
          ? s.batchIds.map(String)
          : s.batchId
          ? [String(s.batchId)]
          : [];
        if (!ids.includes(String(selectedBatchId))) return false;
      }
      if (!q) return true;
      const haystack = [
        s.name,
        s.fullName,
        s.email,
        s.phone,
        s.rollNumber,
        s.studentId,
        s.id,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [students, selectedBatchId, search]);

  if (error) {
    return (
      <div className="panel p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-danger/30">
        <div>
          <p className="text-sm font-medium text-danger">Failed to load roster</p>
          <p className="text-xs text-ink-secondary mt-0.5">{error}</p>
        </div>
        <button type="button" onClick={fetchData} className="btn btn-sm btn-secondary">
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Batches Filter Rail */}
      <div className="lg:col-span-4 panel overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-ink-muted" />
            <h3 className="text-sm font-semibold text-ink">Batches</h3>
            <span className="text-xs font-mono text-ink-muted tabular-nums">({batches.length})</span>
          </div>
          <button
            type="button"
            onClick={fetchData}
            disabled={loading}
            className="btn btn-sm btn-ghost px-2"
            title="Refresh roster"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="divide-y divide-line max-h-[480px] overflow-y-auto">
          <button
            type="button"
            onClick={() => setSelectedBatchId('all')}
            className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors ${
              selectedBatchId === 'all' ? 'bg-brand/10 text-brand' : 'hover:bg-hover text-ink'
            }`}
          >
            <span className="text-sm font-medium">All Students</span>
            <span className="text-xs font-mono tabular-nums text-ink-secondary">
              {students.length}
            </span>
          </button>

          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="px-4 py-3 space-y-2">
                <div className="h-3.5 w-36 bg-subtle rounded animate-pulse" />
                <div className="h-3 w-20 bg-subtle rounded animate-pulse" />
              </div>
            ))
          ) : batches.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-ink-muted">
              No batches configured for this institute.
            </div>
          ) : (
            batches.map((batch) => {
              const id = String(batch.id || batch.batchId);
              const isSelected = selectedBatchId === id;
              const count = studentCounts.get(id) ?? batch.studentCount ?? 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedBatchId(id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-brand/10' : 'hover:bg-hover'
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium truncate ${
                        isSelected ? 'text-brand' : 'text-ink'
                      }`}
                    >
                      {batch.name || batch.title || id}
                    </p>
                    <p className="text-xs text-ink-muted truncate mt-0.5">
                      {batch.subject || batch.course || batch.schedule || id}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-ink-secondary shrink-0">
                    {count}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Students Directory */}
      <div className="lg:col-span-8 panel overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-ink-muted" />
            <h3 className="text-sm font-semibold text-ink">
              {selectedBatchId === 'all'
                ? 'All Students'
                : batchMap.get(selectedBatchId)?.name || 'Batch Students'}
            </h3>
            <span className="text-xs font-mono text-ink-muted tabular-nums">
              ({filteredStudents.length})
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, roll..."
              className="w-full bg-elevated border border-line rounded-lg pl-8 pr-7 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-subtle border-b border-line">
              <tr>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Student
                </th>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Contact
                </th>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Batch
                </th>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-4 py-3"><div className="h-3.5 w-32 bg-subtle rounded animate-pulse" /></td>
                    <td className="px-4 py-3"><div className="h-3.5 w-28 bg-subtle rounded animate-pulse" /></td>
                    <td className="px-4 py-3"><div className="h-3.5 w-24 bg-subtle rounded animate-pulse" /></td>
                    <td className="px-4 py-3"><div className="h-3.5 w-16 bg-subtle rounded animate-pulse" /></td>
                  </tr>
                ))
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-xs text-ink-muted">
                    No students match the current filter.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => {
                  const batchId = student.batchId || (Array.isArray(student.batchIds) ? student.batchIds[0] : null);
                  const batchName = batchId ? batchMap.get(String(batchId))?.name || batchId : 'Unassigned';
                  const studentId = student.studentId || student.id || '—';
                  return (
                    <tr
                      key={student.id || idx}
                      className="hover:bg-hover/60"
                      onClick={() => {
                        setCurrentStudent({
                          name: student.name || student.fullName || 'Unnamed Student',
                          studentId: studentId,
                          batch: batchName,
                          rollNo: student.rollNumber || student.studentId || '—',
                          phone: student.phone || student.mobile || '—',
                          parentPhone: student.parentPhone || '—',
                          email: student.email || '—',
                          feeStatus: student.feeStatus || '—',
                          admissionDate: student.admissionDate || '—',
                          status: student.status || 'active',
                        });
                        setShowStudentDetails(true);
                      }}
                    >
                      <td className="px-4 py-2.5">
                        <p className="text-sm font-medium text-ink">
                          {student.name || student.fullName || 'Unnamed Student'}
                        </p>
                        {(student.rollNumber || student.studentId) && (
                          <p className="text-[11px] font-mono text-ink-muted tabular-nums">
                            {student.rollNumber || student.studentId}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-ink-secondary">
                        <p>{student.phone || student.mobile || '—'}</p>
                        {student.email && <p className="text-ink-muted">{student.email}</p>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-ink-secondary">{batchName}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={student.status || 'active'} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      {studentDetails}
    </div>
  );
}
