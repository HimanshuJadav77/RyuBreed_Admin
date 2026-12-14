import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Layers, Users, X, Plus, Edit3, Trash2, Save, Loader2, Eye } from 'lucide-react';
import { StatusBadge } from './DataTable';
import DetailsDialog from './DetailsDialog';
import Modal, { ConfirmDialog } from './Modal';

function parseAdmissionDateToIsoDay(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  let d = null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    d = new Date(raw);
  } else if (typeof raw === 'object') {
    const sec = raw._seconds ?? raw.seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      d = new Date(sec * 1000);
    }
  } else {
    const str = String(raw).trim();
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
    if (dateOnly) return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    if (/^\d+$/.test(str)) {
      d = new Date(Number(str));
    } else {
      d = new Date(str);
    }
  }
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatAdmissionDateDisplay(raw) {
  const isoDay = parseAdmissionDateToIsoDay(raw);
  if (!isoDay) return '—';
  const [y, m, d] = isoDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function normalizeIndianMobileInput(raw) {
  return String(raw ?? '').replace(/[\s\-()]/g, '');
}

function validateOptionalIndianMobile(raw, label) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const cleaned = normalizeIndianMobileInput(raw);
  if (!/^\d{10}$/.test(cleaned)) {
    return `${label} must be an exact 10-digit mobile number`;
  }
  return null;
}

function formatBatchSchedule(batch) {
  const st = String(batch?.startTime || '').trim();
  const et = String(batch?.endTime || '').trim();
  if (st && et) return `${st} - ${et}`;
  if (st) return st;
  if (et) return et;
  return String(batch?.time || '').trim() || 'Timing not set';
}

function validateBatchTimesInput(data) {
  const st = String(data?.startTime || '').trim();
  const et = String(data?.endTime || '').trim();
  if (!st && !et) return null;
  if (!st || !et) return 'Both Start Time and End Time are required together';
  const hhmm = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const ms = hhmm.exec(st);
  const me = hhmm.exec(et);
  if (!ms || !me) return 'Start Time and End Time must be valid HH:mm times';
  const startMins = Number(ms[1]) * 60 + Number(ms[2]);
  const endMins = Number(me[1]) * 60 + Number(me[2]);
  if (endMins <= startMins) return 'End Time must be later than Start Time';
  return null;
}

const BATCH_FIELDS = [
  { key: 'name', label: 'Batch Name', type: 'text', required: true },
  { key: 'subject', label: 'Subject', type: 'text', required: true },
  { key: 'startTime', label: 'Start Time', type: 'time', required: false },
  { key: 'endTime', label: 'End Time', type: 'time', required: false },
  { key: 'teacherId', label: 'Teacher ID', type: 'text', required: false },
  { key: 'capacity', label: 'Capacity', type: 'number', required: false, min: 1 },
];

const STUDENT_FIELDS = [
  { key: 'name', label: 'Full Name', type: 'text', required: true },
  { key: 'studentId', label: 'Student ID', type: 'text', required: true },
  { key: 'email', label: 'Email', type: 'email', required: false },
  { key: 'phone', label: 'Phone', type: 'tel', required: false },
  { key: 'parentPhone', label: 'Parent Phone', type: 'tel', required: false },
  { key: 'batchId', label: 'Batch ID', type: 'text', required: false },
  { key: 'rollNumber', label: 'Roll Number', type: 'text', required: false },
  { key: 'admissionDate', label: 'Admission Date', type: 'date', required: false, default: new Date().toISOString().slice(0, 10) },
  { key: 'status', label: 'Status', type: 'select', required: false, options: ['active', 'inactive', 'graduated', 'transferred'] },
];

