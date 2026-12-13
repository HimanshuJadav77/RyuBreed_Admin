import crypto from 'crypto';
import ExcelJS from 'exceljs';
import {
  DATA_TRANSFER_LIMITS,
  EXCEL_SCHEMA_VERSION,
  WORKSHEET_DEFS,
  isSecretFieldName,
  stripSecretFields,
} from './excel-schema.js';

const previewCache = new Map();
const activeImportLocks = new Set();

function cleanupExpiredPreviews() {
  const now = Date.now();
  for (const [id, entry] of previewCache.entries()) {
    if (now - entry.createdAt > DATA_TRANSFER_LIMITS.PREVIEW_TTL_MS) {
      previewCache.delete(id);
    }
  }
}

function cellToPrimitive(cellValue) {
  if (cellValue === null || cellValue === undefined) return '';
  if (typeof cellValue === 'object') {
    if (cellValue.text !== undefined) return String(cellValue.text);
    if (Array.isArray(cellValue.richText)) {
      return cellValue.richText.map((r) => r.text || '').join('');
    }
    if (cellValue.result !== undefined) return cellValue.result;
    if (cellValue instanceof Date) return cellValue.toISOString();
  }
  return cellValue;
}

function parseCellValue(raw, colDef) {
  const val = cellToPrimitive(raw);
  const str = typeof val === 'string' ? val.trim() : String(val ?? '').trim();
  if (str === '') {
    return { empty: true, value: undefined };
  }

  switch (colDef.type) {
    case 'email': {
      // RFC 5322 compliant email regex (simplified but robust)
      if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(str)) {
        return { error: `Invalid email address "${str}"` };
      }
      return { value: str.toLowerCase() };
    }
    case 'integer_positive': {
      const n = Number(str);
      if (!Number.isInteger(n) || n <= 0) {
        return { error: `Must be a positive integer (got "${str}")` };
      }
      return { value: n };
    }
    case 'integer_nonneg': {
      const n = Number(str);
      if (!Number.isInteger(n) || n < 0) {
        return { error: `Must be a non-negative integer (got "${str}")` };
      }
      return { value: n };
    }
    case 'number_nonneg': {
      const n = Number(str);
      if (!Number.isFinite(n) || n < 0) {
        return { error: `Must be a non-negative number (got "${str}")` };
      }
      return { value: n };
    }
    case 'number_pct': {
      const n = Number(str);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        return { error: `Must be a percentage between 0 and 100 (got "${str}")` };
      }
      return { value: n };
    }
    case 'boolean': {
      const low = str.toLowerCase();
      if (low === 'true' || low === '1' || low === 'yes') return { value: true };
      if (low === 'false' || low === '0' || low === 'no') return { value: false };
      return { error: `Must be true/false (got "${str}")` };
    }
    case 'enum': {
      const match = (colDef.enumValues || []).find(
        (e) => e.toLowerCase() === str.toLowerCase()
      );
      if (!match) {
        return {
          error: `Must be one of: ${(colDef.enumValues || []).join(', ')} (got "${str}")`,
        };
      }
      return { value: match };
    }
    default:
      return { value: str };
  }
}

function isDescriptionRow(rowValues, def) {
  const firstVal = String(cellToPrimitive(rowValues[1]) || '');
  const firstCol = def.columns[0];
  return (
    firstVal.startsWith(`${firstCol.header} (Required)`) ||
    firstVal.startsWith(`${firstCol.header} (Optional)`)
  );
}

