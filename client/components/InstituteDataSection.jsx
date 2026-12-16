import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, RefreshCw, Search, X, Eye, Plus, Edit3, Trash2, Save, Loader2 } from 'lucide-react';
import { StatusBadge } from './DataTable';
import DetailsDialog from './DetailsDialog';
import Modal, { ConfirmDialog } from './Modal';
import { formatDate } from '../utils/format';

const ENTITIES = [
  { key: 'staff', label: 'Staff' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'feeStructures', label: 'Fee Structures' },
  { key: 'feePayments', label: 'Fee Payments' },
  { key: 'homeworks', label: 'Homeworks' },
  { key: 'tests', label: 'Tests' },
];

// Entity-specific field definitions for validation and form generation
const ENTITY_FIELDS = {
  staff: [
    { key: 'name', label: 'Name', type: 'text', required: true },
    { key: 'email', label: 'Email', type: 'email', required: true },
    { key: 'phone', label: 'Phone', type: 'tel', required: false },
    { key: 'role', label: 'Role', type: 'text', required: true },
    { key: 'department', label: 'Department', type: 'text', required: false },
  ],
  attendance: [
    { key: 'studentId', label: 'Student ID', type: 'text', required: true },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'status', label: 'Status', type: 'select', required: true, options: ['Present', 'Absent', 'Late', 'Excused'] },
    { key: 'batchId', label: 'Batch ID', type: 'text', required: false },
    { key: 'notes', label: 'Notes', type: 'textarea', required: false },
  ],
  feeStructures: [
    { key: 'batchId', label: 'Batch', type: 'text', required: false },
    { key: 'name', label: 'Structure Name', type: 'text', required: false },
    { key: 'description', label: 'Description', type: 'textarea', required: false },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, step: 0.01 },
    { key: 'currency', label: 'Currency', type: 'text', required: true, default: 'INR' },
    { key: 'frequency', label: 'Frequency', type: 'select', required: true, options: ['monthly', 'quarterly', 'annually', 'one-time'] },
    { key: 'dueDay', label: 'Due Day', type: 'number', required: false, min: 1, max: 31 },
  ],
  feePayments: [
    { key: 'studentId', label: 'Student ID', type: 'text', required: true },
    { key: 'feeStructureId', label: 'Fee Structure ID', type: 'text', required: true },
    { key: 'amount', label: 'Amount Paid', type: 'number', required: true, min: 0, step: 0.01 },
    { key: 'paymentMethod', label: 'Payment Method', type: 'select', required: true, options: ['cash', 'upi', 'card', 'bank_transfer', 'cheque'] },
    { key: 'paymentDate', label: 'Payment Date', type: 'date', required: true },
    { key: 'receiptNumber', label: 'Receipt Number', type: 'text', required: false },
    { key: 'status', label: 'Status', type: 'select', required: true, options: ['pending', 'completed', 'failed', 'refunded'] },
  ],
  homeworks: [
    { key: 'title', label: 'Title', type: 'text', required: true },
    { key: 'description', label: 'Description', type: 'textarea', required: false },
    { key: 'batchId', label: 'Batch ID', type: 'text', required: true },
    { key: 'assignedDate', label: 'Assigned Date', type: 'date', required: true },
    { key: 'dueDate', label: 'Due Date', type: 'date', required: true },
    { key: 'subject', label: 'Subject', type: 'text', required: false },
  ],
  tests: [
    { key: 'title', label: 'Test Title', type: 'text', required: true },
    { key: 'subject', label: 'Subject', type: 'text', required: true },
    { key: 'batchId', label: 'Batch ID', type: 'text', required: true },
    { key: 'testDate', label: 'Test Date', type: 'date', required: true },
    { key: 'maxMarks', label: 'Max Marks', type: 'number', required: true, min: 1 },
    { key: 'durationMinutes', label: 'Duration (minutes)', type: 'number', required: false, min: 1 },
    { key: 'testType', label: 'Test Type', type: 'select', required: true, options: ['unit', 'midterm', 'final', 'quiz', 'practice'] },
  ],
};

function isDateFieldKey(key) {
  const k = String(key || '');
  return (
    k === 'date' ||
    k === 'deadline' ||
    k === 'lastModified' ||
    k.endsWith('Date') ||
    k.endsWith('At') ||
    k.endsWith('_at') ||
    k.endsWith('_date')
  );
}

