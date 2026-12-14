import { getFirestore } from '../../config/firebase.js';
import { hasDirectFirestoreAccess, normalizeTimestamp, isJsonRequest } from './dashboard-domain.js';
import { calculateStudentFeeAccount, resolveFeeStructure } from '../../services/fee-accounting.js';
import { calculateStudentAttendanceSummary } from '../../services/attendance-accounting.js';

function _getInstituteCollection(entity) {
  const defs = {
    students: 'students',
    batches: 'batches',
    staff: 'settings',
    attendance: 'attendanceRecords',
    feeStructures: 'feeStructures',
    feePayments: 'feePayments',
    homeworks: 'homeworks',
    tests: 'tests',
    studyMaterials: 'studyMaterials',
    lessonPlans: 'lessonPlans',
  };
  return defs[entity];
}

function _instituteDbRef(db, instituteId, entity) {
  const collection = _getInstituteCollection(entity);
  if (!collection) return null;
  return db.collection('institutes').doc(instituteId).collection(collection);
}

export async function getInstituteData(req, res) {
  try {
    const { instituteId } = req.params;
    const { entity } = req.params;

    // Validate entity type
    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    // Verify institute exists (best-effort, tolerate 403)
    let db;
    try {
      const hasAcc = hasDirectFirestoreAccess();
      if (hasAcc) {
        db = getFirestore();
        const instSnap = await db.collection('institutes').doc(instituteId).get();
        if (!instSnap.exists) {
          return res.status(404).json({ success: false, error: 'Institute not found.' });
        }
      } else {
        return res.status(404).json({ success: false, error: 'Institute not found.' });
      }
    } catch {
      // Best-effort: continue even if institute lookup fails
    }

    db = db || getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    // List records scoped under institutes/{instituteId}/
    let docs = [];
    try {
      if (entity === 'staff') {
        const staffDoc = await db
          .collection('institutes')
          .doc(instituteId)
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
            docs.push({
              id: member.id || member.staffId || '',
              ...member,
              subjects: Array.isArray(member.subjects) ? member.subjects.join(', ') : member.subjects || '',
            });
          }
        }
      } else {
        const snap = await collectionRef.limit(100).get();
        snap.forEach((doc) => {
          const d = doc.data() || {};
          d.id = doc.id;
          docs.push(d);
        });
        if (entity === 'students' && docs.length > 0) {
          try {
            const [structSnap, paySnap, attSnap] = await Promise.all([
              db.collection('institutes').doc(instituteId).collection('feeStructures').get(),
              db.collection('institutes').doc(instituteId).collection('feePayments').get(),
              db.collection('institutes').doc(instituteId).collection('attendanceRecords').get(),
            ]);
            const structures = [];
            structSnap.forEach((d) => structures.push({ id: d.id, ...(d.data() || {}) }));
            const payments = [];
            paySnap.forEach((d) => payments.push({ id: d.id, ...(d.data() || {}) }));
            const attendanceRecords = [];
            attSnap.forEach((d) => attendanceRecords.push({ id: d.id, ...(d.data() || {}) }));
            docs = docs.map((stu) => {
              const feeAccount = calculateStudentFeeAccount({
                student: stu,
                feeStructure: resolveFeeStructure(stu, structures),
                payments,
              });
              const attendanceSummary = calculateStudentAttendanceSummary({
                student: stu,
                records: attendanceRecords,
              });
              return {
                ...stu,
                feeAccount,
                feeStatus: feeAccount.statusLabel,
                attendanceSummary,
              };
            });
          } catch {
            // Non-blocking enrichment
          }
        }
      }
    } catch {
      // Non-blocking
    }

    if (isJsonRequest(req)) {
      return res.json({
        success: true,
        entity,
        instituteId,
        records: docs,
        user: req.session.adminUser,
      });
    }

    return res.render('institute-data', {
      title: `Institute Data: ${entity}`,
      entity,
      instituteId,
      records: docs,
      user: req.session.adminUser,
    });
  } catch (e) {
    if (isJsonRequest(req)) {
      return res.status(500).json({ success: false, error: e.message });
    }
    return res.render('institute-data', {
      title: 'Institute Data',
      error: e.message,
      user: req.session.adminUser,
    });
  }
}

export async function getInstituteRecord(req, res) {
  try {
    const { instituteId, entity, recordId } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    if (entity === 'staff') {
      const staffDoc = await db
        .collection('institutes')
        .doc(instituteId)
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
        const member = list.find((m) => m.id === recordId || m.staffId === recordId);
        if (member) {
          return res.json({ success: true, record: { ...member, id: recordId } });
        }
      }
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }

    const doc = await collectionRef.doc(recordId).get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }
    return res.json({ success: true, record: { id: doc.id, ...doc.data() } });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
}

