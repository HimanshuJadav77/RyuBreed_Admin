import React, { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  CheckSquare,
  Square,
  Loader2,
  Eye,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import DataTable, { StatusBadge } from '../components/DataTable';
import DetailsDialog from '../components/DetailsDialog';
import { formatDate, formatNumber } from '../utils/format';

const CATEGORIES = [
  { id: 'institutes', label: 'Institutes' },
  { id: 'batches', label: 'Batches' },
  { id: 'students', label: 'Students' },
  { id: 'staff', label: 'Staff' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'feeStructures', label: 'Fee Structures' },
  { id: 'feePayments', label: 'Fee Payments' },
  { id: 'homeworks', label: 'Homeworks' },
  { id: 'tests', label: 'Tests' },
  { id: 'studyMaterials', label: 'Study Materials' },
  { id: 'lessonPlans', label: 'Lesson Plans' },
];

export default function DataTransferView({ csrfToken, onNotify }) {
  const [tab, setTab] = useState('import');
  const [institutes, setInstitutes] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  // Import state
  const [templateCats, setTemplateCats] = useState(['batches', 'students', 'staff']);
  const [targetInstituteId, setTargetInstituteId] = useState('');
  const [onConflict, setOnConflict] = useState('skip');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errorsModalOpen, setErrorsModalOpen] = useState(false);

  // Export state
  const [exportScope, setExportScope] = useState('all');
  const [exportInstituteId, setExportInstituteId] = useState('');
  const [exportCats, setExportCats] = useState(['institutes', 'batches', 'students', 'staff']);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState(false);

  const loadMeta = useCallback(async () => {
    setLoading(true);
    try {
      const [metaRes, instRes] = await Promise.all([
        fetch('/api/data-transfer', { credentials: 'same-origin' }),
        fetch('/api/institutes', { credentials: 'same-origin' }).catch(() => null),
      ]);
      if (metaRes.ok) {
        const mj = await metaRes.json();
        setJobs(Array.isArray(mj.jobs) ? mj.jobs : Array.isArray(mj.recentJobs) ? mj.recentJobs : []);
        if (Array.isArray(mj.institutes) && mj.institutes.length) {
          setInstitutes(mj.institutes);
        }
      }
      if (instRes?.ok) {
        const ij = await instRes.json();
        if (Array.isArray(ij.institutes)) setInstitutes(ij.institutes);
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to load data transfer state', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  // Poll active export jobs
  useEffect(() => {
    const running = jobs.filter((j) => ['queued', 'running', 'processing'].includes(String(j.status || '').toLowerCase()));
    if (running.length === 0) return undefined;
    const timer = setInterval(async () => {
      const updates = await Promise.all(
        running.map(async (job) => {
          const id = job.jobId || job.id;
          try {
            const res = await fetch(`/api/data-transfer/export/${encodeURIComponent(id)}/status`);
            if (res.ok) {
              const data = await res.json();
              return data.job || null;
            }
          } catch {
            return null;
          }
          return null;
        })
      );
      setJobs((prev) =>
        prev.map((j) => {
          const id = j.jobId || j.id;
          const match = updates.find((u) => u && (u.jobId || u.id) === id);
          return match ? { ...j, ...match } : j;
        })
      );
    }, 2000);
    return () => clearInterval(timer);
  }, [jobs]);

  const toggleInList = (list, setList, id) => {
    setList(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  };

  const handlePreviewImport = async (event) => {
    event.preventDefault();
    // Client-side validations
    if (!file) {
      onNotify?.('Choose an Excel (.xlsx) workbook to validate.', 'warning');
      return;
    }
    // Validate file extension
    if (!/\.xlsx$/i.test(file.name)) {
      onNotify?.('Only .xlsx files are supported.', 'warning');
      return;
    }
    // Validate file size (max 10MB client-side, server enforces 25MB)
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
    if (file.size > MAX_FILE_SIZE) {
      onNotify?.(`File size exceeds ${MAX_FILE_SIZE / (1024 * 1024)} MB limit.`, 'warning');
      return;
    }
    // Validate XLSX magic bytes (PK\x03\x04)
    const buffer = await file.slice(0, 4).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
      onNotify?.('Invalid .xlsx file signature. File may be corrupted or not a valid Excel workbook.', 'warning');
      return;
    }
    setPreviewing(true);
    setPreview(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (targetInstituteId) fd.append('targetInstituteId', targetInstituteId);
      fd.append('onConflict', onConflict);
      fd.append('_csrf', csrfToken || '');

      const res = await fetch('/api/data-transfer/import/preview', {
        method: 'POST',
        headers: { 'x-csrf-token': csrfToken || '' },
        credentials: 'same-origin',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Workbook validation failed');
      }
      setPreview(data.preview || data);
      onNotify?.('Workbook validated. Review summary before committing.', 'info');
    } catch (err) {
      onNotify?.(err.message || 'Validation failed', 'error');
    } finally {
      setPreviewing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview?.previewId && !preview?.token && !preview?.id) {
      onNotify?.('Run validation preview before confirming import.', 'warning');
      return;
    }
    setConfirming(true);
    try {
      const res = await fetch('/api/data-transfer/import/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          previewId: preview.previewId || preview.token || preview.id,
          confirm: true,
          targetInstituteId: targetInstituteId || undefined,
          onConflict,
          _csrf: csrfToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Import commit failed');
      }
      onNotify?.('Excel import completed successfully', 'success');
      setPreview(null);
      setFile(null);
      await loadMeta();
    } catch (err) {
      onNotify?.(err.message || 'Import failed', 'error');
    } finally {
      setConfirming(false);
    }
  };

  const handleStartExport = async (event) => {
    event.preventDefault();
    if (exportCats.length === 0) {
      onNotify?.('Select at least one worksheet category.', 'warning');
      return;
    }
    if (exportScope === 'institute' && !exportInstituteId) {
      onNotify?.('Select a target institute to export.', 'warning');
      return;
    }
    setExporting(true);
    try {
      const res = await fetch('/api/data-transfer/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': csrfToken || '',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          scope: exportScope,
          instituteId: exportScope === 'institute' ? exportInstituteId : undefined,
          categories: exportCats,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          _csrf: csrfToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Export failed to start');
      }
      const newJob = data.job || {
        jobId: data.jobId,
        status: data.status || 'running',
        createdAt: new Date().toISOString(),
        scope: exportScope,
      };
      setJobs((prev) => [newJob, ...prev]);
      onNotify?.('Export job queued', 'success');
    } catch (err) {
      onNotify?.(err.message || 'Unable to start export', 'error');
    } finally {
      setExporting(false);
    }
  };

  const previewErrors = Array.isArray(preview?.errors) ? preview.errors : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Transfer"
        description="Validated Excel workbook ingestion, template generation, and full institute exports."
        actions={
          <button
            type="button"
            onClick={loadMeta}
            disabled={loading}
            className="btn btn-md btn-secondary"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {/* Mode Switcher */}
      <div className="segmented-track">
        <button
          type="button"
          onClick={() => setTab('import')}
          className={`segmented-item ${tab === 'import' ? 'segmented-item-active' : 'segmented-item-idle'}`}
        >
          Import Workbook
        </button>
        <button
          type="button"
          onClick={() => setTab('export')}
          className={`segmented-item ${tab === 'export' ? 'segmented-item-active' : 'segmented-item-idle'}`}
        >
          Export &amp; Jobs ({jobs.length})
        </button>
      </div>

      {/* ==================== IMPORT TAB ==================== */}
      {tab === 'import' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Step 1: Template Builder */}
          <section className="lg:col-span-5 panel overflow-hidden h-fit">
            <div className="panel-header">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-brand">Step 1</p>
                <h2 className="text-sm font-display font-semibold text-ink">
                  Download Schema Template
                </h2>
              </div>
              <FileSpreadsheet className="w-4 h-4 text-ink-muted" />
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-ink-secondary leading-relaxed">
                Select worksheets to include in your Excel starter template with required column headers.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {CATEGORIES.map((cat) => {
                  const checked = templateCats.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleInList(templateCats, setTemplateCats, cat.id)}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                        checked
                          ? 'bg-brand/10 border-brand/30 text-ink'
                          : 'bg-elevated border-line text-ink-secondary'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-3.5 h-3.5 text-brand shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      )}
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
              <a
                href={`/api/data-transfer/template?categories=${encodeURIComponent(
                  templateCats.join(',')
                )}`}
                className={`btn btn-md btn-secondary w-full ${
                  templateCats.length === 0 ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <Download className="w-4 h-4" />
                Download Template (.xlsx)
              </a>
            </div>
          </section>

          {/* Step 2 & 3: Upload & Validation Preview */}
          <div className="lg:col-span-7 space-y-5">
            <form onSubmit={handlePreviewImport} className="panel overflow-hidden">
              <div className="panel-header">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-brand">Step 2</p>
                  <h2 className="text-sm font-display font-semibold text-ink">
                    Upload &amp; Validate Workbook
                  </h2>
                </div>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="field-label">Target Institute (optional)</label>
                    <select
                      value={targetInstituteId}
                      onChange={(e) => setTargetInstituteId(e.target.value)}
                      className="field-select w-full"
                    >
                      <option value="">Detect from workbook</option>
                      {institutes.map((inst) => (
                        <option key={inst.id} value={inst.id}>
                          {inst.name || inst.id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Conflict Policy</label>
                    <select
                      value={onConflict}
                      onChange={(e) => setOnConflict(e.target.value)}
                      className="field-select w-full"
                    >
                      <option value="skip">Skip existing records</option>
                      <option value="update">Update / merge existing</option>
                      <option value="fail">Abort on duplicates</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="field-label">Excel Workbook (.xlsx)</label>
                  <label className="flex flex-col items-center justify-center p-6 rounded-xl border border-dashed border-line-strong bg-elevated/60 hover:bg-hover/60 cursor-pointer transition-colors text-center">
                    <Upload className="w-5 h-5 text-ink-muted mb-2" />
                    <span className="text-sm font-medium text-ink">
                      {file ? file.name : 'Choose an .xlsx file to validate'}
                    </span>
                    <span className="text-xs text-ink-muted mt-1">
                      {file
                        ? `${(file.size / 1024).toFixed(1)} KB selected`
                        : 'Dry-run validation runs before writing any records'}
                    </span>
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={(e) => {
                        setFile(e.target.files?.[0] || null);
                        setPreview(null);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!file || previewing}
                    className="btn btn-md btn-primary"
                  >
                    {previewing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Validating...
                      </>
                    ) : (
                      'Run Validation Preview'
                    )}
                  </button>
                </div>
              </div>
            </form>

            {preview && (
              <section className="panel overflow-hidden border-brand/30">
                <div className="panel-header">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-brand">
                      Step 3
                    </p>
                    <h2 className="text-sm font-display font-semibold text-ink">
                      Validation Summary
                    </h2>
                  </div>
                  <StatusBadge
                    status={previewErrors.length > 0 ? 'warning' : 'verified'}
                    label={
                      previewErrors.length > 0
                        ? `${previewErrors.length} issues found`
                        : 'Ready to commit'
                    }
                  />
                </div>

                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-lg bg-elevated border border-line">
                      <p className="text-[11px] text-ink-muted">Total Rows</p>
                      <p className="text-lg font-display font-semibold tabular-nums text-ink">
                        {formatNumber(preview.totalRows ?? preview.summary?.total ?? 0)}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-elevated border border-line">
                      <p className="text-[11px] text-ink-muted">Valid</p>
                      <p className="text-lg font-display font-semibold tabular-nums text-ok">
                        {formatNumber(preview.validRows ?? preview.summary?.valid ?? 0)}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-elevated border border-line">
                      <p className="text-[11px] text-ink-muted">Errors</p>
                      <p className="text-lg font-display font-semibold tabular-nums text-danger">
                        {formatNumber(previewErrors.length)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                    {previewErrors.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setErrorsModalOpen(true)}
                        className="btn btn-sm btn-warn"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect {previewErrors.length} Errors
                      </button>
                    ) : (
                      <span className="text-xs text-ok flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        All rows passed schema validation
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={confirming}
                      onClick={handleConfirmImport}
                      className="btn btn-md btn-primary"
                    >
                      {confirming ? 'Importing...' : 'Confirm & Commit Import'}
                    </button>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* ==================== EXPORT TAB ==================== */}
      {tab === 'export' && (
        <div className="space-y-5">
          <form onSubmit={handleStartExport} className="panel overflow-hidden">
            <div className="panel-header">
              <h2 className="text-sm font-display font-semibold text-ink">
                Create Excel Export Job
              </h2>
              <button
                type="submit"
                disabled={exporting || exportCats.length === 0}
                className="btn btn-sm btn-primary"
              >
                <Download className="w-3.5 h-3.5" />
                {exporting ? 'Starting...' : 'Generate Export'}
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="field-label">Export Scope</label>
                  <select
                    value={exportScope}
                    onChange={(e) => setExportScope(e.target.value)}
                    className="field-select w-full"
                  >
                    <option value="all">All Institutes</option>
                    <option value="institute">Single Institute</option>
                  </select>
                </div>

                {exportScope === 'institute' && (
                  <div>
                    <label className="field-label">Target Institute</label>
                    <select
                      value={exportInstituteId}
                      onChange={(e) => setExportInstituteId(e.target.value)}
                      className="field-select w-full"
                    >
                      <option value="">Select institute...</option>
                      {institutes.map((inst) => (
                        <option key={inst.id} value={inst.id}>
                          {inst.name || inst.id}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="field-label">Date From</label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="field-input text-xs"
                  />
                </div>
                <div>
                  <label className="field-label">Date To</label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="field-input text-xs"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="field-label mb-0">
                    Worksheets ({exportCats.length}/{CATEGORIES.length})
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setExportCats(CATEGORIES.map((c) => c.id))}
                      className="text-brand hover:underline"
                    >
                      Select all
                    </button>
                    <span className="text-line-strong">·</span>
                    <button
                      type="button"
                      onClick={() => setExportCats([])}
                      className="text-ink-muted hover:text-ink"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {CATEGORIES.map((cat) => {
                    const checked = exportCats.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleInList(exportCats, setExportCats, cat.id)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                          checked
                            ? 'bg-brand/10 border-brand/30 text-ink'
                            : 'bg-elevated border-line text-ink-secondary'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-3.5 h-3.5 text-brand shrink-0" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                        )}
                        <span className="truncate">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </form>

          <DataTable
            columns={[
              {
                key: 'jobId',
                label: 'Job ID',
                render: (row) => (
                  <span className="font-mono text-xs text-ink-secondary">
                    {row.jobId || row.id}
                  </span>
                ),
              },
              {
                key: 'scope',
                label: 'Scope',
                render: (row) => (
                  <span className="text-xs text-ink capitalize">
                    {row.scope || 'export'}
                    {row.instituteId ? ` · ${row.instituteId}` : ''}
                  </span>
                ),
              },
              {
                key: 'status',
                label: 'Status',
                render: (row) => <StatusBadge status={row.status || 'completed'} />,
              },
              {
                key: 'createdAt',
                label: 'Created',
                render: (row) => (
                  <span className="font-mono text-xs tabular-nums text-ink-secondary">
                    {formatDate(row.createdAt, true) || '—'}
                  </span>
                ),
              },
              {
                key: 'actions',
                label: '',
                align: 'right',
                render: (row) =>
                  row.status === 'completed' ? (
                    <a
                      href={`/api/data-transfer/export/${encodeURIComponent(
                        row.jobId || row.id
                      )}/download`}
                      className="btn btn-sm btn-secondary"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  ) : null,
              },
            ]}
            data={jobs}
            loading={loading}
            searchable={false}
            emptyTitle="No export jobs yet"
            emptyDescription="Configure worksheets above and click Generate Export."
          />
        </div>
      )}

      {/* Validation Errors Inspector */}
      <DetailsDialog
        isOpen={errorsModalOpen}
        onClose={() => setErrorsModalOpen(false)}
        title="Validation Errors"
        subtitle={`${previewErrors.length} row issues detected during preview`}
        size="lg"
      >
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {previewErrors.map((err, idx) => (
            <div
              key={idx}
              className="p-3 rounded-lg bg-danger/5 border border-danger/20 text-xs flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-mono font-medium text-ink">
                  {err.sheet ? `${err.sheet} · ` : ''}Row {err.row ?? idx + 1}
                  {err.column ? ` (${err.column})` : ''}
                </p>
                <p className="text-ink-secondary mt-0.5">{err.message || String(err)}</p>
              </div>
            </div>
          ))}
        </div>
      </DetailsDialog>
    </div>
  );
}