async function writeAuditLog(db, entry) {
  try {
    const id = `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    await db.collection('subscription_audit_logs').doc(id).set({
      ...entry,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[ExcelImport] Audit log write warning:', err.message);
  }
}

export async function previewExcelImport({
  db,
  buffer,
  fileName = 'upload.xlsx',
  adminUser,
  targetInstituteId = null,
  onConflict = 'reject', // 'reject' | 'skip' | 'update'
}) {
  cleanupExpiredPreviews();

  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buffer.length > DATA_TRANSFER_LIMITS.MAX_IMPORT_FILE_BYTES) {
    throw new Error(
      `File exceeds maximum allowed size of ${DATA_TRANSFER_LIMITS.MAX_IMPORT_FILE_BYTES / (1024 * 1024)} MB.`
    );
  }
  if (!String(fileName).toLowerCase().endsWith('.xlsx')) {
    throw new Error('Only .xlsx Excel workbooks are supported.');
  }
  // ZIP magic header PK\x03\x04
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Invalid .xlsx file signature.');
  }
  if (!['reject', 'skip', 'update'].includes(onConflict)) {
    throw new Error('Invalid conflict policy. Must be reject, skip, or update.');
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  // Validate Metadata schema version
  const metaSheet = wb.getWorksheet('Metadata');
  if (!metaSheet) {
    throw new Error('Missing required "Metadata" worksheet.');
  }
  let schemaVersion = null;
  metaSheet.eachRow((row) => {
    const k = String(cellToPrimitive(row.getCell(1).value) || '').trim();
    const v = String(cellToPrimitive(row.getCell(2).value) || '').trim();
    if (k === 'schemaVersion') schemaVersion = v;
  });
  if (schemaVersion !== EXCEL_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported or missing schemaVersion "${schemaVersion || 'none'}". Expected "${EXCEL_SCHEMA_VERSION}".`
    );
  }

  const errors = [];
  const previewRows = [];
  const validRecordsBySheet = {
    Institutes: [],
    Batches: [],
    Students: [],
    Attendance: [],
  };

  let totalRows = 0;
  let duplicateCount = 0;
  let skippedCount = 0;

  // Track within-workbook keys for duplicate & cross-sheet relationship checks
  const seenSheetDocKeys = new Map();
  const workbookBatchesByInst = new Map(); // instituteId -> Set<batchNameLower>
  const workbookStudentsByInst = new Map(); // instituteId -> Set<studentDocId>

  // Cache Firestore lookups per institute
  const instituteCache = new Map();
  const existingBatchesCache = new Map(); // instId -> { byId: Map, byName: Map }
  const existingStudentsCache = new Map(); // instId -> { byId: Map, byStudentId: Map }
  const existingAttendanceCache = new Map(); // instId -> Set<id>

  async function loadInstituteContext(instId) {
    if (!instituteCache.has(instId)) {
      const snap = await db.collection('institutes').doc(instId).get();
      instituteCache.set(instId, snap.exists ? { id: snap.id, ...snap.data() } : null);
    }
    return instituteCache.get(instId);
  }

  async function loadExistingBatches(instId) {
    if (!existingBatchesCache.has(instId)) {
      const snap = await db.collection('institutes').doc(instId).collection('batches').get();
      const byId = new Map();
      const byName = new Map();
      snap.forEach((doc) => {
        const d = doc.data() || {};
        byId.set(doc.id, d);
        if (d.name) byName.set(String(d.name).trim().toLowerCase(), doc.id);
      });
      existingBatchesCache.set(instId, { byId, byName });
    }
    return existingBatchesCache.get(instId);
  }

  async function loadExistingStudents(instId) {
    if (!existingStudentsCache.has(instId)) {
      const snap = await db.collection('institutes').doc(instId).collection('students').get();
      const byId = new Map();
      const byStudentId = new Map();
      snap.forEach((doc) => {
        const d = doc.data() || {};
        byId.set(doc.id, d);
        if (d.studentId) byStudentId.set(String(d.studentId).trim().toLowerCase(), doc.id);
      });
      existingStudentsCache.set(instId, { byId, byStudentId });
    }
    return existingStudentsCache.get(instId);
  }

  async function loadExistingAttendance(instId) {
    if (!existingAttendanceCache.has(instId)) {
      const snap = await db
        .collection('institutes')
        .doc(instId)
        .collection('attendanceRecords')
        .get();
      const ids = new Set();
      snap.forEach((doc) => ids.add(doc.id));
      existingAttendanceCache.set(instId, ids);
    }
    return existingAttendanceCache.get(instId);
  }

  // Process worksheets in dependency order: Institutes -> Batches -> Students -> Attendance
  const orderedSheets = ['Institutes', 'Batches', 'Students', 'Attendance'];
  for (const ws of wb.worksheets) {
    if (ws.name === 'Metadata') continue;
    const def = WORKSHEET_DEFS[ws.name];
    if (!def) {
      errors.push({
        worksheet: ws.name,
        row: 1,
        field: '_worksheet',
        reason: `Unknown worksheet "${ws.name}" is not supported.`,
      });
    } else if (!def.importable) {
      errors.push({
        worksheet: ws.name,
        row: 1,
        field: '_worksheet',
        reason: `Worksheet "${ws.name}" is export-only and cannot be imported.`,
      });
    }
  }

  for (const sheetName of orderedSheets) {
    const ws = wb.getWorksheet(sheetName);
    if (!ws) continue;

    const def = WORKSHEET_DEFS[sheetName];
    if (def.superAdminOnlyImport && !adminUser?.isSuperAdmin && adminUser?.role !== 'super_admin') {
      errors.push({
        worksheet: sheetName,
        row: 1,
        field: '_permission',
        reason: 'Super Admin role is required to bulk import Institutes.',
      });
      continue;
    }

    const headerRow = ws.getRow(1);
    const colIndexByKey = new Map();
    let hasSecretColumn = false;

    headerRow.eachCell((cell, colNum) => {
      const rawHeader = String(cellToPrimitive(cell.value) || '')
        .replace(/\*$/, '')
        .trim();
      if (!rawHeader) return;
      if (isSecretFieldName(rawHeader)) {
        hasSecretColumn = true;
        errors.push({
          worksheet: sheetName,
          row: 1,
          field: rawHeader,
          reason: `Forbidden credential/secret column "${rawHeader}" is not permitted in imports.`,
        });
      }
      colIndexByKey.set(rawHeader, colNum);
    });

    if (hasSecretColumn) continue;

    const missingRequiredHeaders = def.columns
      .filter((c) => c.required && !colIndexByKey.has(c.key))
      .map((c) => c.key);

    if (missingRequiredHeaders.length > 0) {
      errors.push({
        worksheet: sheetName,
        row: 1,
        field: missingRequiredHeaders.join(', '),
        reason: `Missing required column(s): ${missingRequiredHeaders.join(', ')}`,
      });
      continue;
    }

    const dataRowCount = Math.max(0, ws.rowCount - 1);
    if (dataRowCount > DATA_TRANSFER_LIMITS.MAX_IMPORT_ROWS_PER_SHEET) {
      errors.push({
        worksheet: sheetName,
        row: 1,
        field: '_rowLimit',
        reason: `Worksheet exceeds maximum of ${DATA_TRANSFER_LIMITS.MAX_IMPORT_ROWS_PER_SHEET} rows.`,
      });
      continue;
    }

    seenSheetDocKeys.set(sheetName, new Set());
    const seenKeys = seenSheetDocKeys.get(sheetName);

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      if (!row || row.cellCount === 0) continue;

      if (r === 2 && isDescriptionRow(row.values, def)) {
        continue;
      }

      // Skip completely blank rows
      const hasAnyValue = def.columns.some((c) => {
        const idx = colIndexByKey.get(c.key);
        if (!idx) return false;
        const v = String(cellToPrimitive(row.getCell(idx).value) || '').trim();
        return v.length > 0;
      });
      if (!hasAnyValue) continue;

      totalRows++;
      const record = {};
      let rowHasError = false;

      for (const colDef of def.columns) {
        const idx = colIndexByKey.get(colDef.key);
        const raw = idx ? row.getCell(idx).value : undefined;
        const parsed = parseCellValue(raw, colDef);
        if (parsed.error) {
          rowHasError = true;
          errors.push({
            worksheet: sheetName,
            row: r,
            field: colDef.key,
            reason: parsed.error,
          });
        } else if (parsed.empty) {
          if (colDef.required) {
            rowHasError = true;
            errors.push({
              worksheet: sheetName,
              row: r,
              field: colDef.key,
              reason: `Required field "${colDef.key}" is missing.`,
            });
          }
        } else {
          record[colDef.key] = parsed.value;
        }
      }

      if (rowHasError) {
        if (previewRows.length < 100) {
          previewRows.push({ worksheet: sheetName, row: r, status: 'invalid', ...record });
        }
        continue;
      }

      const instId = String(record.instituteId || '').trim();
      if (targetInstituteId && instId !== targetInstituteId) {
        errors.push({
          worksheet: sheetName,
          row: r,
          field: 'instituteId',
          reason: `Cross-institute mismatch: row belongs to "${instId}", expected "${targetInstituteId}".`,
        });
        if (previewRows.length < 100) {
          previewRows.push({ worksheet: sheetName, row: r, status: 'invalid', ...record });
        }
        continue;
      }

      if (sheetName !== 'Institutes') {
        const instDoc = await loadInstituteContext(instId);
        if (!instDoc) {
          errors.push({
            worksheet: sheetName,
            row: r,
            field: 'instituteId',
            reason: `Institute "${instId}" does not exist.`,
          });
          if (previewRows.length < 100) {
            previewRows.push({ worksheet: sheetName, row: r, status: 'invalid', ...record });
          }
          continue;
        }
      }

      const docKey =
        sheetName === 'Institutes' ? instId : `${instId}::${String(record.id).trim()}`;
      if (seenKeys.has(docKey)) {
        duplicateCount++;
        errors.push({
          worksheet: sheetName,
          row: r,
          field: sheetName === 'Institutes' ? 'instituteId' : 'id',
          reason: `Duplicate record key "${docKey}" within workbook.`,
        });
        if (previewRows.length < 100) {
          previewRows.push({ worksheet: sheetName, row: r, status: 'duplicate', ...record });
        }
        continue;
      }
      seenKeys.add(docKey);

      // Relationship & existing-doc duplicate checks
      let existsInDb = false;

      if (sheetName === 'Institutes') {
        const existing = await loadInstituteContext(instId);
        existsInDb = Boolean(existing);
      } else if (sheetName === 'Batches') {
        const { byId, byName } = await loadExistingBatches(instId);
        existsInDb = byId.has(record.id);
        const batchNameKey = String(record.name).trim().toLowerCase();
        const existingNameId = byName.get(batchNameKey);
        if (existingNameId && existingNameId !== record.id) {
          duplicateCount++;
          errors.push({
            worksheet: sheetName,
            row: r,
            field: 'name',
            reason: `Batch name "${record.name}" already exists in institute "${instId}".`,
          });
          if (previewRows.length < 100) {
            previewRows.push({ worksheet: sheetName, row: r, status: 'duplicate', ...record });
          }
          continue;
        }
        if (!workbookBatchesByInst.has(instId)) workbookBatchesByInst.set(instId, new Set());
        workbookBatchesByInst.get(instId).add(batchNameKey);
      } else if (sheetName === 'Students') {
        const { byId } = await loadExistingStudents(instId);
        existsInDb = byId.has(record.id);

        // Cross-institute relationship check: batch must exist in same institute
        const { byName: existingBatchNames } = await loadExistingBatches(instId);
        const wbBatches = workbookBatchesByInst.get(instId) || new Set();
        const batchKey = String(record.batch).trim().toLowerCase();
        if (!existingBatchNames.has(batchKey) && !wbBatches.has(batchKey)) {
          errors.push({
            worksheet: sheetName,
            row: r,
            field: 'batch',
            reason: `Referenced batch "${record.batch}" does not exist in institute "${instId}".`,
          });
          if (previewRows.length < 100) {
            previewRows.push({ worksheet: sheetName, row: r, status: 'invalid', ...record });
          }
          continue;
        }

        // Quota check for new student records
        if (!existsInDb) {
          const instDoc = await loadInstituteContext(instId);
          const maxStudents = Number(instDoc?.planSnapshot?.quotas?.maxStudents ?? 100);
          const pendingForInst = validRecordsBySheet.Students.filter(
            (s) => s.instituteId === instId && !s._isUpdate
          ).length;
          if (maxStudents >= 0 && maxStudents < 999999 && byId.size + pendingForInst + 1 > maxStudents) {
            errors.push({
              worksheet: sheetName,
              row: r,
              field: 'instituteId',
              reason: `Student quota exceeded for institute "${instId}" (limit: ${maxStudents}).`,
            });
            if (previewRows.length < 100) {
              previewRows.push({ worksheet: sheetName, row: r, status: 'invalid', ...record });
            }
            continue;
          }
        }

        if (!workbookStudentsByInst.has(instId)) workbookStudentsByInst.set(instId, new Set());
        workbookStudentsByInst.get(instId).add(record.id);
      } else if (sheetName === 'Attendance') {
        const existingIds = await loadExistingAttendance(instId);
        existsInDb = existingIds.has(record.id);

        // Relationship check: studentId must exist in same institute
        const { byId: existingStudents } = await loadExistingStudents(instId);
        const wbStudents = workbookStudentsByInst.get(instId) || new Set();
        if (!existingStudents.has(record.studentId) && !wbStudents.has(record.studentId)) {
          errors.push({
            worksheet: sheetName,
            row: r,
            field: 'studentId',
            reason: `Referenced student "${record.studentId}" does not exist in institute "${instId}".`,
          });
          if (previewRows.length < 100) {
            previewRows.push({ worksheet: sheetName, row: r, status: 'invalid', ...record });
          }
          continue;
        }
      }

      if (existsInDb && onConflict !== 'update') {
        duplicateCount++;
        if (onConflict === 'skip') {
          skippedCount++;
          if (previewRows.length < 100) {
            previewRows.push({ worksheet: sheetName, row: r, status: 'skipped', ...record });
          }
          continue;
        }
        errors.push({
          worksheet: sheetName,
          row: r,
          field: sheetName === 'Institutes' ? 'instituteId' : 'id',
          reason: `Record already exists in Firestore and conflict mode is "reject".`,
        });
        if (previewRows.length < 100) {
          previewRows.push({ worksheet: sheetName, row: r, status: 'duplicate', ...record });
        }
        continue;
      }

      const cleanRecord = stripSecretFields({
        ...record,
        _isUpdate: existsInDb,
        _rowNumber: r,
      });
      validRecordsBySheet[sheetName].push(cleanRecord);
      if (previewRows.length < 100) {
        previewRows.push({
          worksheet: sheetName,
          row: r,
          status: existsInDb ? 'update' : 'valid',
          ...record,
        });
      }
    }
  }

  const validCount = Object.values(validRecordsBySheet).reduce((acc, arr) => acc + arr.length, 0);
  const invalidCount = Math.max(0, totalRows - validCount - skippedCount);

  const previewId = `imp_${crypto.randomBytes(8).toString('hex')}`;
  previewCache.set(previewId, {
    previewId,
    adminUid: adminUser?.uid || 'unknown',
    fileName,
    createdAt: Date.now(),
    onConflict,
    targetInstituteId,
    validRecordsBySheet,
    errors,
    summary: {
      total: totalRows,
      valid: validCount,
      invalid: invalidCount,
      duplicate: duplicateCount,
      skipped: skippedCount,
    },
  });

  return {
    previewId,
    schemaVersion,
    fileName,
    onConflict,
    summary: {
      total: totalRows,
      valid: validCount,
      invalid: invalidCount,
      duplicate: duplicateCount,
      skipped: skippedCount,
    },
    errors,
    previewRows,
  };
}