function _normalizeStudentRollScope(record) {
  const roll = String(record?.rollNo ?? record?.rollNumber ?? '').trim().toLowerCase();
  const batchId = String(record?.batchId ?? '').trim().toLowerCase();
  const batchName = String(record?.batch ?? '').trim().toLowerCase();
  const status = String(record?.status ?? 'active').trim().toLowerCase();
  return { roll, batchId, batchName, status };
}

function _sameBatchScope(a, b) {
  if (a.batchId && b.batchId) return a.batchId === b.batchId;
  if (a.batchName && b.batchName) return a.batchName === b.batchName;
  return false;
}

export function normalizeAndValidateIndianMobile(raw, fieldLabel = 'mobile number') {
  if (raw === undefined) return { provided: false };
  if (raw === null || String(raw).trim() === '') return { provided: true, value: '' };
  const cleaned = String(raw).replace(/[\s\-()]/g, '');
  if (!/^\d{10}$/.test(cleaned)) {
    const err = new Error(`Invalid ${fieldLabel}: must be an exact 10-digit mobile number.`);
    err.statusCode = 400;
    throw err;
  }
  return { provided: true, value: cleaned };
}

export function normalizeAdmissionDateMs(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.trunc(raw);
  }
  if (typeof raw === 'object') {
    if (typeof raw.toDate === 'function') {
      const d = raw.toDate();
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
    const sec = raw._seconds ?? raw.seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      const d = new Date(sec * 1000);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    }
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate());
  }
  const str = String(raw).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (dateOnly) {
    return Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  if (/^\d+$/.test(str)) {
    return Number(str);
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  }
  const err = new Error('Invalid admissionDate format.');
  err.statusCode = 400;
  throw err;
}

export async function resolveStudentBatchFields(db, instituteId, record) {
  const batchesCol = db.collection('institutes').doc(instituteId).collection('batches');
  const rawBatchId = String(record.batchId ?? '').trim();
  const rawBatchName = String(record.batch ?? '').trim();
  if (!rawBatchId && !rawBatchName) {
    record.batchId = null;
    record.batch = '';
    return;
  }
  const snap = await batchesCol.get();
  const batches = (snap.docs || []).map((d) => ({
    id: d.id,
    ...(typeof d.data === 'function' ? d.data() : d),
  }));
  if (rawBatchId) {
    const byId = batches.find((b) => String(b.id) === rawBatchId || String(b.batchId || '') === rawBatchId);
    if (byId) {
      record.batchId = byId.id;
      record.batch = byId.name || rawBatchName || byId.id;
      return;
    }
  }
  if (rawBatchName) {
    const matches = batches.filter(
      (b) => String(b.name || '').trim().toLowerCase() === rawBatchName.toLowerCase()
    );
    if (matches.length === 1) {
      record.batchId = matches[0].id;
      record.batch = matches[0].name;
      return;
    }
  }
}

export async function assertActiveStudentRollUnique(txOrNull, collectionRef, candidate, excludeRecordId = null) {
  const candScope = _normalizeStudentRollScope(candidate);
  if (candScope.status !== 'active' || !candScope.roll || (!candScope.batchId && !candScope.batchName)) {
    return;
  }
  const snap = txOrNull ? await txOrNull.get(collectionRef) : await collectionRef.get();
  const docs = snap.docs || [];
  for (const d of docs) {
    if (excludeRecordId && d.id === excludeRecordId) continue;
    const data = typeof d.data === 'function' ? d.data() : d;
    const otherScope = _normalizeStudentRollScope(data);
    if (otherScope.status === 'active' && otherScope.roll === candScope.roll && _sameBatchScope(candScope, otherScope)) {
      const err = new Error(
        `Roll number "${candidate.rollNo ?? candidate.rollNumber}" is already assigned to an active student in this batch.`
      );
      err.statusCode = 409;
      throw err;
    }
  }
}

