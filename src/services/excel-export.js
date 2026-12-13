import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ExcelJS from 'exceljs';
import {
  DATA_TRANSFER_LIMITS,
  EXCEL_SCHEMA_VERSION,
  EXPORTABLE_WORKSHEETS,
  WORKSHEET_DEFS,
  sanitizeExcelCell,
  stripSecretFields,
} from './excel-schema.js';

const exportJobs = new Map();
const activeExportScopes = new Set();

function cleanupExpiredExportJobs() {
  const now = Date.now();
  for (const [jobId, job] of exportJobs.entries()) {
    if (now - job.createdAt > DATA_TRANSFER_LIMITS.EXPORT_JOB_TTL_MS && job.status !== 'running') {
      if (job.filePath) {
        fs.promises.unlink(job.filePath).catch(() => {});
      }
      exportJobs.delete(jobId);
    }
  }
}

async function writeAuditLog(db, entry) {
  try {
    const id = `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    await db.collection('subscription_audit_logs').doc(id).set({
      ...entry,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[ExcelExport] Audit log write warning:', err.message);
  }
}

function normalizeDateFilter(dateStr, endOfDay = false) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const ms = Date.parse(endOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`);
  return Number.isFinite(ms) ? { iso: trimmed, ms } : null;
}

function matchesDateRange(record, def, fromFilter, toFilter) {
  if (!fromFilter && !toFilter) return true;
  if (!def.dateField) return true;
  const raw = record[def.dateField];
  if (raw === undefined || raw === null || raw === '') return true;

  let ms = null;
  if (typeof raw === 'number') {
    ms = raw;
  } else if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) ms = parsed;
  }
  if (ms === null) return true;
  if (fromFilter && ms < fromFilter.ms) return false;
  if (toFilter && ms > toFilter.ms) return false;
  return true;
}

async function* iterateCollectionPaginated(collectionRef, pageSize = DATA_TRANSFER_LIMITS.EXPORT_PAGE_SIZE) {
  let lastDoc = null;
  while (true) {
    let query = collectionRef.limit(pageSize);
    if (lastDoc && typeof query.startAfter === 'function') {
      query = query.startAfter(lastDoc);
    }
    const snap = await query.get();
    if (!snap || snap.empty || !snap.docs || snap.docs.length === 0) break;

    for (const doc of snap.docs) {
      yield { id: doc.id, ...(doc.data() || {}) };
    }
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }
}