export function getImportPreview(previewId, adminUid) {
  cleanupExpiredPreviews();
  const entry = previewCache.get(previewId);
  if (!entry) return null;
  if (entry.adminUid !== adminUid) return null;
  return entry;
}

export async function confirmExcelImport({ db, previewId, adminUser, confirm }) {
  if (confirm !== true) {
    throw new Error('Explicit confirmation (confirm: true) is required before importing.');
  }

  const entry = getImportPreview(previewId, adminUser?.uid || 'unknown');
  if (!entry) {
    throw new Error('Import preview expired or not found. Please re-upload the workbook.');
  }

  if (entry.summary.invalid > 0 && entry.onConflict === 'reject') {
    throw new Error(
      `Cannot import while ${entry.summary.invalid} invalid/conflicting rows remain. Download the error report and fix the workbook.`
    );
  }

  if (activeImportLocks.has(previewId)) {
    throw new Error('Import for this preview is already in progress.');
  }
  activeImportLocks.add(previewId);

  const actorUid = adminUser?.uid || 'unknown';
  await writeAuditLog(db, {
    action: 'EXCEL_IMPORT_INITIATED',
    performedBy: actorUid,
    targetInstituteId: entry.targetInstituteId || 'bulk',
    reason: `Initiated import from ${entry.fileName} (${entry.summary.valid} records)`,
  });

  let importedCount = 0;
  let updatedCount = 0;
  let failedBatches = 0;
  const batchErrors = [];

  try {
    const ops = [];
    const nowMs = Date.now();
    const nowIso = new Date().toISOString();

    for (const [sheetName, records] of Object.entries(entry.validRecordsBySheet)) {
      const def = WORKSHEET_DEFS[sheetName];
      for (const rec of records) {
        const { _isUpdate, _rowNumber, ...payload } = rec;
        let docRef;
        if (sheetName === 'Institutes') {
          docRef = db.collection('institutes').doc(payload.instituteId);
          payload.updatedAt = nowIso;
          if (!_isUpdate && !payload.createdAt) payload.createdAt = nowIso;
        } else {
          docRef = db
            .collection('institutes')
            .doc(payload.instituteId)
            .collection(def.collection)
            .doc(payload.id);
          if (!payload.lastModified && sheetName !== 'Attendance') {
            payload.lastModified = nowMs;
          }
          if (sheetName === 'Attendance' && !payload.markedAt) {
            payload.markedAt = nowMs;
          }
          payload.syncStatus = 1;
        }
        ops.push({ docRef, payload, isUpdate: Boolean(_isUpdate), sheetName, row: _rowNumber });
      }
    }

    for (let i = 0; i < ops.length; i += DATA_TRANSFER_LIMITS.BATCH_WRITE_SIZE) {
      const chunk = ops.slice(i, i + DATA_TRANSFER_LIMITS.BATCH_WRITE_SIZE);
      const batch = db.batch();
      for (const item of chunk) {
        batch.set(item.docRef, item.payload, { merge: item.isUpdate });
      }
      try {
        await batch.commit();
        for (const item of chunk) {
          if (item.isUpdate) updatedCount++;
          else importedCount++;
        }
      } catch (err) {
        failedBatches++;
        batchErrors.push({
          worksheet: chunk[0]?.sheetName || 'Batch',
          row: chunk[0]?.row || 0,
          field: '_batch',
          reason: `Batch commit failed (${chunk.length} rows): ${err.message}`,
        });
      }
    }

    previewCache.delete(previewId);

    const status = failedBatches === 0 ? 'completed' : 'partial_failure';
    await writeAuditLog(db, {
      action: failedBatches === 0 ? 'EXCEL_IMPORT_COMPLETED' : 'EXCEL_IMPORT_FAILED',
      performedBy: actorUid,
      targetInstituteId: entry.targetInstituteId || 'bulk',
      reason: `Import ${status}: created=${importedCount}, updated=${updatedCount}, skipped=${entry.summary.skipped}, failedBatches=${failedBatches}`,
    });

    return {
      status,
      importedCount,
      updatedCount,
      skippedCount: entry.summary.skipped,
      failedBatches,
      errors: batchErrors,
    };
  } catch (err) {
    await writeAuditLog(db, {
      action: 'EXCEL_IMPORT_FAILED',
      performedBy: actorUid,
      targetInstituteId: entry.targetInstituteId || 'bulk',
      reason: `Import failed: ${err.message}`,
    });
    throw err;
  } finally {
    activeImportLocks.delete(previewId);
  }
}