const BATCH_TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseHhMmToMinutes(raw) {
  const m = BATCH_TIME_HHMM_RE.exec(String(raw ?? '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function validateAndNormalizeBatchTimes(body, existingBatch = null) {
  const result = { ...body };
  const hasStart = Object.prototype.hasOwnProperty.call(result, 'startTime');
  const hasEnd = Object.prototype.hasOwnProperty.call(result, 'endTime');

  const startRaw = hasStart
    ? String(result.startTime ?? '').trim()
    : String(existingBatch?.startTime ?? '').trim();
  const endRaw = hasEnd
    ? String(result.endTime ?? '').trim()
    : String(existingBatch?.endTime ?? '').trim();

  if (!startRaw && !endRaw) {
    if (hasStart) result.startTime = '';
    if (hasEnd) result.endTime = '';
    return result;
  }

  if (!startRaw || !endRaw) {
    const err = new Error('Both startTime and endTime must be provided together.');
    err.statusCode = 400;
    throw err;
  }

  const startMins = parseHhMmToMinutes(startRaw);
  const endMins = parseHhMmToMinutes(endRaw);
  if (startMins === null || endMins === null) {
    const err = new Error('startTime and endTime must be valid 24-hour HH:mm times.');
    err.statusCode = 400;
    throw err;
  }

  if (endMins <= startMins) {
    const err = new Error('endTime must be later than startTime.');
    err.statusCode = 400;
    throw err;
  }

  result.startTime = startRaw;
  result.endTime = endRaw;
  result.time = `${startRaw} - ${endRaw}`;
  return result;
}

export async function createStaffDirectoryRecord(db, instituteId, rawBody = {}, nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const cleanBody = { ...(rawBody || {}) };
  delete cleanBody._csrf;
  const record = {
    ...cleanBody,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastModified: nowMs,
  };
  const staffDocRef = db
    .collection('institutes')
    .doc(instituteId)
    .collection('settings')
    .doc('staff_directory');
  const staffDoc = await staffDocRef.get();
  let list = [];
  if (staffDoc.exists) {
    const rawVal = staffDoc.data()?.value;
    if (Array.isArray(rawVal)) list = [...rawVal];
    else if (typeof rawVal === 'string') {
      try {
        const parsed = JSON.parse(rawVal);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    }
  }
  const staffId = String(record.id || record.staffId || `STF-${nowMs}-${Math.random().toString(36).slice(2, 6)}`);
  const createdStaff = { ...record, id: staffId, staffId: record.staffId || staffId };
  list.push(createdStaff);
  await staffDocRef.set({ value: list, lastModified: nowMs }, { merge: true });
  return createdStaff;
}

export async function createInstituteData(req, res) {
  try {
    const { instituteId, entity } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cleanBody = { ...(req.body || {}) };
    delete cleanBody._csrf;
    const record = {
      ...cleanBody,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastModified: nowMs,
    };

    if (entity === 'staff') {
      const createdStaff = await createStaffDirectoryRecord(db, instituteId, req.body, nowMs);
      return res.status(201).json({
        success: true,
        record: createdStaff,
        message: 'Record created successfully.',
      });
    }

    if (entity === 'students') {
      const phoneRes = normalizeAndValidateIndianMobile(record.phone, 'student phone');
      if (phoneRes.provided) record.phone = phoneRes.value;
      const parentPhoneRes = normalizeAndValidateIndianMobile(record.parentPhone, 'parent phone');
      if (parentPhoneRes.provided) record.parentPhone = parentPhoneRes.value;

      if (record.admissionDate !== undefined && record.admissionDate !== null && record.admissionDate !== '') {
        record.admissionDate = normalizeAdmissionDateMs(record.admissionDate);
      } else {
        const now = new Date();
        record.admissionDate = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      }

      await resolveStudentBatchFields(db, instituteId, record);

      const roll = String(record.rollNo ?? record.rollNumber ?? '').trim();
      if (roll) {
        record.rollNo = roll;
        record.rollNumber = roll;
      }
      const status = String(record.status ?? 'active').trim().toLowerCase();
      record.status = status || 'active';
      if (record.status !== 'active' && !record.leftOn) {
        record.leftOn = nowIso;
      }

      if (typeof db.runTransaction === 'function') {
        const created = await db.runTransaction(async (tx) => {
          await assertActiveStudentRollUnique(tx, collectionRef, record);
          const docRef = collectionRef.doc();
          tx.set(docRef, record);
          return { id: docRef.id, ...record };
        });
        return res.status(201).json({
          success: true,
          record: created,
          message: 'Record created successfully.',
        });
      }

      await assertActiveStudentRollUnique(null, collectionRef, record);
    } else if (entity === 'batches') {
      Object.assign(record, validateAndNormalizeBatchTimes(record));
    }

    const docRef = await collectionRef.add(record);
    return res.status(201).json({
      success: true,
      record: { id: docRef.id, ...record },
      message: 'Record created successfully.',
    });
  } catch (e) {
    return res.status(e.statusCode || 400).json({ success: false, error: e.message });
  }
}

export async function updateInstituteData(req, res) {
  try {
    const { instituteId, entity, recordId } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    if (entity === 'staff') {
      const staffDoc = await db
        .collection('institutes')
        .doc(instituteId)
        .collection('settings')
        .doc('staff_directory')
        .get();
      if (!staffDoc.exists) {
        return res.status(404).json({ success: false, error: 'Staff directory not found.' });
      }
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
      const idx = list.findIndex((m) => m.id === recordId || m.staffId === recordId);
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }
      list[idx] = { ...list[idx], ...req.body, updatedAt: new Date().toISOString() };
      await staffDoc.ref.set({ value: list }, { merge: true });
      return res.json({ success: true, record: list[idx], message: 'Record updated successfully.' });
    }

    const docRef = collectionRef.doc(recordId);
    if (entity === 'students') {
      const nowIso = new Date().toISOString();
      const phoneRes = normalizeAndValidateIndianMobile(req.body?.phone, 'student phone');
      const parentPhoneRes = normalizeAndValidateIndianMobile(req.body?.parentPhone, 'parent phone');
      const normalizedBody = { ...req.body };
      if (phoneRes.provided) normalizedBody.phone = phoneRes.value;
      if (parentPhoneRes.provided) normalizedBody.parentPhone = parentPhoneRes.value;
      if (normalizedBody.admissionDate !== undefined && normalizedBody.admissionDate !== null && normalizedBody.admissionDate !== '') {
        normalizedBody.admissionDate = normalizeAdmissionDateMs(normalizedBody.admissionDate);
      }
      if (normalizedBody.batchId !== undefined || normalizedBody.batch !== undefined) {
        await resolveStudentBatchFields(db, instituteId, normalizedBody);
      }

      const applyStudentUpdate = async (txOrNull) => {
        const doc = txOrNull ? await txOrNull.get(docRef) : await docRef.get();
        if (!doc.exists) {
          const err = new Error('Record not found.');
          err.statusCode = 404;
          throw err;
        }
        const existingData = doc.data() || {};
        const merged = { ...existingData, ...normalizedBody, updatedAt: nowIso, lastModified: Date.now() };
        const roll = String(merged.rollNo ?? merged.rollNumber ?? '').trim();
        if (roll) {
          merged.rollNo = roll;
          merged.rollNumber = roll;
        }
        const prevStatus = String(existingData.status ?? 'active').trim().toLowerCase();
        const nextStatus = String(merged.status ?? prevStatus).trim().toLowerCase();
        merged.status = nextStatus;
        if (nextStatus === 'active') {
          await assertActiveStudentRollUnique(txOrNull, collectionRef, merged, recordId);
          merged.leftOn = null;
        } else if (prevStatus === 'active' && !merged.leftOn) {
          merged.leftOn = nowIso;
        }
        if (txOrNull) {
          txOrNull.set(docRef, merged, { merge: true });
        } else {
          await docRef.set(merged, { merge: true });
        }
        return { id: recordId, ...merged };
      };

      const updatedRecord = typeof db.runTransaction === 'function'
        ? await db.runTransaction(async (tx) => applyStudentUpdate(tx))
        : await applyStudentUpdate(null);

      return res.json({ success: true, record: updatedRecord, message: 'Record updated successfully.' });
    }

    const doc = await docRef.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }
    const existingData = doc.data() || {};
    const updatePayload = entity === 'batches'
      ? validateAndNormalizeBatchTimes(req.body || {}, existingData)
      : { ...req.body };
    const nowMs = Date.now();
    await docRef.set(
      { ...updatePayload, updatedAt: new Date(nowMs).toISOString(), lastModified: nowMs },
      { merge: true }
    );
    return res.json({ success: true, record: { id: recordId, ...existingData, ...updatePayload }, message: 'Record updated successfully.' });
  } catch (e) {
    return res.status(e.statusCode || 400).json({ success: false, error: e.message });
  }
}

export async function deleteInstituteData(req, res) {
  try {
    const { instituteId, entity, recordId } = req.params;

    const validEntities = [
      'students', 'batches', 'staff', 'attendance',
      'feeStructures', 'feePayments', 'homeworks', 'tests',
      'studyMaterials', 'lessonPlans',
    ];
    if (!validEntities.includes(entity)) {
      return res.status(400).json({ success: false, error: 'Invalid entity type.' });
    }

    const db = getFirestore();
    const collectionRef = _instituteDbRef(db, instituteId, entity);

    if (!collectionRef) {
      return res.status(400).json({ success: false, error: 'Unknown entity type.' });
    }

    if (entity === 'staff') {
      const staffDoc = await db
        .collection('institutes')
        .doc(instituteId)
        .collection('settings')
        .doc('staff_directory')
        .get();
      if (!staffDoc.exists) {
        return res.status(404).json({ success: false, error: 'Staff directory not found.' });
      }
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
      const idx = list.findIndex((m) => m.id === recordId || m.staffId === recordId);
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }
      list.splice(idx, 1);
      await staffDoc.ref.set({ value: list }, { merge: true });
      return res.json({ success: true, message: 'Record deleted successfully.' });
    }

    const docRef = collectionRef.doc(recordId);
    const doc = await docRef.get();
    if (!doc.exists) {
      return res.status(404).json({ success: false, error: 'Record not found.' });
    }
    await docRef.delete();
    return res.json({ success: true, message: 'Record deleted successfully.' });
  } catch (e) {
    return res.status(400).json({ success: false, error: e.message });
  }
}