function formatFieldLabel(key) {
  return String(key || '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

function formatRupees(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '₹0';
  return `₹${n.toLocaleString('en-IN')}`;
}

export default function InstituteDataSection({ instituteId, csrfToken, onNotify }) {
  const [entity, setEntity] = useState('staff');
  const [records, setRecords] = useState([]);
  const [studentsMap, setStudentsMap] = useState(new Map());
  const [batchesMap, setBatchesMap] = useState(new Map());
  const [batchesList, setBatchesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);

  // CUD modals
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [formData, setFormData] = useState({});

  const loadEntity = useCallback(async (targetEntity = entity, { silent = false } = {}) => {
    if (!instituteId) return;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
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
      if (!silent) {
        setError(err.message || 'Unable to load records');
        setRecords([]);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [instituteId, entity]);

  useEffect(() => {
    if (!instituteId) return;
    let cancelled = false;
    Promise.all([
      fetch(`/api/institutes/${encodeURIComponent(instituteId)}/data/students`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/institutes/${encodeURIComponent(instituteId)}/data/batches`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([sJson, bJson]) => {
      if (cancelled) return;
      const sMap = new Map();
      for (const s of sJson?.records || []) {
        if (s.id) sMap.set(String(s.id), s);
        if (s.studentId) sMap.set(String(s.studentId), s);
      }
      const bMap = new Map();
      const bArr = Array.isArray(bJson?.records) ? bJson.records : [];
      for (const b of bArr) {
        if (b.id) bMap.set(String(b.id), b);
        if (b.batchId) bMap.set(String(b.batchId), b);
        if (b.name) bMap.set(String(b.name).trim().toLowerCase(), b);
      }
      setStudentsMap(sMap);
      setBatchesMap(bMap);
      setBatchesList(bArr);
    });
    return () => {
      cancelled = true;
    };
  }, [instituteId]);

  useEffect(() => {
    setSearch('');
    loadEntity(entity);
  }, [instituteId, entity, loadEntity]);

  useEffect(() => {
    if (!instituteId || typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`/api/institutes/${encodeURIComponent(instituteId)}/data/stream`);
    const onChange = (evt) => {
      try {
        const payload = JSON.parse(evt.data || '{}');
        if (!payload.entity || payload.entity === entity) {
          loadEntity(entity, { silent: true });
        }
      } catch {
        loadEntity(entity, { silent: true });
      }
    };
    es.addEventListener('change', onChange);
    return () => {
      es.removeEventListener('change', onChange);
      es.close();
    };
  }, [instituteId, entity, loadEntity]);

  const enrichedRecords = useMemo(() => {
    const findBatchForRecord = (rec, student) => {
      const candidates = [
        rec.batchId,
        rec.batch,
        rec.batchName,
        student?.batchId,
        student?.batch,
      ].filter(Boolean);

      for (const c of candidates) {
        const str = String(c).trim();
        const found = batchesMap.get(str) || batchesMap.get(str.toLowerCase());
        if (found) return found;
      }

      // Handle IDs like FEE-BAT-17961324 -> match batch ID starting with BAT-17961324
      if (rec.id && String(rec.id).startsWith('FEE-')) {
        const stripped = String(rec.id).slice(4);
        const exact = batchesMap.get(stripped);
        if (exact) return exact;
        const prefixMatch = batchesList.find(
          (b) =>
            (b.id && (String(b.id).startsWith(stripped) || stripped.startsWith(String(b.id)))) ||
            (b.batchId && (String(b.batchId).startsWith(stripped) || stripped.startsWith(String(b.batchId))))
        );
        if (prefixMatch) return prefixMatch;
      }
      return null;
    };

    return records.map((rec) => {
      const student = rec.studentId ? studentsMap.get(String(rec.studentId)) : null;
      const batch = findBatchForRecord(rec, student);

      const resolvedBatchName =
        rec.batchName || rec.batch || batch?.name || student?.batch || null;
      const resolvedStudentName =
        rec.studentName || student?.name || null;

      if (entity === 'staff') {
        const batchNames = Array.isArray(rec.batchIds)
          ? rec.batchIds
              .map((bid) => batchesMap.get(String(bid))?.name || bid)
              .filter(Boolean)
          : [];
        return {
          ...rec,
          batches: batchNames.length > 0 ? batchNames.join(', ') : resolvedBatchName || '—',
        };
      }
      if (entity === 'attendance') {
        return {
          ...rec,
          studentName: resolvedStudentName || rec.studentId || '—',
          batch: resolvedBatchName || '—',
        };
      }
      if (entity === 'feeStructures') {
        const amt = rec.amount ?? (rec.amountPaise ? Number(rec.amountPaise) / 100 : 0);
        return {
          ...rec,
          batchName: resolvedBatchName || '—',
          amount: amt,
        };
      }
      if (entity === 'feePayments') {
        const amt = rec.amount ?? (rec.amountPaise ? Number(rec.amountPaise) / 100 : 0);
        const due = student?.feeDue ?? rec.feeDue ?? 0;
        return {
          ...rec,
          studentName: resolvedStudentName || rec.studentId || '—',
          batch: resolvedBatchName || '—',
          amount: amt,
          feeDue: due,
          receiptNo: rec.receiptNo || rec.receiptNumber || rec.id,
        };
      }
      if (entity === 'homeworks' || entity === 'tests') {
        return {
          ...rec,
          batch: resolvedBatchName || '—',
        };
      }
      return rec;
    });
  }, [records, entity, studentsMap, batchesMap, batchesList]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrichedRecords;
    return enrichedRecords.filter((rec) => {
      try {
        return JSON.stringify(rec).toLowerCase().includes(q);
      } catch {
        return false;
      }
    });
  }, [enrichedRecords, search]);

  const previewKeys = useMemo(() => {
    const entityPreferred = {
      staff: ['name', 'role', 'batches', 'email', 'phone'],
      attendance: ['studentName', 'batch', 'date', 'status'],
      feeStructures: ['batchName', 'amount', 'frequency', 'dueDay'],
      feePayments: ['studentName', 'batch', 'amount', 'feeDue', 'paymentMethod', 'status'],
      homeworks: ['title', 'batch', 'subject', 'deadline'],
      tests: ['title', 'subject', 'batch', 'date'],
    };
    if (entityPreferred[entity]) {
      return entityPreferred[entity];
    }
    const preferred = ['name', 'title', 'email', 'phone', 'role', 'subject', 'status', 'amount', 'date', 'createdAt'];
    const sample = enrichedRecords[0] || {};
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
  }, [enrichedRecords, entity]);

  const renderCellValue = (key, value) => {
    if (value == null || value === '') return <span className="text-ink-muted">—</span>;
    if (key === 'status') {
      return <StatusBadge status={String(value)} />;
    }
    if (key === 'amount' || key === 'feeDue' || key === 'feePaid') {
      return (
        <span className={`font-mono text-xs font-medium ${key === 'feeDue' && Number(value) > 0 ? 'text-warn' : 'text-ink'}`}>
          {formatRupees(value)}
        </span>
      );
    }
    if (isDateFieldKey(key)) {
      const formatted = formatDate(value);
      return <span className="font-mono text-xs tabular-nums text-ink-secondary">{formatted || String(value)}</span>;
    }
    if (typeof value === 'boolean') {
      return <span className="text-xs font-medium">{value ? 'Yes' : 'No'}</span>;
    }
    return <span className="text-xs text-ink truncate block max-w-[220px]">{String(value)}</span>;
  };

  // CUD Operations
  const handleCreate = async (e) => {
    e.preventDefault();
    const fields = ENTITY_FIELDS[entity] || [];
    for (const field of fields) {
      if (field.required && (!formData[field.key] || String(formData[field.key]).trim() === '')) {
        onNotify?.(`${field.label} is required`, 'warning');
        return;
      }
    }
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/${encodeURIComponent(entity)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': csrfToken || '',
          },
          credentials: 'same-origin',
          body: JSON.stringify({ ...formData, _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Create failed');
      }
      onNotify?.(`${ENTITY_FIELDS[entity]?.[0]?.label || 'Record'} created successfully`, 'success');
      setCreateOpen(false);
      setFormData({});
      loadEntity();
    } catch (err) {
      onNotify?.(err.message || 'Failed to create record', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleEdit = async (e) => {
    e.preventDefault();
    const fields = ENTITY_FIELDS[entity] || [];
    for (const field of fields) {
      if (field.required && (!formData[field.key] || String(formData[field.key]).trim() === '')) {
        onNotify?.(`${field.label} is required`, 'warning');
        return;
      }
    }
    if (!editingRecord?.id) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/${encodeURIComponent(entity)}/${encodeURIComponent(editingRecord.id)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': csrfToken || '',
          },
          credentials: 'same-origin',
          body: JSON.stringify({ ...formData, _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Update failed');
      }
      onNotify?.(`${ENTITY_FIELDS[entity]?.[0]?.label || 'Record'} updated successfully`, 'success');
      setEditOpen(false);
      setEditingRecord(null);
      setFormData({});
      loadEntity();
    } catch (err) {
      onNotify?.(err.message || 'Failed to update record', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirm) return;
    setActionLoading(true);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instituteId)}/data/${encodeURIComponent(entity)}/${encodeURIComponent(deleteConfirm)}`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': csrfToken || '',
          },
          credentials: 'same-origin',
          body: JSON.stringify({ _csrf: csrfToken }),
        }
      );
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Delete failed');
      }
      onNotify?.(`${ENTITY_FIELDS[entity]?.[0]?.label || 'Record'} deleted successfully`, 'success');
      setDeleteConfirm(null);
      loadEntity();
    } catch (err) {
      onNotify?.(err.message || 'Failed to delete record', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const openCreate = () => {
    const defaults = {};
    (ENTITY_FIELDS[entity] || []).forEach(f => {
      if (f.default) defaults[f.key] = f.default;
      if (f.type === 'date' && !f.default) defaults[f.key] = new Date().toISOString().slice(0, 10);
    });
    setFormData(defaults);
    setCreateOpen(true);
  };

  const openEdit = (rec) => {
    setEditingRecord(rec);
    setFormData({ ...rec });
    setEditOpen(true);
  };

  const openDeleteConfirm = (id) => setDeleteConfirm(id);

  const currentFields = ENTITY_FIELDS[entity] || [];
  const entityLabel = ENTITIES.find(e => e.key === entity)?.label || entity;

  // Inline full-page: Designed Record Details
  if (selectedRecord) {
    const skipKeys = new Set(['instituteId', 'amountPaise']);
    const entries = Object.entries(selectedRecord).filter(([k]) => !skipKeys.has(k));
    const formatDetailVal = (key, val) => {
      if (val === null || val === undefined || val === '') {
        return <span className="text-ink-muted">—</span>;
      }
      if (key === 'status') {
        return <StatusBadge status={String(val)} />;
      }
      if (typeof val === 'boolean') {
        return <StatusBadge status={val ? 'active' : 'inactive'} label={val ? 'Yes' : 'No'} />;
      }
      if (key === 'amount' || key === 'feeDue' || key === 'feePaid') {
        return <span className="font-mono font-semibold text-ink">{formatRupees(val)}</span>;
      }
      if (isDateFieldKey(key)) {
        const formatted = formatDate(val);
        return <span className="font-mono text-ink">{formatted || String(val)}</span>;
      }
      if (Array.isArray(val)) {
        if (val.length === 0) return <span className="text-ink-muted">None</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {val.map((item, i) => (
              <span key={i} className="px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-mono text-ink">
                {typeof item === 'object' ? JSON.stringify(item) : String(item)}
              </span>
            ))}
          </div>
        );
      }
      if (typeof val === 'object') {
        const sec = val._seconds ?? val.seconds;
        if (typeof sec === 'number') {
          return <span className="font-mono text-ink">{formatDate(sec * 1000)}</span>;
        }
        return <span className="font-mono text-xs text-ink break-all">{JSON.stringify(val)}</span>;
      }
      return <span className="text-ink break-words">{String(val)}</span>;
    };

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-line">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedRecord(null)}
              className="btn btn-sm btn-secondary shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <div className="min-w-0">
              <h3 className="text-base font-display font-semibold text-ink truncate">
                {selectedRecord.studentName ||
                  selectedRecord.name ||
                  selectedRecord.title ||
                  selectedRecord.batchName ||
                  `${entityLabel} Details`}
              </h3>
              <p className="text-xs font-mono text-ink-secondary">
                Collection: {entityLabel} · ID: {selectedRecord.id || '—'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const rec = selectedRecord;
              setSelectedRecord(null);
              openEdit(rec);
            }}
            className="btn btn-sm btn-primary shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit {entityLabel}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {entries.map(([k, v]) => (
            <div key={k} className="panel p-3.5 space-y-1">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                {formatFieldLabel(k)}
              </div>
              <div className="text-sm">{formatDetailVal(k, v)}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Inline full-page: Create / Edit Record
  if (createOpen || editOpen) {
    const isEdit = editOpen;
    return (
      <div className="space-y-5 max-w-2xl">
        <div className="flex items-center gap-3 pb-3 border-b border-line">
          <button
            type="button"
            onClick={() => { setCreateOpen(false); setEditOpen(false); setEditingRecord(null); setFormData({}); }}
            className="btn btn-sm btn-secondary"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <h3 className="text-base font-display font-semibold text-ink">
            {isEdit ? `Edit ${entityLabel}` : `Add ${entityLabel}`}
          </h3>
        </div>

        <form onSubmit={isEdit ? handleEdit : handleCreate} className="panel p-5 space-y-4">
          {currentFields.map((field) => (
            <div key={field.key}>
              <label className="field-label">{field.label} {field.required && <span className="text-danger">*</span>}</label>
              {field.key === 'batchId' ? (
                <select
                  value={formData.batchId || ''}
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    const matched = batchesList.find((b) => String(b.id || b.batchId) === selectedId);
                    setFormData((f) => ({
                      ...f,
                      batchId: selectedId,
                      batchName: matched?.name || f.batchName || '',
                      batch: matched?.name || f.batch || '',
                    }));
                  }}
                  className="field-select w-full"
                >
                  <option value="">Select Batch...</option>
                  {batchesList.map((b) => {
                    const bId = String(b.id || b.batchId);
                    return (
                      <option key={bId} value={bId}>
                        {b.name || bId}{b.subject ? ` (${b.subject})` : ''}
                      </option>
                    );
                  })}
                </select>
              ) : field.type === 'select' ? (
                <select
                  value={formData[field.key] || ''}
                  onChange={(e) => setFormData(f => ({ ...f, [field.key]: e.target.value }))}
                  className="field-select w-full"
                >
                  <option value="">Select...</option>
                  {(field.options || []).map(opt => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              ) : field.type === 'textarea' ? (
                <textarea
                  value={formData[field.key] || ''}
                  onChange={(e) => setFormData(f => ({ ...f, [field.key]: e.target.value }))}
                  rows={3}
                  className="field-input"
                  placeholder={field.placeholder}
                />
              ) : (
                <input
                  type={field.type}
                  value={formData[field.key] || ''}
                  onChange={(e) => setFormData(f => ({ ...f, [field.key]: e.target.value }))}
                  className="field-input"
                  placeholder={field.placeholder}
                  min={field.min}
                  step={field.step}
                />
              )}
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <button type="button" onClick={() => { setCreateOpen(false); setEditOpen(false); setEditingRecord(null); setFormData({}); }} className="btn btn-md btn-secondary">Cancel</button>
            <button type="submit" disabled={actionLoading} className="btn btn-md btn-primary">
              {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {actionLoading ? 'Saving...' : isEdit ? 'Save Changes' : `Create ${entityLabel}`}
            </button>
          </div>
        </form>
      </div>
    );
  }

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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadEntity(entity)}
            disabled={loading}
            className="btn btn-sm btn-secondary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="btn btn-sm btn-primary"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {entityLabel}
          </button>
        </div>
      </div>

      {/* Records Table */}
      <div className="panel overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">{entityLabel}</h3>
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
                    Actions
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
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(rec)}
                            className="btn btn-sm btn-ghost px-2"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(rec)}
                            className="btn btn-sm btn-ghost px-2"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteConfirm(rec.id)}
                            className="btn btn-sm btn-ghost text-danger px-2"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteConfirm)}
        onClose={() => setDeleteConfirm(null)}
        onConfirm={handleDelete}
        title="Delete Record"
        message={`Are you sure you want to delete this ${entityLabel.toLowerCase()} record? This action cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        loading={actionLoading}
      />
    </div>
  );
}