import React, { useEffect, useState } from 'react';
import { X, Download, CheckSquare, Square, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

const EXPORT_CATEGORIES = [
  { id: 'institutes', label: 'Institute Profile' },
  { id: 'batches', label: 'Batches' },
  { id: 'students', label: 'Students' },
  { id: 'staff', label: 'Staff Members' },
  { id: 'attendance', label: 'Attendance Records' },
  { id: 'feeStructures', label: 'Fee Structures' },
  { id: 'feePayments', label: 'Fee Payments' },
  { id: 'homeworks', label: 'Homeworks' },
  { id: 'tests', label: 'Tests & Scores' },
  { id: 'studyMaterials', label: 'Study Materials' },
  { id: 'lessonPlans', label: 'Lesson Plans' },
];

export default function InstituteExportSidebar({
  isOpen,
  onClose,
  institute,
  csrfToken,
  onNotify,
}) {
  const [selected, setSelected] = useState(['institutes', 'batches', 'students', 'staff']);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      setJob(null);
      setError(null);
      setSubmitting(false);
    }
  }, [isOpen, institute?.id]);

  useEffect(() => {
    if (!job?.jobId || job.status === 'completed' || job.status === 'failed') return undefined;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/data-transfer/export/${encodeURIComponent(job.jobId)}/status`);
        const data = await res.json();
        if (res.ok && data.job) {
          setJob(data.job);
        }
      } catch {
        // Keep polling on transient glitch
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [job]);

  if (!isOpen || !institute) return null;

  const toggleCategory = (id) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleStartExport = async (event) => {
    event.preventDefault();
    if (selected.length === 0) {
      setError('Select at least one dataset to export.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/data-transfer/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        body: JSON.stringify({
          scope: 'institute',
          instituteId: institute.id,
          categories: selected,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          _csrf: csrfToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to start export');
      }
      setJob(data.job || { jobId: data.jobId, status: data.status || 'running' });
      onNotify?.('Export job started for ' + (institute.name || institute.id), 'success');
    } catch (err) {
      setError(err.message || 'Export request failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex justify-end console-fade" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-surface border-l border-line h-full flex flex-col shadow-modal">
        <div className="px-5 py-4 border-b border-line flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-display font-semibold text-ink">Export Institute Data</h2>
            <p className="text-xs text-ink-secondary truncate mt-0.5">
              {institute.name || institute.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export drawer"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleStartExport} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-danger/10 border border-danger/25 text-xs text-danger flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Worksheets ({selected.length}/{EXPORT_CATEGORIES.length})
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelected(EXPORT_CATEGORIES.map((c) => c.id))}
                  className="text-brand hover:underline"
                >
                  All
                </button>
                <span className="text-line-strong">·</span>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="text-ink-muted hover:text-ink"
                >
                  None
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {EXPORT_CATEGORIES.map((cat) => {
                const checked = selected.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategory(cat.id)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left text-xs font-medium transition-colors ${
                      checked
                        ? 'bg-brand/10 border-brand/30 text-ink'
                        : 'bg-elevated border-line text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-brand shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-ink-muted shrink-0" />
                    )}
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label">Date From (optional)</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="field-input text-xs"
              />
            </div>
            <div>
              <label className="field-label">Date To (optional)</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="field-input text-xs"
              />
            </div>
          </div>

          {job && (
            <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">Export Job Status</span>
                <span className="font-mono text-[11px] text-ink-muted">{job.jobId}</span>
              </div>
              {job.status === 'completed' ? (
                <div className="space-y-3">
                  <p className="text-xs text-ok flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Workbook ready for download
                  </p>
                  <a
                    href={`/api/data-transfer/export/${encodeURIComponent(job.jobId)}/download`}
                    className="btn btn-md btn-primary w-full"
                  >
                    <Download className="w-4 h-4" />
                    Download Excel (.xlsx)
                  </a>
                </div>
              ) : job.status === 'failed' ? (
                <p className="text-xs text-danger">{job.error || 'Export failed.'}</p>
              ) : (
                <p className="text-xs text-ink-secondary flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
                  Generating workbook ({job.status || 'processing'})...
                </p>
              )}
            </div>
          )}
        </form>

        <div className="px-5 py-3.5 border-t border-line bg-subtle/50 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-md btn-secondary">
            Close
          </button>
          <button
            type="button"
            onClick={handleStartExport}
            disabled={submitting || selected.length === 0}
            className="btn btn-md btn-primary"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Starting...
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Generate Export
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