export async function streamInstituteData(req, res, { getFirestoreImpl } = {}) {
  const { instituteId } = req.params;
  if (!instituteId || typeof instituteId !== 'string') {
    return res.status(400).json({ success: false, error: 'instituteId is required.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  const unsubscribers = [];
  let keepaliveTimer = null;
  let flushTimer = null;
  const pendingEntities = new Map();

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (keepaliveTimer) clearInterval(keepaliveTimer);
    if (flushTimer) clearTimeout(flushTimer);
    pendingEntities.clear();
    while (unsubscribers.length > 0) {
      const unsub = unsubscribers.pop();
      try {
        if (typeof unsub === 'function') unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  req.on('close', cleanup);
  res.on('close', cleanup);

  const sendEvent = (eventName, payload) => {
    if (closed || res.writableEnded) return;
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      cleanup();
    }
  };

  const queueChange = (entity, type, id) => {
    if (closed) return;
    pendingEntities.set(entity, { entity, type, id, at: Date.now() });
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      if (closed) return;
      for (const item of pendingEntities.values()) {
        sendEvent('change', item);
      }
      pendingEntities.clear();
    }, 200);
  };

  try {
    const db = (getFirestoreImpl || getFirestore)();
    const instDoc = db.collection('institutes').doc(instituteId);

    const streamEntities = [
      { entity: 'students', collection: 'students' },
      { entity: 'batches', collection: 'batches' },
      { entity: 'attendance', collection: 'attendanceRecords' },
      { entity: 'feeStructures', collection: 'feeStructures' },
      { entity: 'feePayments', collection: 'feePayments' },
      { entity: 'homeworks', collection: 'homeworks' },
      { entity: 'tests', collection: 'tests' },
      { entity: 'studyMaterials', collection: 'studyMaterials' },
      { entity: 'lessonPlans', collection: 'lessonPlans' },
    ];

    for (const { entity, collection } of streamEntities) {
      const colRef = instDoc.collection(collection);
      if (typeof colRef.onSnapshot !== 'function') continue;
      let initialized = false;
      const unsub = colRef.onSnapshot(
        (snap) => {
          if (!initialized) {
            initialized = true;
            return;
          }
          const changes = typeof snap.docChanges === 'function' ? snap.docChanges() : [];
          if (changes.length > 0) {
            const first = changes[0];
            queueChange(entity, first.type || 'modified', first.doc?.id || null);
          }
        },
        (err) => {
          sendEvent('stream_error', { entity, message: err?.message || 'Listener error' });
        }
      );
      unsubscribers.push(unsub);
    }

    const staffDocRef = instDoc.collection('settings').doc('staff_directory');
    if (typeof staffDocRef.onSnapshot === 'function') {
      let staffInitialized = false;
      const unsubStaff = staffDocRef.onSnapshot(
        () => {
          if (!staffInitialized) {
            staffInitialized = true;
            return;
          }
          queueChange('staff', 'modified', 'staff_directory');
        },
        (err) => {
          sendEvent('stream_error', { entity: 'staff', message: err?.message || 'Listener error' });
        }
      );
      unsubscribers.push(unsubStaff);
    }

    keepaliveTimer = setInterval(() => {
      if (closed || res.writableEnded) {
        cleanup();
        return;
      }
      try {
        res.write(': keepalive\n\n');
      } catch {
        cleanup();
      }
    }, 25000);
    keepaliveTimer.unref?.();

    sendEvent('connected', { instituteId, at: Date.now() });
  } catch (e) {
    sendEvent('stream_error', { message: e.message || 'Unable to start stream' });
    cleanup();
    if (!res.writableEnded) res.end();
  }
}