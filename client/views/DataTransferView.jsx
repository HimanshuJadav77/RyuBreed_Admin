import React, { useEffect, useMemo, useState } from 'react';
import { Download, Upload, FileSpreadsheet, AlertTriangle, CheckCircle2 } from 'lucide-react';
import DataTable from '../components/DataTable.jsx';
import DetailsDialog from '../components/DetailsDialog.jsx';
import { isSuperAdmin } from '../utils/rbac.js';

export default function DataTransferView({
  user,
  institutes = [],
  csrfToken = '',
  metadata = null,
  onRefresh,
  error,
  successMsg,
}) {
  const superAdmin = isSuperAdmin(user);
  const [activeTab, setActiveTab] = useState('import');
  const [localError, setLocalError] = useState(null);
  const [localSuccess, setLocalSuccess] = useState(null);

  // Import state
  const importableCategories = useMemo(
    () =>
      (metadata?.importableCategories || [
        { key: 'Institutes', label: 'Institutes', superAdminOnly: true },
        { key: 'Batches', label: 'Batches', superAdminOnly: false },
        { key: 'Students', label: 'Students', superAdminOnly: false },
        { key: 'Attendance', label: 'Attendance Records', superAdminOnly: false },
      ]).filter((c) => !c.superAdminOnly || superAdmin),
    [metadata, superAdmin]
  );

  const [templateCats, setTemplateCats] = useState(['Batches', 'Students']);
  const [targetInstituteId, setTargetInstituteId] = useState('');
  const [onConflict, setOnConflict] = useState('reject');
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState(null);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [importOutcome, setImportOutcome] = useState(null);
  const [showErrorsDialog, setShowErrorsDialog] = useState(false);

  // Export state
  const exportableCategories = useMemo(
    () =>
      metadata?.exportableCategories || [
        { key: 'Institutes', label: 'Institutes' },
        { key: 'Batches', label: 'Batches' },
        { key: 'Students', label: 'Students' },
        { key: 'Staff', label: 'Staff Directory' },
        { key: 'StudentBatches', label: 'Student-Batch Relationships' },
        { key: 'Attendance', label: 'Attendance Records' },
        { key: 'FeeStructures', label: 'Fee Structures' },
        { key: 'FeePayments', label: 'Fee Payments' },
        { key: 'Homework', label: 'Homework' },
        { key: 'Tests', label: 'Tests' },
        { key: 'StudyMaterials', label: 'Study Materials' },
        { key: 'LessonPlans', label: 'Lesson Plans' },
      ],
    [metadata]
  );

  const [exportScope, setExportScope] = useState('single');
  const [selectedInstIds, setSelectedInstIds] = useState([]);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSearch, setFilterSearch] = useState('');
  const [exportCats, setExportCats] = useState([
    'Institutes',
    'Batches',
    'Students',
    'StudentBatches',
    'Attendance',
    'FeePayments',
  ]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exportJobs, setExportJobs] = useState([]);
  const [exportStarting, setExportStarting] = useState(false);

  useEffect(() => {
    const running = exportJobs.filter((j) => j.status === 'running');
    if (running.length === 0) return undefined;

    const timer = setInterval(async () => {
      for (const job of running) {
        try {
          const res = await fetch(`/api/data-transfer/export/${encodeURIComponent(job.jobId)}/status`, {
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) continue;
          const json = await res.json();
          setExportJobs((prev) =>
            prev.map((item) => (item.jobId === job.jobId ? { ...item, ...json } : item))
          );
        } catch {
          // ignore transient poll error
        }
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [exportJobs]);

  const toggleItem = (list, setList, val) => {
    setList(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleDownloadTemplate = () => {
    const cats = templateCats.length > 0 ? templateCats.join(',') : 'Batches,Students';
    window.location.href = `/api/data-transfer/template?categories=${encodeURIComponent(cats)}`;
  };

  const handlePreviewUpload = async (e) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    setImportOutcome(null);
    if (!selectedFile) {
      setLocalError('Please choose an .xlsx workbook first.');
      return;
    }

    setPreviewLoading(true);
    setConfirmChecked(false);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('targetInstituteId', targetInstituteId);
      formData.append('onConflict', onConflict);

      const res = await fetch('/api/data-transfer/import/preview', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Workbook validation failed.');
      }
      setPreviewResult(json);
      setLocalSuccess(
        `Validated ${json.summary.total} rows: ${json.summary.valid} valid, ${json.summary.invalid} invalid, ${json.summary.duplicate} duplicate, ${json.summary.skipped} skipped.`
      );
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!previewResult?.previewId || !confirmChecked) return;
    setLocalError(null);
    setLocalSuccess(null);
    setConfirmLoading(true);
    try {
      const res = await fetch('/api/data-transfer/import/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          previewId: previewResult.previewId,
          confirm: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Import failed.');
      }
      setImportOutcome(json);
      setPreviewResult(null);
      setConfirmChecked(false);
      setLocalSuccess(
        `Import ${json.status}: ${json.importedCount} created, ${json.updatedCount} updated, ${json.skippedCount} skipped.`
      );
      if (onRefresh) onRefresh();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleDownloadErrors = async () => {
    if (!previewResult?.previewId && !importOutcome?.errors?.length) return;
    try {
      const res = await fetch('/api/data-transfer/import/errors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          previewId: previewResult?.previewId || null,
          errors: importOutcome?.errors || previewResult?.errors || [],
        }),
      });
      if (!res.ok) throw new Error('Could not generate error report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ryubreed_import_errors.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setLocalError(err.message);
    }
  };

  const handleStartExport = async (e) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    setExportStarting(true);
    try {
      const res = await fetch('/api/data-transfer/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          scope: exportScope,
          instituteIds: selectedInstIds,
          filter: {
            status: filterStatus || undefined,
            search: filterSearch || undefined,
          },
          categories: exportCats,
          dateFrom: dateFrom || null,
          dateTo: dateTo || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not start export job.');
      }
      setExportJobs((prev) => [
        {
          jobId: json.jobId,
          scope: exportScope,
          status: json.status || 'running',
          processedInstitutes: 0,
          totalRows: 0,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
      setLocalSuccess(`Export job ${json.jobId} started.`);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setExportStarting(false);
    }
  };

  const previewColumns = [
    { key: 'worksheet', label: 'Worksheet' },
    { key: 'row', label: 'Row' },
    {
      key: 'status',
      label: 'Status',
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded text-xs font-medium ${
            r.status === 'valid'
              ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/50'
              : r.status === 'update'
              ? 'bg-indigo-950/60 text-indigo-300 border border-indigo-800/50'
              : r.status === 'skipped'
              ? 'bg-zinc-800 text-zinc-300'
              : 'bg-red-950/60 text-red-300 border border-red-800/50'
          }`}
        >
          {r.status}
        </span>
      ),
    },
    { key: 'instituteId', label: 'Institute ID' },
    {
      key: 'record',
      label: 'Record Key / Name',
      render: (r) => r.name || r.studentName || r.id || r.instituteId || '—',
    },
  ];

  const errorColumns = [
    { key: 'worksheet', label: 'Worksheet' },
    { key: 'row', label: 'Row' },
    { key: 'field', label: 'Field' },
    { key: 'reason', label: 'Reason' },
  ];

  const exportJobColumns = [
    { key: 'jobId', label: 'Job ID' },
    { key: 'scope', label: 'Scope' },
    {
      key: 'status',
      label: 'Status',
      render: (j) => (
        <span
          className={`px-2 py-0.5 rounded text-xs font-medium ${
            j.status === 'completed'
              ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/50'
              : j.status === 'failed'
              ? 'bg-red-950/60 text-red-300 border border-red-800/50'
              : 'bg-amber-950/60 text-amber-300 border border-amber-800/50'
          }`}
        >
          {j.status}
        </span>
      ),
    },
    { key: 'processedInstitutes', label: 'Institutes' },
    { key: 'totalRows', label: 'Rows' },
    {
      key: 'actions',
      label: 'Action',
      render: (j) =>
        j.status === 'completed' ? (
          <a
            href={`/api/data-transfer/export/${encodeURIComponent(j.jobId)}/download`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
          >
            <Download size={13} /> Download .xlsx
          </a>
        ) : j.status === 'failed' ? (
          <span className="text-xs text-red-400">{j.error || 'Failed'}</span>
        ) : (
          <span className="text-xs text-zinc-400">Processing...</span>
        ),
    },
  ];

  const displayError = localError || error;
  const displaySuccess = localSuccess || successMsg;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">Data Import & Export</h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Validated bulk Excel (.xlsx) import and paginated institute dataset export.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              activeTab === 'import' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Import Workbook
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              activeTab === 'export' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Export Datasets
          </button>
        </div>
      </div>

      {displayError && (
        <div className="p-3 rounded-lg border border-red-800/60 bg-red-950/40 text-red-300 text-sm flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>{displayError}</span>
        </div>
      )}
      {displaySuccess && (
        <div className="p-3 rounded-lg border border-emerald-800/60 bg-emerald-950/40 text-emerald-300 text-sm flex items-center gap-2">
          <CheckCircle2 size={16} />
          <span>{displaySuccess}</span>
        </div>
      )}

      {activeTab === 'import' && (
        <div className="space-y-6">
          {/* Template Download */}
          <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                  <FileSpreadsheet size={16} className="text-indigo-400" />
                  1. Download Import Template (.xlsx)
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Templates include Metadata schema version 1.0, required-field indicators (*), and column descriptions.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium border border-zinc-700"
              >
                <Download size={14} /> Download Template
              </button>
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              {importableCategories.map((c) => (
                <label key={c.key} className="inline-flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={templateCats.includes(c.key)}
                    onChange={() => toggleItem(templateCats, setTemplateCats, c.key)}
                    className="rounded border-zinc-700 bg-zinc-950 text-indigo-600"
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </div>

          {/* Upload & Preview Form */}
          <form
            onSubmit={handlePreviewUpload}
            className="bg-zinc-900/70 border border-zinc-800 rounded-lg p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Upload size={16} className="text-indigo-400" />
              2. Upload & Validate Workbook
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Scope to Institute (Optional)
                </label>
                <select
                  value={targetInstituteId}
                  onChange={(e) => setTargetInstituteId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                >
                  <option value="">All authorized institutes in workbook</option>
                  {institutes.map((inst) => (
                    <option key={inst.instituteId || inst.id} value={inst.instituteId || inst.id}>
                      {inst.name} ({inst.instituteId || inst.id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Duplicate / Conflict Policy
                </label>
                <select
                  value={onConflict}
                  onChange={(e) => setOnConflict(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                >
                  <option value="reject">Reject existing records (Strict)</option>
                  <option value="skip">Skip existing records</option>
                  <option value="update">Explicit Update / Merge existing</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Workbook File (.xlsx, max 5 MB)
                </label>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-zinc-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-zinc-800 file:text-zinc-200 hover:file:bg-zinc-700"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={previewLoading}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium"
              >
                {previewLoading ? 'Validating...' : 'Validate & Preview'}
              </button>
            </div>
          </form>

          {/* Preview Summary & Confirmation */}
          {previewResult && (
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200">
                    Total: {previewResult.summary.total}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-800/50">
                    Valid: {previewResult.summary.valid}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-red-950/60 text-red-300 border border-red-800/50">
                    Invalid: {previewResult.summary.invalid}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-amber-950/60 text-amber-300 border border-amber-800/50">
                    Duplicate: {previewResult.summary.duplicate}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-300">
                    Skipped: {previewResult.summary.skipped}
                  </span>
                </div>
                {previewResult.errors?.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowErrorsDialog(true)}
                      className="px-3 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200"
                    >
                      View Errors ({previewResult.errors.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadErrors}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-red-950/60 hover:bg-red-900/60 border border-red-800/50 text-xs text-red-200"
                    >
                      <Download size={13} /> Download Error Report
                    </button>
                  </div>
                )}
              </div>

              <DataTable
                rows={previewResult.previewRows || []}
                columns={previewColumns}
                rowKey={(r, i) => `${r.worksheet}-${r.row}-${i}`}
                searchPlaceholder="Filter preview rows..."
                searchFields={['worksheet', 'status', 'instituteId', 'name', 'studentName', 'id']}
                pageSize={10}
              />

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-zinc-800">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={confirmChecked}
                    onChange={(e) => setConfirmChecked(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-950 text-indigo-600"
                  />
                  I confirm that I have reviewed the validation summary and want to commit {previewResult.summary.valid} records.
                </label>
                <button
                  type="button"
                  disabled={!confirmChecked || confirmLoading || previewResult.summary.valid === 0}
                  onClick={handleConfirmImport}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium"
                >
                  {confirmLoading ? 'Importing...' : 'Confirm & Import'}
                </button>
              </div>
            </div>
          )}

          {importOutcome && (
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg p-5 space-y-2 text-sm text-zinc-200">
              <div className="font-semibold">Import Result: {importOutcome.status}</div>
              <div className="text-xs text-zinc-400">
                Created: {importOutcome.importedCount} | Updated: {importOutcome.updatedCount} | Skipped:{' '}
                {importOutcome.skippedCount} | Failed Batches: {importOutcome.failedBatches}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'export' && (
        <div className="space-y-6">
          <form
            onSubmit={handleStartExport}
            className="bg-zinc-900/70 border border-zinc-800 rounded-lg p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-zinc-100">Configure Dataset Export (.xlsx)</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">Export Scope</label>
                <select
                  value={exportScope}
                  onChange={(e) => setExportScope(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                >
                  <option value="single">Single Institute Complete Dataset</option>
                  <option value="selected">Selected Institutes (Shared Worksheets)</option>
                  <option value="filtered">Filtered Institutes</option>
                  {superAdmin && <option value="all">All Institutes (Super Admin)</option>}
                </select>
              </div>

              {(exportScope === 'single' || exportScope === 'selected') && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    {exportScope === 'single' ? 'Select Institute' : 'Select Institutes'}
                  </label>
                  <select
                    multiple={exportScope === 'selected'}
                    value={exportScope === 'single' ? selectedInstIds[0] || '' : selectedInstIds}
                    onChange={(e) => {
                      if (exportScope === 'single') {
                        setSelectedInstIds(e.target.value ? [e.target.value] : []);
                      } else {
                        setSelectedInstIds(Array.from(e.target.selectedOptions, (o) => o.value));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                  >
                    {exportScope === 'single' && <option value="">-- Choose institute --</option>}
                    {institutes.map((inst) => (
                      <option key={inst.instituteId || inst.id} value={inst.instituteId || inst.id}>
                        {inst.name} ({inst.instituteId || inst.id})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {exportScope === 'filtered' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Status Filter</label>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                    >
                      <option value="">Any status</option>
                      <option value="active">Active</option>
                      <option value="suspended">Suspended</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">Search Filter</label>
                    <input
                      type="text"
                      value={filterSearch}
                      onChange={(e) => setFilterSearch(e.target.value)}
                      placeholder="Name, ID, or email..."
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Date From (Attendance / Payments / Tests)
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Date To (Optional)
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100"
                />
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-zinc-300 mb-2">Included Worksheets</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {exportableCategories.map((c) => (
                  <label key={c.key} className="inline-flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={exportCats.includes(c.key)}
                      onChange={() => toggleItem(exportCats, setExportCats, c.key)}
                      className="rounded border-zinc-700 bg-zinc-950 text-indigo-600"
                    />
                    {c.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={exportStarting}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium"
              >
                {exportStarting ? 'Starting Export...' : 'Start Export Job'}
              </button>
            </div>
          </form>

          <DataTable
            rows={exportJobs}
            columns={exportJobColumns}
            rowKey={(j) => j.jobId}
            searchPlaceholder="Search export jobs..."
            searchFields={['jobId', 'scope', 'status']}
            emptyMessage="No export jobs started in this session."
            pageSize={10}
          />
        </div>
      )}

      <DetailsDialog
        isOpen={showErrorsDialog}
        onClose={() => setShowErrorsDialog(false)}
        title="Workbook Validation Errors"
        subtitle="Fix the highlighted worksheet rows and re-upload."
      >
        <DataTable
          rows={previewResult?.errors || []}
          columns={errorColumns}
          rowKey={(e, idx) => `${e.worksheet}-${e.row}-${e.field}-${idx}`}
          searchPlaceholder="Filter errors..."
          searchFields={['worksheet', 'field', 'reason']}
          pageSize={10}
        />
      </DetailsDialog>
    </div>
  );
}

