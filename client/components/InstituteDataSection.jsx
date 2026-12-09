import React, { useCallback, useEffect, useState } from 'react';
import DataTable from './DataTable.jsx';
import { RefreshCw } from 'lucide-react';

const ENTITY_TYPES = [
  { key: 'staff', label: 'Staff Directory' },
  { key: 'attendance', label: 'Attendance Records' },
  { key: 'feeStructures', label: 'Fee Structures' },
  { key: 'feePayments', label: 'Fee Payments' },
  { key: 'homeworks', label: 'Homework' },
  { key: 'tests', label: 'Tests' },
  { key: 'studyMaterials', label: 'Study Materials' },
  { key: 'lessonPlans', label: 'Lesson Plans' },
];

const ENTITY_COLUMNS = {
  staff: [
    { key: 'name', label: 'Name' },
    { key: 'role', label: 'Role' },
    { key: 'phone', label: 'Phone' },
    { key: 'email', label: 'Email' },
    { key: 'status', label: 'Status' },
  ],
  attendance: [
    { key: 'date', label: 'Date' },
    { key: 'studentName', label: 'Student' },
    { key: 'batch', label: 'Batch' },
    { key: 'status', label: 'Status' },
    { key: 'markedBy', label: 'Marked By' },
  ],
  feeStructures: [
    { key: 'batchName', label: 'Batch' },
    { key: 'amount', label: 'Amount' },
    { key: 'frequency', label: 'Frequency' },
    { key: 'dueDay', label: 'Due Day' },
    { key: 'description', label: 'Description' },
  ],
  feePayments: [
    { key: 'receiptNo', label: 'Receipt' },
    { key: 'studentName', label: 'Student' },
    { key: 'batch', label: 'Batch' },
    { key: 'amount', label: 'Amount' },
    { key: 'paymentMethod', label: 'Method' },
    { key: 'status', label: 'Status' },
  ],
  homeworks: [
    { key: 'title', label: 'Title' },
    { key: 'batch', label: 'Batch' },
    { key: 'subject', label: 'Subject' },
    { key: 'deadline', label: 'Deadline' },
  ],
  tests: [
    { key: 'title', label: 'Title' },
    { key: 'subject', label: 'Subject' },
    { key: 'batch', label: 'Batch' },
    { key: 'date', label: 'Date' },
    { key: 'totalMarks', label: 'Marks' },
  ],
  studyMaterials: [
    { key: 'title', label: 'Title' },
    { key: 'batch', label: 'Batch' },
    { key: 'subject', label: 'Subject' },
    { key: 'chapter', label: 'Chapter' },
  ],
  lessonPlans: [
    { key: 'title', label: 'Title' },
    { key: 'batch', label: 'Batch' },
    { key: 'subject', label: 'Subject' },
    { key: 'date', label: 'Date' },
    { key: 'status', label: 'Status' },
  ],
};

export default function InstituteDataSection({ institute }) {
  const instId = institute ? institute.id || institute._id || '' : '';
  const [selectedEntity, setSelectedEntity] = useState('staff');
  const [entityRecords, setEntityRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadRecords = useCallback(async () => {
    if (!instId) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/institutes/${encodeURIComponent(instId)}/data/${encodeURIComponent(selectedEntity)}`,
        { headers: { Accept: 'application/json' } }
      );
      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json.error || 'Failed to load records.');
      }
      setEntityRecords(Array.isArray(json.records) ? json.records : []);
    } catch (err) {
      setError(err.message);
      setEntityRecords([]);
    } finally {
      setIsLoading(false);
    }
  }, [instId, selectedEntity]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const columns = (ENTITY_COLUMNS[selectedEntity] || [{ key: 'id', label: 'ID' }]).map((col) => ({
    ...col,
    render: (row) => {
      const val = row[col.key];
      if (val === null || val === undefined || val === '') return <span className="text-zinc-500">—</span>;
      if (Array.isArray(val)) return val.join(', ');
      if (typeof val === 'object') return JSON.stringify(val);
      return String(val);
    },
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {ENTITY_TYPES.map((entity) => (
            <button
              key={entity.key}
              type="button"
              onClick={() => setSelectedEntity(entity.key)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                selectedEntity === entity.key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
              }`}
            >
              {entity.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={loadRecords}
          disabled={isLoading}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-300 disabled:opacity-50"
        >
          <RefreshCw size={12} className={isLoading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="p-6 text-center text-xs text-zinc-400">Loading {selectedEntity}...</div>
      ) : (
        <DataTable
          rows={entityRecords}
          columns={columns}
          rowKey={(row, idx) => row.id || String(idx)}
          searchPlaceholder={`Filter ${selectedEntity}...`}
          emptyMessage={`No ${selectedEntity} records found for this institute.`}
          pageSize={8}
        />
      )}
    </div>
  );
}