export default function InstituteBatchesStudentsSection({ instituteId, csrfToken, onNotify }) {
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedBatchId, setSelectedBatchId] = useState('all');
  const [search, setSearch] = useState('');
  const [showStudentDetails, setShowStudentDetails] = useState(false);
  const [currentStudent, setCurrentStudent] = useState(null);

  // CUD modals for batches
  const [createBatchOpen, setCreateBatchOpen] = useState(false);
  const [editBatchOpen, setEditBatchOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);
  const [deleteBatchConfirm, setDeleteBatchConfirm] = useState(null);
  const [showBatchDetails, setShowBatchDetails] = useState(null);

  // CUD modals for students
  const [createStudentOpen, setCreateStudentOpen] = useState(false);
  const [editStudentOpen, setEditStudentOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [deleteStudentConfirm, setDeleteStudentConfirm] = useState(null);

  const [actionLoading, setActionLoading] = useState(false);
  const [formData, setFormData] = useState({});

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!instituteId) return;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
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
      if (!silent) {
        setError(err.message || 'Unable to load batches and students');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [instituteId]);

  useEffect(() => {
    setSelectedBatchId('all');
    setSearch('');
    fetchData();
  }, [instituteId, fetchData]);

  useEffect(() => {
    if (!instituteId || typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`/api/institutes/${encodeURIComponent(instituteId)}/data/stream`);
    const onChange = (evt) => {
      try {
        const payload = JSON.parse(evt.data || '{}');
        if (['batches', 'students', 'feeStructures', 'feePayments', 'attendance'].includes(payload.entity)) {
          fetchData({ silent: true });
        }
      } catch {
        fetchData({ silent: true });
      }
    };
    es.addEventListener('change', onChange);
    return () => {
      es.removeEventListener('change', onChange);
      es.close();
    };
  }, [instituteId, fetchData]);

  const batchMap = useMemo(() => {
    const map = new Map();
    for (const batch of batches) {
      map.set(String(batch.id || batch.batchId), batch);
    }
    return map;
  }, [batches]);

  const batchByNameMap = useMemo(() => {
    const map = new Map();
    const counts = new Map();
    for (const batch of batches) {
      const key = String(batch.name || '').trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
      map.set(key, batch);
    }
    for (const [k, c] of counts.entries()) {
      if (c > 1) map.delete(k); // Only resolve unambiguous batch names
    }
    return map;
  }, [batches]);

  const resolveStudentBatch = useCallback((student) => {
    const rawId = student.batchId || (Array.isArray(student.batchIds) ? student.batchIds[0] : null);
    if (rawId && batchMap.has(String(rawId))) {
      const b = batchMap.get(String(rawId));
      return { id: String(b.id || b.batchId), name: b.name || String(rawId) };
    }
    const rawName = String(student.batch || '').trim();
    if (rawName) {
      const byName = batchByNameMap.get(rawName.toLowerCase());
      if (byName) {
        return { id: String(byName.id || byName.batchId), name: byName.name || rawName };
      }
      return { id: rawId ? String(rawId) : null, name: rawName };
    }
    if (rawId) {
      return { id: String(rawId), name: String(rawId) };
    }
    return { id: null, name: 'Unassigned' };
  }, [batchMap, batchByNameMap]);

  const studentCounts = useMemo(() => {
    const counts = new Map();
    for (const s of students) {
      if (String(s.status || 'active').trim().toLowerCase() !== 'active') continue;
      const resolved = resolveStudentBatch(s);
      if (resolved.id) {
        counts.set(resolved.id, (counts.get(resolved.id) || 0) + 1);
      }
    }
    return counts;
  }, [students, resolveStudentBatch]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (selectedBatchId !== 'all') {
        const resolved = resolveStudentBatch(s);
        if (resolved.id !== String(selectedBatchId)) return false;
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

  // CUD Operations for Batches
  const buildBatchPayload = () => {
    for (const field of BATCH_FIELDS) {
      if (field.required && (!formData[field.key] || String(formData[field.key]).trim() === '')) {
        onNotify?.(`${field.label} is required`, 'warning');
        return null;
      }
    }
    const timeErr = validateBatchTimesInput(formData);
    if (timeErr) {
      onNotify?.(timeErr, 'warning');
      return null;
    }
    const st = String(formData.startTime || '').trim();
    const et = String(formData.endTime || '').trim();
    const payload = { ...formData, startTime: st, endTime: et };
    if (st && et) {
      payload.time = `${st} - ${et}`;
    }
    return payload;
  };

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    const payload = buildBatchPayload();
    if (!payload) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/batches`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken || '' },
          credentials: 'same-origin',
          body: JSON.stringify({ ...payload, _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || 'Create failed');
      onNotify?.('Batch created successfully', 'success');
      setCreateBatchOpen(false);
      setFormData({});
      fetchData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to create batch', 'error');
    } finally { setActionLoading(false); }
  };

  const handleEditBatch = async (e) => {
    e.preventDefault();
    const payload = buildBatchPayload();
    if (!payload) return;
    if (!editingBatch?.id) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/batches/${encodeURIComponent(editingBatch.id)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken || '' },
          credentials: 'same-origin',
          body: JSON.stringify({ ...payload, _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || 'Update failed');
      onNotify?.('Batch updated successfully', 'success');
      setEditBatchOpen(false);
      setEditingBatch(null);
      setFormData({});
      fetchData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to update batch', 'error');
    } finally { setActionLoading(false); }
  };

  const handleDeleteBatch = async () => {
    if (!deleteBatchConfirm) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/batches/${encodeURIComponent(deleteBatchConfirm)}`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken || '' },
          credentials: 'same-origin',
          body: JSON.stringify({ _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || 'Delete failed');
      onNotify?.('Batch deleted successfully', 'success');
      setDeleteBatchConfirm(null);
      fetchData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to delete batch', 'error');
    } finally { setActionLoading(false); }
  };

  const openCreateBatch = () => {
    setFormData({ name: '', subject: '', startTime: '', endTime: '', time: '', teacherId: '', capacity: '' });
    setCreateBatchOpen(true);
  };
  const openEditBatch = (rec) => {
    setEditingBatch(rec);
    setFormData({
      ...rec,
      startTime: rec.startTime || '',
      endTime: rec.endTime || '',
    });
    setEditBatchOpen(true);
  };
  const openDeleteBatchConfirm = (id) => setDeleteBatchConfirm(id);

  // CUD Operations for Students
  const buildValidatedStudentPayload = () => {
    for (const field of STUDENT_FIELDS) {
      if (field.required && (!formData[field.key] || String(formData[field.key]).trim() === '')) {
        onNotify?.(`${field.label} is required`, 'warning');
        return null;
      }
    }
    const phoneErr = validateOptionalIndianMobile(formData.phone, 'Student Phone');
    if (phoneErr) { onNotify?.(phoneErr, 'warning'); return null; }
    const parentPhoneErr = validateOptionalIndianMobile(formData.parentPhone, 'Parent Phone');
    if (parentPhoneErr) { onNotify?.(parentPhoneErr, 'warning'); return null; }

    const payload = { ...formData };
    if (payload.phone !== undefined) payload.phone = normalizeIndianMobileInput(payload.phone);
    if (payload.parentPhone !== undefined) payload.parentPhone = normalizeIndianMobileInput(payload.parentPhone);

    const selectedId = String(payload.batchId || '').trim();
    if (selectedId && batchMap.has(selectedId)) {
      payload.batchId = selectedId;
      payload.batch = batchMap.get(selectedId).name || '';
    } else if (!selectedId) {
      payload.batchId = null;
      payload.batch = '';
    }
    return payload;
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    const payload = buildValidatedStudentPayload();
    if (!payload) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/students`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken || '' },
          credentials: 'same-origin',
          body: JSON.stringify({ ...payload, _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || 'Create failed');
      onNotify?.('Student created successfully', 'success');
      setCreateStudentOpen(false);
      setFormData({});
      fetchData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to create student', 'error');
    } finally { setActionLoading(false); }
  };

  const handleEditStudent = async (e) => {
    e.preventDefault();
    const payload = buildValidatedStudentPayload();
    if (!payload || !editingStudent?.id) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/students/${encodeURIComponent(editingStudent.id)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken || '' },
          credentials: 'same-origin',
          body: JSON.stringify({ ...payload, _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || 'Update failed');
      onNotify?.('Student updated successfully', 'success');
      setEditStudentOpen(false);
      setEditingStudent(null);
      setFormData({});
      fetchData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to update student', 'error');
    } finally { setActionLoading(false); }
  };

  const handleDeleteStudent = async () => {
    if (!deleteStudentConfirm) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/students/${encodeURIComponent(deleteStudentConfirm)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken || '' },
          credentials: 'same-origin',
          body: JSON.stringify({ status: 'inactive', leftOn: new Date().toISOString(), _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) throw new Error(data.error || 'Update failed');
      onNotify?.('Student marked as left; historical records preserved', 'success');
      setDeleteStudentConfirm(null);
      fetchData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to mark student as left', 'error');
    } finally { setActionLoading(false); }
  };

  const openCreateStudent = () => {
    const defaults = { name: '', studentId: '', email: '', phone: '', parentPhone: '', batchId: '', rollNumber: '', admissionDate: new Date().toISOString().slice(0, 10), status: 'active' };
    setFormData(defaults);
    setCreateStudentOpen(true);
  };
  const openEditStudent = (rec) => {
    const resolved = resolveStudentBatch(rec);
    setEditingStudent(rec);
    setFormData({
      ...rec,
      batchId: resolved.id || '',
      rollNumber: rec.rollNo || rec.rollNumber || '',
      admissionDate: parseAdmissionDateToIsoDay(rec.admissionDate),
    });
    setEditStudentOpen(true);
  };
  const openDeleteStudentConfirm = (id) => setDeleteStudentConfirm(id);

  const studentDetails = showStudentDetails ? (
    <DetailsDialog
      isOpen={showStudentDetails}
      onClose={() => setShowStudentDetails(false)}
      title="Student Details"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4">
        <div><span className="text-ink-muted block text-xs">Name</span><p className="font-medium text-ink mt-0.5">{currentStudent?.name}</p></div>
        <div><span className="text-ink-muted block text-xs">Student ID</span><p className="font-mono text-ink mt-0.5">{currentStudent?.studentId}</p></div>
        <div><span className="text-ink-muted block text-xs">Batch</span><p className="text-ink mt-0.5">{currentStudent?.batch}</p></div>
        <div><span className="text-ink-muted block text-xs">Roll No.</span><p className="font-mono text-ink mt-0.5">{currentStudent?.rollNo}</p></div>
        <div><span className="text-ink-muted block text-xs">Phone</span><p className="text-ink mt-0.5">{currentStudent?.phone}</p></div>
        <div><span className="text-ink-muted block text-xs">Parent Phone</span><p className="text-ink mt-0.5">{currentStudent?.parentPhone}</p></div>
        <div><span className="text-ink-muted block text-xs">Email</span><p className="text-ink mt-0.5">{currentStudent?.email}</p></div>
        <div><span className="text-ink-muted block text-xs">Fee Status</span><p className="text-ink mt-0.5">{currentStudent?.feeStatus}</p></div>
        {currentStudent?.feeAccount && (
          <>
            <div><span className="text-ink-muted block text-xs">Monthly Fee / Total Payable</span><p className="text-ink mt-0.5 font-mono text-xs">₹{currentStudent.feeAccount.monthlyFee} × {currentStudent.feeAccount.totalPayableMonths} mo = ₹{currentStudent.feeAccount.totalPayable}</p></div>
            <div><span className="text-ink-muted block text-xs">Months Breakdown</span><p className="text-ink mt-0.5 text-xs">{currentStudent.feeAccount.fullyPaidMonths} paid • {currentStudent.feeAccount.partiallyPaidMonths} partial • {currentStudent.feeAccount.unpaidMonths} unpaid{currentStudent.feeAccount.advancePaidMonths > 0 ? ` • ${currentStudent.feeAccount.advancePaidMonths} advance` : ''}</p></div>
            <div><span className="text-ink-muted block text-xs">Received / Outstanding</span><p className="text-ink mt-0.5 font-mono text-xs">₹{currentStudent.feeAccount.totalReceived} paid • ₹{currentStudent.feeAccount.outstanding} due{currentStudent.feeAccount.advanceCredit > 0 ? ` (₹${currentStudent.feeAccount.advanceCredit} adv)` : ''}</p></div>
          </>
        )}
        <div><span className="text-ink-muted block text-xs">Admission Date</span><p className="text-ink mt-0.5">{currentStudent?.admissionDate}</p></div>
        <div><span className="text-ink-muted block text-xs">Status</span><p className="text-ink mt-0.5">{currentStudent?.status}</p></div>
        {currentStudent?.leftOn && (
          <div><span className="text-ink-muted block text-xs">Left On</span><p className="text-ink mt-0.5">{currentStudent.leftOn}</p></div>
        )}
        <div className="lg:col-span-2 border-t border-line pt-3 mt-1">
          <span className="text-ink-muted block text-xs">Attendance Summary</span>
          {currentStudent?.attendanceSummary?.hasData ? (
            <div className="mt-1 space-y-2">
              <p className="text-ink text-xs font-medium">
                {currentStudent.attendanceSummary.formattedPercentage} • {currentStudent.attendanceSummary.presentCount} Present • {currentStudent.attendanceSummary.absentCount} Absent
                {currentStudent.attendanceSummary.lateCount > 0 ? ` • ${currentStudent.attendanceSummary.lateCount} Late` : ''}
                {currentStudent.attendanceSummary.excusedCount > 0 ? ` • ${currentStudent.attendanceSummary.excusedCount} Excused` : ''}
                {' '}({currentStudent.attendanceSummary.totalSessions} total)
              </p>
              {Array.isArray(currentStudent.attendanceSummary.recentHistory) && currentStudent.attendanceSummary.recentHistory.length > 0 && (
                <div className="max-h-36 overflow-y-auto border border-line rounded-lg divide-y divide-line text-xs">
                  {currentStudent.attendanceSummary.recentHistory.slice(0, 10).map((item, idx) => (
                    <div key={item.id || `${item.date}-${idx}`} className="px-3 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-ink-secondary font-mono">{item.date}{item.batch ? ` • ${item.batch}` : ''}</span>
                      <span className="font-medium text-ink">{item.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-ink-secondary text-xs mt-1">No attendance recorded</p>
          )}
        </div>
      </div>
    </DetailsDialog>
  ) : null;

  if (error) {
    return (
      <div className="panel p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-danger/30">
        <div><p className="text-sm font-medium text-danger">Failed to load roster</p><p className="text-xs text-ink-secondary mt-0.5">{error}</p></div>
        <button type="button" onClick={fetchData} className="btn btn-sm btn-secondary"><RefreshCw className="w-3.5 h-3.5" />Retry</button>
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
          <div className="flex items-center gap-2">
            <button type="button" onClick={fetchData} disabled={loading} className="btn btn-sm btn-ghost px-2" title="Refresh roster">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={openCreateBatch} className="btn btn-sm btn-primary">
              <Plus className="w-3.5 h-3.5" /> Add Batch
            </button>
          </div>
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
            <span className="text-xs font-mono tabular-nums text-ink-secondary">{students.length}</span>
          </button>

          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="px-4 py-3 space-y-2">
                <div className="h-3.5 w-36 bg-subtle rounded animate-pulse" />
                <div className="h-3 w-20 bg-subtle rounded animate-pulse" />
              </div>
            ))
          ) : batches.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-ink-muted">No batches configured for this institute.</div>
          ) : (
            batches.map((batch) => {
              const id = String(batch.id || batch.batchId);
              const isSelected = selectedBatchId === id;
              const count = studentCounts.get(id) ?? batch.studentCount ?? 0;
              return (
                <div key={id}>
                  <button
                    type="button"
                    onClick={() => setSelectedBatchId(id)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-brand/10' : 'hover:bg-hover'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`text-sm font-medium truncate ${isSelected ? 'text-brand' : 'text-ink'}`}>
                        {batch.name || batch.title || id}
                      </p>
                      <p className="text-xs text-ink-muted truncate mt-0.5">
                        {batch.subject || batch.course || batch.schedule || id} • {formatBatchSchedule(batch)}
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-ink-secondary shrink-0">{count}</span>
                  </button>
                  <div className="px-2 py-1 flex items-center gap-1 border-t border-line/50">
                    <button type="button" onClick={(e)=>{e.stopPropagation(); setShowBatchDetails(batch);}} className="btn btn-sm btn-ghost px-2" title="Batch details"><Eye className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={(e)=>{e.stopPropagation(); openEditBatch(batch);}} className="btn btn-sm btn-ghost px-2" title="Edit batch"><Edit3 className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={(e)=>{e.stopPropagation(); openDeleteBatchConfirm(id);}} className="btn btn-sm btn-ghost text-danger px-2" title="Delete batch"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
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
              {selectedBatchId === 'all' ? 'All Students' : batchMap.get(selectedBatchId)?.name || 'Batch Students'}
            </h3>
            <span className="text-xs font-mono text-ink-muted tabular-nums">({filteredStudents.length})</span>
          </div>

          <div className="flex items-center gap-2">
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
                <button type="button" onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink" aria-label="Clear search">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button type="button" onClick={openCreateStudent} className="btn btn-sm btn-primary">
              <Plus className="w-3.5 h-3.5" /> Add Student
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-subtle border-b border-line">
              <tr>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">Student</th>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">Contact</th>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">Batch</th>
                <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-ink-muted">Status</th>
                <th className="px-4 py-2.5 text-right text-[11px] font-medium uppercase tracking-wider text-ink-muted">Actions</th>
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
                    <td className="px-4 py-3"><div className="h-3.5 w-16 ml-auto bg-subtle rounded animate-pulse" /></td>
                  </tr>
                ))
              ) : filteredStudents.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-xs text-ink-muted">No students match the current filter.</td></tr>
              ) : (
                filteredStudents.map((student, idx) => {
                  const resolvedBatch = resolveStudentBatch(student);
                  const batchName = resolvedBatch.name;
                  const studentId = student.studentId || student.id || '—';
                  const admDisplay = formatAdmissionDateDisplay(student.admissionDate);
                  return (
                    <tr
                      key={student.id || idx}
                      className="hover:bg-hover/60"
                      onClick={() => {
                        setCurrentStudent({
                          name: student.name || student.fullName || 'Unnamed Student',
                          studentId: studentId,
                          batch: batchName,
                          rollNo: student.rollNo || student.rollNumber || student.studentId || '—',
                          phone: student.phone || student.mobile || '—',
                          parentPhone: student.parentPhone || '—',
                          email: student.email || '—',
                          feeStatus: student.feeAccount?.statusLabel || student.feeStatus || 'Unpaid',
                          feeAccount: student.feeAccount || null,
                          admissionDate: admDisplay,
                          status: student.status || 'active',
                          leftOn: student.leftOn ? formatAdmissionDateDisplay(student.leftOn) : null,
                        });
                        setShowStudentDetails(true);
                      }}
                    >
                      <td className="px-4 py-2.5">
                        <p className="text-sm font-medium text-ink">{student.name || student.fullName || 'Unnamed Student'}</p>
                        {(student.rollNumber || student.studentId) && (
                          <p className="text-[11px] font-mono text-ink-muted tabular-nums">{student.rollNumber || student.studentId}</p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-ink-secondary">
                        <p>{student.phone || student.mobile || '—'}</p>
                        {student.email && <p className="text-ink-muted">{student.email}</p>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-ink-secondary">{batchName}</td>
                      <td className="px-4 py-2.5"><StatusBadge status={student.status || 'active'} /></td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={(e)=>{e.stopPropagation(); openEditStudent(student);}} className="btn btn-sm btn-ghost px-2"><Edit3 className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={(e)=>{e.stopPropagation(); openDeleteStudentConfirm(student.id);}} className="btn btn-sm btn-ghost text-danger px-2"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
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
      {showBatchDetails && (
        <DetailsDialog
          isOpen={Boolean(showBatchDetails)}
          onClose={() => setShowBatchDetails(null)}
          title="Batch Details"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4">
            <div><span className="text-ink-muted block text-xs">Batch Name</span><p className="font-medium text-ink mt-0.5">{showBatchDetails.name || '—'}</p></div>
            <div><span className="text-ink-muted block text-xs">Subject</span><p className="text-ink mt-0.5">{showBatchDetails.subject || '—'}</p></div>
            <div><span className="text-ink-muted block text-xs">Start Time</span><p className="font-mono text-ink mt-0.5">{showBatchDetails.startTime || 'Not set'}</p></div>
            <div><span className="text-ink-muted block text-xs">End Time</span><p className="font-mono text-ink mt-0.5">{showBatchDetails.endTime || 'Not set'}</p></div>
            <div><span className="text-ink-muted block text-xs">Schedule Display</span><p className="text-ink mt-0.5">{formatBatchSchedule(showBatchDetails)}</p></div>
            <div><span className="text-ink-muted block text-xs">Capacity</span><p className="font-mono text-ink mt-0.5">{showBatchDetails.capacity ?? '—'}</p></div>
            <div><span className="text-ink-muted block text-xs">Teacher / ID</span><p className="text-ink mt-0.5">{showBatchDetails.teacher || showBatchDetails.teacherId || '—'}</p></div>
          </div>
        </DetailsDialog>
      )}

      {/* Create Batch Modal */}
      <Modal isOpen={createBatchOpen} onClose={() => { setCreateBatchOpen(false); setFormData({}); }} title="Add Batch" size="md"
        footer={<><button type="button" onClick={() => { setCreateBatchOpen(false); setFormData({}); }} className="btn btn-md btn-secondary">Cancel</button>
        <button type="button" onClick={handleCreateBatch} disabled={actionLoading} className="btn btn-md btn-primary">{actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {actionLoading ? 'Creating...' : 'Create Batch'}</button></>}
      >
        <form onSubmit={handleCreateBatch} className="space-y-4">
          {BATCH_FIELDS.map(f => (
            <div key={f.key}>
              <label className="field-label">{f.label} {f.required && <span className="text-danger">*</span>}</label>
              {f.type === 'number' ? (
                <input type="number" value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" min={f.min} placeholder={f.placeholder} />
              ) : (
                <input type={f.type} value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" placeholder={f.placeholder} />
              )}
            </div>
          ))}
        </form>
      </Modal>

      {/* Edit Batch Modal */}
      <Modal isOpen={editBatchOpen} onClose={() => { setEditBatchOpen(false); setEditingBatch(null); setFormData({}); }} title="Edit Batch" size="md"
        footer={<><button type="button" onClick={() => { setEditBatchOpen(false); setEditingBatch(null); setFormData({}); }} className="btn btn-md btn-secondary">Cancel</button>
        <button type="button" onClick={handleEditBatch} disabled={actionLoading} className="btn btn-md btn-primary">{actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {actionLoading ? 'Saving...' : 'Save Changes'}</button></>}
      >
        <form onSubmit={handleEditBatch} className="space-y-4">
          {BATCH_FIELDS.map(f => (
            <div key={f.key}>
              <label className="field-label">{f.label} {f.required && <span className="text-danger">*</span>}</label>
              {f.type === 'number' ? (
                <input type="number" value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" min={f.min} placeholder={f.placeholder} />
              ) : (
                <input type={f.type} value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" placeholder={f.placeholder} />
              )}
            </div>
          ))}
        </form>
      </Modal>

      {/* Delete Batch Confirm */}
      <ConfirmDialog isOpen={Boolean(deleteBatchConfirm)} onClose={() => setDeleteBatchConfirm(null)} onConfirm={handleDeleteBatch}
        title="Delete Batch" message="Are you sure you want to delete this batch? This action cannot be undone." confirmLabel="Delete" variant="danger" loading={actionLoading} />

      {/* Create Student Modal */}
      <Modal isOpen={createStudentOpen} onClose={() => { setCreateStudentOpen(false); setFormData({}); }} title="Add Student" size="md"
        footer={<><button type="button" onClick={() => { setCreateStudentOpen(false); setFormData({}); }} className="btn btn-md btn-secondary">Cancel</button>
        <button type="button" onClick={handleCreateStudent} disabled={actionLoading} className="btn btn-md btn-primary">{actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {actionLoading ? 'Creating...' : 'Create Student'}</button></>}
      >
        <form onSubmit={handleCreateStudent} className="space-y-4">
          {STUDENT_FIELDS.map(f => (
            <div key={f.key}>
              <label className="field-label">{f.label} {f.required && <span className="text-danger">*</span>}</label>
              {f.key === 'batchId' ? (
                <select value={formData.batchId||''} onChange={e=>setFormData(d=>({...d, batchId: e.target.value}))} className="field-select w-full">
                  <option value="">Unassigned</option>
                  {batches.map(b => {
                    const bId = String(b.id || b.batchId);
                    return <option key={bId} value={bId}>{b.name || bId}</option>;
                  })}
                </select>
              ) : f.type === 'select' ? (
                <select value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-select w-full">
                  <option value="">Select...</option>
                  {(f.options||[]).map(opt=><option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : f.type === 'date' ? (
                <input type="date" value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" />
              ) : f.type === 'number' ? (
                <input type="number" value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" min={f.min} />
              ) : (
                <input type={f.type} value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" placeholder={f.placeholder} />
              )}
            </div>
          ))}
        </form>
      </Modal>

      {/* Edit Student Modal */}
      <Modal isOpen={editStudentOpen} onClose={() => { setEditStudentOpen(false); setEditingStudent(null); setFormData({}); }} title="Edit Student" size="md"
        footer={<><button type="button" onClick={() => { setEditStudentOpen(false); setEditingStudent(null); setFormData({}); }} className="btn btn-md btn-secondary">Cancel</button>
        <button type="button" onClick={handleEditStudent} disabled={actionLoading} className="btn btn-md btn-primary">{actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {actionLoading ? 'Saving...' : 'Save Changes'}</button></>}
      >
        <form onSubmit={handleEditStudent} className="space-y-4">
          {STUDENT_FIELDS.map(f => (
            <div key={f.key}>
              <label className="field-label">{f.label} {f.required && <span className="text-danger">*</span>}</label>
              {f.key === 'batchId' ? (
                <select value={formData.batchId||''} onChange={e=>setFormData(d=>({...d, batchId: e.target.value}))} className="field-select w-full">
                  <option value="">Unassigned</option>
                  {batches.map(b => {
                    const bId = String(b.id || b.batchId);
                    return <option key={bId} value={bId}>{b.name || bId}</option>;
                  })}
                </select>
              ) : f.type === 'select' ? (
                <select value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-select w-full">
                  <option value="">Select...</option>
                  {(f.options||[]).map(opt=><option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : f.type === 'date' ? (
                <input type="date" value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" />
              ) : f.type === 'number' ? (
                <input type="number" value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" min={f.min} />
              ) : (
                <input type={f.type} value={formData[f.key]||''} onChange={e=>setFormData(d=>({...d,[f.key]:e.target.value}))} className="field-input" placeholder={f.placeholder} />
              )}
            </div>
          ))}
        </form>
      </Modal>

      {/* Mark Student Left Confirm */}
      <ConfirmDialog isOpen={Boolean(deleteStudentConfirm)} onClose={() => setDeleteStudentConfirm(null)} onConfirm={handleDeleteStudent}
        title="Mark Student as Left" message="Mark this student as Inactive/Left? Their Student ID, roll number, attendance, and payment history will be preserved, and their roll number will become available for reuse." confirmLabel="Mark Left" variant="danger" loading={actionLoading} />
    </div>
  );
}