function matchesInstituteFilter(inst, filter = {}) {
  if (filter.status && String(inst.status || '').toLowerCase() !== String(filter.status).toLowerCase()) {
    return false;
  }
  if (filter.planTier && String(inst.planTier || '').toLowerCase() !== String(filter.planTier).toLowerCase()) {
    return false;
  }
  if (filter.search) {
    const q = String(filter.search).trim().toLowerCase();
    const hay = `${inst.instituteId || inst.id || ''} ${inst.name || ''} ${inst.email || ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

export async function runExportJobSync({
  db,
  adminUser,
  scope = 'selected', // 'single' | 'selected' | 'filtered' | 'all'
  instituteIds = [],
  filter = {},
  categories = EXPORTABLE_WORKSHEETS,
  dateFrom = null,
  dateTo = null,
  jobRecord = null,
}) {
  const actorUid = adminUser?.uid || 'unknown';
  const isSuper = Boolean(adminUser?.isSuperAdmin || adminUser?.role === 'super_admin');
  if (scope === 'all' && !isSuper) {
    throw new Error('Super Admin role is required for all-institutes exports.');
  }

  const validCategories = (Array.isArray(categories) && categories.length > 0
    ? categories
    : EXPORTABLE_WORKSHEETS
  ).filter((c) => WORKSHEET_DEFS[c]);

  if (validCategories.length === 0) {
    throw new Error('Select at least one valid data category to export.');
  }

  const fromFilter = normalizeDateFilter(dateFrom, false);
  const toFilter = normalizeDateFilter(dateTo, true);

  const tempFilePath = path.join(
    os.tmpdir(),
    `ryubreed_export_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.xlsx`
  );

  await writeAuditLog(db, {
    action: 'EXCEL_EXPORT_INITIATED',
    performedBy: actorUid,
    targetInstituteId: scope === 'single' ? String(instituteIds[0] || '') : scope,
    reason: `Started ${scope} export (${validCategories.join(', ')})`,
  });

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename: tempFilePath,
    useStyles: false,
    useSharedStrings: false,
  });

  // Create shared data worksheets first so Excel opens directly on data (Metadata goes last)
  const sheets = {};
  const rowCounts = {};
  const columnKeys = {}; // Pre-compute column keys for each worksheet to avoid repeated .map()
  for (const cat of validCategories) {
    const def = WORKSHEET_DEFS[cat];
    const ws = workbook.addWorksheet(cat);
    const keys = def.columns.map((c) => c.key);
    columnKeys[cat] = keys;
    ws.addRow(keys).commit();
    sheets[cat] = ws;
    rowCounts[cat] = 0;
  }

  const addSafeRow = (cat, record) => {
    if (rowCounts[cat] >= DATA_TRANSFER_LIMITS.MAX_EXPORT_ROWS_PER_CATEGORY) {
      return false;
    }
    const clean = stripSecretFields(record);
    const keys = columnKeys[cat];
    // Use a pre-allocated array to avoid repeated allocations
    const values = new Array(keys.length);
    for (let i = 0; i < keys.length; i++) {
      values[i] = sanitizeExcelCell(clean[keys[i]]);
    }
    sheets[cat].addRow(values).commit();
    rowCounts[cat]++;
    if (jobRecord) {
      jobRecord.totalRows++;
    }
    return true;
  };

  try {
    // Resolve target institute iterator without loading all records at once
    async function* getTargetInstitutes() {
      if (scope === 'single' || scope === 'selected') {
        const ids = Array.from(new Set((instituteIds || []).map((x) => String(x).trim()).filter(Boolean)));
        if (ids.length === 0) {
          throw new Error('Select at least one institute to export.');
        }
        for (const id of ids) {
          const snap = await db.collection('institutes').doc(id).get();
          if (snap.exists) {
            yield { id: snap.id, instituteId: snap.id, ...(snap.data() || {}) };
          }
        }
      } else {
        for await (const inst of iterateCollectionPaginated(db.collection('institutes'))) {
          const normalized = { ...inst, instituteId: inst.instituteId || inst.id };
          if (scope === 'filtered' && !matchesInstituteFilter(normalized, filter)) {
            continue;
          }
          yield normalized;
        }
      }
    }

    for await (const inst of getTargetInstitutes()) {
      const instId = inst.instituteId || inst.id;
      if (jobRecord) jobRecord.processedInstitutes++;

      if (sheets.Institutes) {
        addSafeRow('Institutes', inst);
      }

      // Build lightweight batch name->id map only if StudentBatches is requested
      const batchNameToId = new Map();
      if (sheets.Batches || sheets.StudentBatches) {
        for await (const batchDoc of iterateCollectionPaginated(
          db.collection('institutes').doc(instId).collection('batches')
        )) {
          const row = { ...batchDoc, instituteId: batchDoc.instituteId || instId };
          if (row.name) batchNameToId.set(String(row.name).trim().toLowerCase(), row.id);
          if (sheets.Batches) addSafeRow('Batches', row);
        }
      }

      if (sheets.Students || sheets.StudentBatches) {
        for await (const studentDoc of iterateCollectionPaginated(
          db.collection('institutes').doc(instId).collection('students')
        )) {
          const row = { ...studentDoc, instituteId: studentDoc.instituteId || instId };
          if (sheets.Students) addSafeRow('Students', row);
          if (sheets.StudentBatches) {
            const bName = String(row.batch || '');
            addSafeRow('StudentBatches', {
              instituteId: instId,
              studentRecordId: row.id,
              studentCode: row.studentId || '',
              studentName: row.name || '',
              batchName: bName,
              batchId: batchNameToId.get(bName.trim().toLowerCase()) || '',
            });
          }
        }
      }
      // Clear batchNameToId after student processing to free memory
      batchNameToId.clear();

      if (sheets.Staff) {
        const staffDoc = await db
          .collection('institutes')
          .doc(instId)
          .collection('settings')
          .doc('staff_directory')
          .get();
        if (staffDoc.exists) {
          const rawVal = staffDoc.data()?.value;
          let list = [];
          if (Array.isArray(rawVal)) list = rawVal;
          else if (typeof rawVal === 'string') {
            try {
              const parsed = JSON.parse(rawVal);
              if (Array.isArray(parsed)) list = parsed;
            } catch {
              list = [];
            }
          }
          for (const member of list) {
            addSafeRow('Staff', {
              ...member,
              id: member.id || member.staffId || '',
              instituteId: instId,
              subjects: Array.isArray(member.subjects) ? member.subjects.join(', ') : member.subjects || '',
            });
          }
          // Allow list to be GC'd
          list = null;
        }
      }

      const subcollectionAliases = {
        Attendance: ['attendanceRecords', 'attendance'],
        FeeStructures: ['feeStructures'],
        FeePayments: ['feePayments', 'fees'],
        Homework: ['homeworks'],
        Tests: ['tests'],
        StudyMaterials: ['studyMaterials'],
        LessonPlans: ['lessonPlans'],
      };
      for (const [cat, collections] of Object.entries(subcollectionAliases)) {
        if (!sheets[cat]) continue;
        const def = WORKSHEET_DEFS[cat];
        const seenIds = new Set();
        for (const colName of collections) {
          let reachedCap = false;
          for await (const doc of iterateCollectionPaginated(
            db.collection('institutes').doc(instId).collection(colName)
          )) {
            if (seenIds.has(doc.id)) continue;
            seenIds.add(doc.id);
            const row = { ...doc, instituteId: doc.instituteId || instId };
            if (!matchesDateRange(row, def, fromFilter, toFilter)) continue;
            if (!addSafeRow(cat, row)) {
              reachedCap = true;
              break;
            }
          }
          if (reachedCap) break;
        }
        // Clear seenIds after each category to free memory
        seenIds.clear();
      }
      // Periodic GC hint for very large exports (Node.js --expose-gc)
      if (jobRecord && jobRecord.processedInstitutes % 10 === 0 && global.gc) {
        global.gc();
      }
    }

    for (const ws of Object.values(sheets)) {
      ws.commit();
    }

    const metaSheet = workbook.addWorksheet('Metadata');
    metaSheet.addRow(['Key', 'Value']).commit();
    metaSheet.addRow(['schemaVersion', EXCEL_SCHEMA_VERSION]).commit();
    metaSheet.addRow(['exportedAt', new Date().toISOString()]).commit();
    metaSheet.addRow(['scope', sanitizeExcelCell(scope)]).commit();
    metaSheet.addRow(['categories', sanitizeExcelCell(validCategories.join(', '))]).commit();
    metaSheet.commit();

    await workbook.commit();

    await writeAuditLog(db, {
      action: 'EXCEL_EXPORT_COMPLETED',
      performedBy: actorUid,
      targetInstituteId: scope === 'single' ? String(instituteIds[0] || '') : scope,
      reason: `Completed ${scope} export (${Object.entries(rowCounts)
        .map(([k, v]) => `${k}:${v}`)
        .join(', ')})`,
    });

    return { filePath: tempFilePath, rowCounts };
  } catch (err) {
    await fs.promises.unlink(tempFilePath).catch(() => {});
    await writeAuditLog(db, {
      action: 'EXCEL_EXPORT_FAILED',
      performedBy: actorUid,
      targetInstituteId: scope === 'single' ? String(instituteIds[0] || '') : scope,
      reason: `Export failed: ${err.message}`,
    });
    throw err;
  }
}

export function startExportJob(params) {
  cleanupExpiredExportJobs();
  const actorUid = params.adminUser?.uid || 'unknown';
  const scopeKey = `${actorUid}:${params.scope}:${(params.instituteIds || []).join(',')}`;
  if (activeExportScopes.has(scopeKey)) {
    throw new Error('An identical export job is already running. Please wait for it to finish.');
  }

  const jobId = `exp_${crypto.randomBytes(8).toString('hex')}`;
  const job = {
    jobId,
    adminUid: actorUid,
    scope: params.scope,
    categories: params.categories,
    status: 'running',
    processedInstitutes: 0,
    totalRows: 0,
    rowCounts: {},
    filePath: null,
    error: null,
    createdAt: Date.now(),
    completedAt: null,
    params: {
      scope: params.scope,
      instituteIds: params.instituteIds || [],
      filter: params.filter || {},
      categories: params.categories,
      dateFrom: params.dateFrom || null,
      dateTo: params.dateTo || null,
    },
  };
  exportJobs.set(jobId, job);
  activeExportScopes.add(scopeKey);

  runExportJobSync({ ...params, jobRecord: job })
    .then(({ filePath, rowCounts }) => {
      job.status = 'completed';
      job.filePath = filePath;
      job.rowCounts = rowCounts;
      job.completedAt = Date.now();
    })
    .catch((err) => {
      job.status = 'failed';
      job.error = err.message;
      job.completedAt = Date.now();
    })
    .finally(() => {
      activeExportScopes.delete(scopeKey);
    });

  return job;
}

export function getExportJob(jobId, adminUid) {
  cleanupExpiredExportJobs();
  const job = exportJobs.get(jobId);
  if (!job || job.adminUid !== adminUid) return null;
  return job;
}

export function cleanupExportJobFile(jobId) {
  const job = exportJobs.get(jobId);
  if (job?.filePath) {
    const target = job.filePath;
    job.filePath = null;
    fs.promises.unlink(target).catch(() => {});
  }
}

export function listExportJobs(adminUid = null, includeAll = false) {
  cleanupExpiredExportJobs();
  const list = [];
  for (const job of exportJobs.values()) {
    if (!includeAll && adminUid && job.adminUid !== adminUid) continue;
    list.push({
      jobId: job.jobId,
      adminUid: job.adminUid,
      operation: 'excel_export',
      scope: job.scope,
      categories: job.categories,
      status: job.status,
      processedInstitutes: job.processedInstitutes,
      totalRows: job.totalRows,
      rowCounts: job.rowCounts,
      error: job.error,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
      stale: job.status === 'running' && Date.now() - job.createdAt > 5 * 60 * 1000,
      retryEligible: job.status === 'failed',
      params: job.params || null,
    });
  }
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export function cleanupAllExpiredExportJobs() {
  const before = exportJobs.size;
  cleanupExpiredExportJobs();
  return before - exportJobs.size;
}

