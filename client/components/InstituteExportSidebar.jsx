import React, { useEffect, useState } from 'react';
import { CheckSquare, Download, FileSpreadsheet, Loader2, Square, X } from 'lucide-react';

const EXPORT_CATEGORIES = [
  { key: 'Institutes', label: 'Institute Profile' },
  { key: 'Batches', label: 'Batches' },
  { key: 'Students', label: 'Students (All Details)' },
  { key: 'StudentBatches', label: 'Student-Batch Relationships' },
  { key: 'Staff', label: 'Staff Directory' },
  { key: 'Attendance', label: 'Attendance Records' },
  { key: 'FeeStructures', label: 'Fee Structures' },
  { key: 'FeePayments', label: 'Fee Payments' },
  { key: 'Homework', label: 'Homework' },
  { key: 'Tests', label: 'Tests' },
  { key: 'StudyMaterials', label: 'Study Materials' },
  { key: 'LessonPlans', label: 'Lesson Plans' },
];

export default function InstituteExportSidebar({ isOpen, onClose, institute, csrfToken = '' }) {
  const instId = institute ? institute.id || institute._id || '' : '';
  const [selectedCats, setSelectedCats] = useState([
    'Institutes',
    'Batches',
    'Students',
    'StudentBatches',
    'Attendance',
    'FeePayments',
  ]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);
  const [job, setJob] = useState(null);

  useEffect(() => {
    setError(null);
    setJob(null);
  }, [instId, isOpen]);

  useEffect(() => {
    if (!job || job.status !== 'running') return undefined;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/data-transfer/export/${encodeURIComponent(job.jobId)}/status`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const json = await res.json();
        setJob((prev) => (prev && prev.jobId === job.jobId ? { ...prev, ...json } : prev));
      } catch {
        // ignore transient poll error
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [job]);

  if (!isOpen || !institute) return null;

  const toggleCat = (key) => {
    setSelectedCats((prev) =>
      prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]
    );
  };

  const selectAll = () => setSelectedCats(EXPORT_CATEGORIES.map((c) => c.key));
  const clearAll = () => setSelectedCats([]);

  const handleStartExport = async (e) => {
    e.preventDefault();
    setError(null);
    if (selectedCats.length === 0) {
      setError('Select at least one data category to export.');
      return;
    }

    setStarting(true);
    try {
      const res = await fetch('/api/data-transfer/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          scope: 'single',
          instituteIds: [instId],
          categories: selectedCats,
          dateFrom: dateFrom || null,
          dateTo: dateTo || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not start export job.');
      }
      setJob({
        jobId: json.jobId,
        status: json.status || 'running',
        totalRows: 0,
        rowCounts: {},
      });
    } catch (err) {
      setError(err.message || 'Export failed.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex justify-end">
      <div onClick={onClose} className="fixed inset-0 bg-black/60 backdrop-blur-[2px]" />

      <aside
        aria-label="Export institute data"
        className="relative z-10 w-full max-w-md bg-zinc-900 border-l border-zinc-800 shadow-2xl flex flex-col h-full"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-zinc-800 bg-zinc-950/60">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <FileSpreadsheet size={16} className="text-indigo-400 shrink-0" />
              <span className="truncate">Export Institute Data</span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {institute.name || 'Institute'} ({instId})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
            aria-label="Close export sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleStartExport} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-2.5 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-xs">
              {error}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-zinc-200">
                Select Data Worksheets ({selectedCats.length}/{EXPORT_CATEGORIES.length})
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={selectAll}
                  className="text-indigo-400 hover:text-indigo-300"
                >
                  Select all
                </button>
                <span className="text-zinc-600">•</span>
                <button
                  type="button"
                  onClick={clearAll}
                  className="text-zinc-400 hover:text-zinc-200"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {EXPORT_CATEGORIES.map((cat) => {
                const checked = selectedCats.includes(cat.key);
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => toggleCat(cat.key)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                      checked
                        ? 'border-indigo-500/50 bg-indigo-500/10 text-zinc-100'
                        : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare size={14} className="text-indigo-400 shrink-0" />
                    ) : (
                      <Square size={14} className="text-zinc-600 shrink-0" />
                    )}
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-zinc-800">
            <div className="text-xs font-semibold text-zinc-200">
              Date Range Filter <span className="text-zinc-500 font-normal">(optional)</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">From</label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">To</label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                />
              </div>
            </div>
            <p className="text-[11px] text-zinc-500">
              Applies to Attendance Records, Fee Payments, and Tests.
            </p>
          </div>

          {job && (
            <div className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-950/70 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-zinc-400">{job.jobId}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                    job.status === 'completed'
                      ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/50'
                      : job.status === 'failed'
                        ? 'bg-red-950/60 text-red-300 border border-red-800/50'
                        : 'bg-indigo-950/60 text-indigo-300 border border-indigo-800/50'
                  }`}
                >
                  {job.status}
                </span>
              </div>

              {job.status === 'running' && (
                <div className="flex items-center gap-2 text-xs text-zinc-300">
                  <Loader2 size={14} className="animate-spin text-indigo-400" />
                  Generating Excel workbook...
                </div>
              )}

              {job.status === 'failed' && (
                <div className="text-xs text-red-300">{job.error || 'Export failed.'}</div>
              )}

              {job.status === 'completed' && (
                <div className="space-y-2">
                  <div className="text-xs text-zinc-300">
                    Exported <span className="font-semibold text-white">{job.totalRows ?? 0}</span> total rows.
                  </div>
                  {job.rowCounts && Object.keys(job.rowCounts).length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      {Object.entries(job.rowCounts).map(([cat, count]) => (
                        <div
                          key={cat}
                          className="flex items-center justify-between px-2 py-1 rounded bg-zinc-900 border border-zinc-800/80"
                        >
                          <span className="text-zinc-400 truncate">{cat}</span>
                          <span className="font-mono text-zinc-200">{count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <a
                    href={`/api/data-transfer/export/${encodeURIComponent(job.jobId)}/download`}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                  >
                    <Download size={14} />
                    Download .xlsx
                  </a>
                </div>
              )}
            </div>
          )}
        </form>

        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-950/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-300"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleStartExport}
            disabled={starting || selectedCats.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium"
          >
            <FileSpreadsheet size={14} />
            {starting ? 'Starting...' : 'Generate Export'}
          </button>
        </div>
      </aside>
    </div>
  );
}

