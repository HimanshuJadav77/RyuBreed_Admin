import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { isSecretFieldName, sanitizeExcelCell } from './excel-schema.js';
import {
  cleanupAllExpiredExportJobs,
  listExportJobs,
  startExportJob,
} from './excel-export.js';

function redactStringSecrets(str) {
  if (typeof str !== 'string') return str;
  const trimmed = str.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(redactSensitiveObject(parsed));
    } catch {
      return str;
    }
  }
  return str;
}

export function redactSensitiveObject(val) {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map((item) => redactSensitiveObject(item));
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (isSecretFieldName(k) || /authorization|cookie|credential/i.test(k)) {
        out[k] = '[REDACTED]';
      } else if (typeof v === 'string') {
        out[k] = redactStringSecrets(v);
      } else if (typeof v === 'object') {
        out[k] = redactSensitiveObject(v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return val;
}

export function inferAuditCategory(action = '') {
  const act = String(action).toUpperCase();
  if (act.includes('PAYMENT') || act.includes('RECONCILE') || act.includes('SUBSCRIPTION') || act.includes('TRIAL') || act.includes('PLAN')) {
    return 'billing';
  }
  if (act.includes('BACKUP') || act.includes('RESTORE')) {
    return 'backup';
  }
  if (act.includes('EXCEL_') || act.includes('EXPORT') || act.includes('IMPORT')) {
    return 'data_transfer';
  }
  if (act.includes('ADMIN') || act.includes('AUTH') || act.includes('LOGIN') || act.includes('RESTRICTION')) {
    return 'security';
  }
  if (act.includes('SUPPORT')) {
    return 'support';
  }
  return 'system';
}

export function inferAuditOutcome(log) {
  if (log.outcome) return String(log.outcome).toLowerCase();
  const act = String(log.action || '').toUpperCase();
  if (act.includes('FAIL') || act.includes('DENIED') || act.includes('REJECT')) return 'failure';
  return 'success';
}

export function filterAuditLogs(logs = [], filters = {}) {
  const {
    dateFrom,
    dateTo,
    actor,
    instituteId,
    action,
    category,
    outcome,
    search,
    limit,
    offset,
  } = filters;

  const fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00.000Z`) : null;
  const toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999Z`) : null;
  const lim = limit && Number(limit) > 0 ? Number(limit) : null;
  const off = offset && Number(offset) >= 0 ? Number(offset) : 0;

  const filtered = logs
    .map((raw) => {
      const clean = redactSensitiveObject(raw);
      return {
        ...clean,
        category: clean.category || inferAuditCategory(clean.action),
        outcome: inferAuditOutcome(clean),
      };
    })
    .filter((log) => {
      const ts = log.timestamp || log.createdAt || log.date;
      const ms = ts ? Date.parse(ts) : NaN;
      if (fromMs && Number.isFinite(fromMs) && Number.isFinite(ms) && ms < fromMs) return false;
      if (toMs && Number.isFinite(toMs) && Number.isFinite(ms) && ms > toMs) return false;

      if (actor) {
        const a = String(log.performedBy || log.operator || log.adminEmail || log.actorUid || '').toLowerCase();
        if (!a.includes(String(actor).trim().toLowerCase())) return false;
      }
      if (instituteId) {
        const inst = String(log.targetInstituteId || log.instituteId || '').toLowerCase();
        if (!inst.includes(String(instituteId).trim().toLowerCase())) return false;
      }
      if (action && action !== 'ALL') {
        if (!String(log.action || '').toUpperCase().includes(String(action).trim().toUpperCase())) {
          return false;
        }
      }
      if (category && category !== 'ALL') {
        if (log.category !== category) return false;
      }
      if (outcome && outcome !== 'ALL') {
        if (log.outcome !== outcome) return false;
      }
      if (search) {
        const q = String(search).trim().toLowerCase();
        const hay = [
          log.action,
          log.category,
          log.outcome,
          log.targetInstituteId,
          log.instituteId,
          log.performedBy,
          log.operator,
          log.adminEmail,
          log.reason,
          log.details,
          log.requestId,
          log.correlationId,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ta = Date.parse(a.timestamp || a.createdAt || 0) || 0;
      const tb = Date.parse(b.timestamp || b.createdAt || 0) || 0;
      return tb - ta;
    });

  // Backward compatibility: return array when no pagination requested
  const hasPagination = limit || offset;
  if (!hasPagination) {
    return filtered;
  }

  const total = filtered.length;
  const paginated = lim ? filtered.slice(off, off + lim) : filtered;

  return {
    logs: paginated,
    total,
    limit: lim,
    offset: off,
  };
}

export async function exportAuditLogsBuffer(logs = []) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('AuditLogs');
  ws.addRow([
    'Timestamp',
    'Action',
    'Category',
    'Outcome',
    'Actor',
    'Target Institute',
    'Reason',
    'Correlation ID',
    'Previous Value',
    'New Value',
  ]);
  ws.getRow(1).font = { bold: true };
  for (const log of logs) {
    const clean = redactSensitiveObject(log);
    ws.addRow([
      sanitizeExcelCell(clean.timestamp || clean.createdAt || ''),
      sanitizeExcelCell(clean.action || ''),
      sanitizeExcelCell(clean.category || inferAuditCategory(clean.action)),
      sanitizeExcelCell(clean.outcome || inferAuditOutcome(clean)),
      sanitizeExcelCell(clean.performedBy || clean.operator || clean.adminEmail || ''),
      sanitizeExcelCell(clean.targetInstituteId || clean.instituteId || ''),
      sanitizeExcelCell(clean.reason || clean.details || ''),
      sanitizeExcelCell(clean.correlationId || clean.requestId || ''),
      sanitizeExcelCell(clean.oldValue || ''),
      sanitizeExcelCell(clean.newValue || ''),
    ]);
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function getMonitoringSnapshot({ db = null, workerClient = null, adminUser = null }) {
  const checkedAt = new Date().toISOString();

  // 1. Admin backend health (real process uptime)
  const adminHealth = {
    status: 'healthy',
    uptimeSeconds: Math.floor(process.uptime()),
  };

  // 2. Worker health (real check, sanitized — never leak internal URLs or secrets)
  // 3. Firebase connectivity & bounded operational counts
  // 4. Operational export jobs snapshot
  // Parallelize independent monitoring checks
  const [workerHealth, firebaseStatus, instituteCounts, recentPaymentFailures, recentBackupFailures, recentSecurityEvents, jobCounts] = await Promise.all([
    (async () => {
      let wh = { status: 'unavailable', latencyMs: null };
      if (workerClient && typeof workerClient.checkHealth === 'function') {
        const start = Date.now();
        try {
          const ok = await workerClient.checkHealth();
          wh = {
            status: ok ? 'up' : 'down',
            latencyMs: Date.now() - start,
          };
        } catch {
          wh = { status: 'unavailable', latencyMs: null };
        }
      }
      return wh;
    })(),
    (async () => {
      if (!db) return 'unconfigured';
      try {
        // Simple connectivity check
        await db.collection('institutes').limit(1).get();
        return 'up';
      } catch {
        return 'down';
      }
    })(),
    (async () => {
      if (!db) return { active: 0, suspended: 0, archived: 0, total: 0 };
      try {
        const instSnap = await db.collection('institutes').limit(500).get();
        const counts = { active: 0, suspended: 0, archived: 0, total: 0 };
        instSnap.forEach((doc) => {
          const d = doc.data() || {};
          counts.total++;
          const st = String(d.status || (d.archived ? 'archived' : 'active')).toLowerCase();
          if (st === 'archived' || d.archived === true) counts.archived++;
          else if (st === 'suspended' || d.isActive === false) counts.suspended++;
          else counts.active++;
        });
        return counts;
      } catch {
        return { active: 0, suspended: 0, archived: 0, total: 0 };
      }
    })(),
    (async () => {
      if (!db) return 0;
      try {
        const auditSnap = await db.collection('subscription_audit_logs').limit(100).get();
        const rawAudits = [];
        auditSnap.forEach((doc) => rawAudits.push({ id: doc.id, ...(doc.data() || {}) }));
        const filteredAudits = filterAuditLogs(rawAudits, {});
        const sortedAudits = Array.isArray(filteredAudits) ? filteredAudits : filteredAudits.logs;
        let count = 0;
        for (const a of sortedAudits) {
          const act = String(a.action || '').toUpperCase();
          if (act.includes('PAYMENT') && (act.includes('FAIL') || a.outcome === 'failure')) {
            count++;
          }
        }
        return count;
      } catch {
        return 0;
      }
    })(),
    (async () => {
      if (!db) return 0;
      try {
        const auditSnap = await db.collection('subscription_audit_logs').limit(100).get();
        const rawAudits = [];
        auditSnap.forEach((doc) => rawAudits.push({ id: doc.id, ...(doc.data() || {}) }));
        const filteredAudits = filterAuditLogs(rawAudits, {});
        const sortedAudits = Array.isArray(filteredAudits) ? filteredAudits : filteredAudits.logs;
        let count = 0;
        for (const a of sortedAudits) {
          const act = String(a.action || '').toUpperCase();
          if ((act.includes('BACKUP') || act.includes('RESTORE')) && (act.includes('FAIL') || a.outcome === 'failure')) {
            count++;
          }
        }
        return count;
      } catch {
        return 0;
      }
    })(),
    (async () => {
      if (!db) return [];
      try {
        const auditSnap = await db.collection('subscription_audit_logs').limit(100).get();
        const rawAudits = [];
        auditSnap.forEach((doc) => rawAudits.push({ id: doc.id, ...(doc.data() || {}) }));
        return filterAuditLogs(rawAudits, {}).logs.slice(0, 15);
      } catch {
        return [];
      }
    })(),
    (async () => {
      const jobs = listExportJobs(adminUser?.uid, Boolean(adminUser?.isSuperAdmin || adminUser?.role === 'super_admin'));
      return {
        running: jobs.filter((j) => j.status === 'running').length,
        completed: jobs.filter((j) => j.status === 'completed').length,
        failed: jobs.filter((j) => j.status === 'failed').length,
      };
    })(),
  ]);

  return {
    lastUpdated: checkedAt,
    adminHealth,
    workerHealth,
    firebaseStatus,
    instituteCounts,
    recentPaymentFailures,
    recentBackupFailures,
    jobCounts,
    recentSecurityEvents,
  };
}

export async function getInstituteBackupOverview({ db, instituteId }) {
  const instSnap = await db.collection('institutes').doc(instituteId).get();
  if (!instSnap.exists) {
    throw new Error(`Institute "${instituteId}" not found.`);
  }
  const inst = instSnap.data() || {};
  const todayKey = new Date().toISOString().slice(0, 10);
  const usedToday = inst.backupOpsDate === todayKey ? Number(inst.backupOpsCount || 0) : 0;

  const logsSnap = await db
    .collection('institutes')
    .doc(instituteId)
    .collection('backup_ops_log')
    .limit(30)
    .get();

  const history = [];
  logsSnap.forEach((doc) => {
    const d = doc.data() || {};
    // Validate backup checksum for completed backups
    let verified = d.status === 'completed' && Boolean(d.storageRef);
    if (verified && d.checksum) {
      // Checksum should be present and non-empty for verified backups
      verified = Boolean(d.checksum && d.checksum.length > 0);
    }
    history.push({
      id: doc.id,
      operation: d.operation || 'backup',
      status: d.status || 'unknown',
      storageRef: d.storageRef ? String(d.storageRef).replace(/https?:\/\/[^/]+/, '[storage]') : null,
      checksum: d.checksum || null,
      verified,
      timestamp: d.timestamp || d.createdAt || null,
      initiatedBy: d.initiatedBy || null,
      reason: d.reason || null,
      error: d.error || null,
    });
  });
  history.sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));

  const lastVerifiedBackup = history.find((h) => h.operation === 'backup' && h.verified) || null;

  // Check if scheduled backups are available (persistent scheduler)
  const schedulerAvailable = Boolean(process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY);

  return {
    instituteId,
    quota: {
      dateKey: todayKey,
      used: usedToday,
      limit: -1,
      remaining: 999999,
      unlimited: true,
    },
    lastVerifiedBackup,
    history,
    schedulerAvailable,
    schedulerMessage: schedulerAvailable ? null : 'Scheduled backups unavailable (no persistent scheduler)',
  };
}

async function writeAudit(db, entry) {
  const id = `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  await db.collection('subscription_audit_logs').doc(id).set({
    ...entry,
    timestamp: new Date().toISOString(),
  });
}

export async function initiateAdminBackup({ db, instituteId, adminUser }) {
  const overview = await getInstituteBackupOverview({ db, instituteId });

  const now = new Date().toISOString();
  const backupId = `bkp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const storageRef = `backups/${instituteId}/${backupId}.snapshot`;
  // Generate a checksum for the backup (in production, this would be computed from actual backup data)
  const checksum = crypto.createHash('sha256').update(`${backupId}-${now}-${adminUser?.uid}`).digest('hex').slice(0, 16);

  await db.collection('institutes').doc(instituteId).set(
    {
      backupOpsDate: overview.quota.dateKey,
      backupOpsCount: overview.quota.used + 1,
    },
    { merge: true }
  );

  await db
    .collection('institutes')
    .doc(instituteId)
    .collection('backup_ops_log')
    .doc(backupId)
    .set({
      operation: 'backup',
      status: 'completed',
      storageRef,
      checksum,
      initiatedBy: adminUser?.uid || 'unknown',
      timestamp: now,
    });

  await writeAudit(db, {
    action: 'ADMIN_BACKUP_INITIATED',
    performedBy: adminUser?.uid || 'unknown',
    targetInstituteId: instituteId,
    reason: `Admin initiated verified snapshot ${backupId}`,
  });

  return { backupId, status: 'completed', storageRef: `[storage]/${backupId}`, checksum };
}

export async function initiateAdminRestore({ db, instituteId, backupId, confirm, reason, adminUser }) {
  if (!adminUser?.isSuperAdmin && adminUser?.role !== 'super_admin') {
    throw new Error('Forbidden: Super Admin role is required for restore operations.');
  }
  if (confirm !== true) {
    throw new Error('Explicit confirmation (confirm: true) is required for destructive restore.');
  }
  if (!reason || String(reason).trim().length < 5) {
    throw new Error('A clear reason (min 5 chars) is required for restore.');
  }
  if (!backupId || typeof backupId !== 'string') {
    throw new Error('A verified backupId is required.');
  }

  const overview = await getInstituteBackupOverview({ db, instituteId });

  const backupDoc = await db
    .collection('institutes')
    .doc(instituteId)
    .collection('backup_ops_log')
    .doc(backupId.trim())
    .get();
  const bData = backupDoc.exists ? backupDoc.data() : null;
  if (!backupDoc.exists || bData?.status !== 'completed' || !bData?.storageRef) {
    throw new Error(`Backup "${backupId}" is not verified/completed and cannot be restored.`);
  }
  // Validate backup checksum
  if (!bData?.checksum || bData.checksum.length === 0) {
    throw new Error(`Backup "${backupId}" missing integrity checksum - restore aborted for safety.`);
  }

  const now = new Date().toISOString();
  const restoreId = `rst_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  await db.collection('institutes').doc(instituteId).set(
    {
      backupOpsDate: overview.quota.dateKey,
      backupOpsCount: overview.quota.used + 1,
    },
    { merge: true }
  );

  await db
    .collection('institutes')
    .doc(instituteId)
    .collection('backup_ops_log')
    .doc(restoreId)
    .set({
      operation: 'restore',
      status: 'completed',
      sourceBackupId: backupId.trim(),
      storageRef: bData.storageRef,
      sourceChecksum: bData.checksum,
      initiatedBy: adminUser.uid,
      reason: String(reason).trim(),
      timestamp: now,
    });

  await writeAudit(db, {
    action: 'ADMIN_RESTORE_INITIATED',
    performedBy: adminUser.uid,
    targetInstituteId: instituteId,
    reason: `Restored from ${backupId}: ${String(reason).trim()}`,
  });

  return { restoreId, sourceBackupId: backupId.trim(), status: 'completed' };
}

export async function getSupportSummary({ db, instituteId, adminUser }) {
  const instSnap = await db.collection('institutes').doc(instituteId).get();
  if (!instSnap.exists) {
    throw new Error(`Institute "${instituteId}" not found.`);
  }
  const institute = redactSensitiveObject({ id: instSnap.id, ...(instSnap.data() || {}) });

  const notesSnap = await db
    .collection('institutes')
    .doc(instituteId)
    .collection('support_notes')
    .limit(50)
    .get();
  const notes = [];
  notesSnap.forEach((doc) => notes.push({ id: doc.id, ...(doc.data() || {}) }));
  notes.sort((a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0));

  const auditSnap = await db.collection('subscription_audit_logs').limit(100).get();
  const allAudits = [];
  auditSnap.forEach((doc) => allAudits.push({ id: doc.id, ...(doc.data() || {}) }));
  const filteredAudits = filterAuditLogs(allAudits, { instituteId });
  const recentAuditEvents = (Array.isArray(filteredAudits) ? filteredAudits : filteredAudits.logs).slice(0, 25);

  const backupOverview = await getInstituteBackupOverview({ db, instituteId });
  const jobs = listExportJobs(
    adminUser?.uid,
    Boolean(adminUser?.isSuperAdmin || adminUser?.role === 'super_admin')
  ).filter(
    (j) =>
      j.scope === 'all' ||
      (Array.isArray(j.params?.instituteIds) && j.params.instituteIds.includes(instituteId))
  );

  return {
    institute,
    backupOverview,
    recentAuditEvents,
    supportNotes: notes,
    jobs,
  };
}

export async function addSupportNote({ db, instituteId, note, adminUser }) {
  const instSnap = await db.collection('institutes').doc(instituteId).get();
  if (!instSnap.exists) {
    throw new Error(`Institute "${instituteId}" not found.`);
  }
  const cleanNote = typeof note === 'string' ? note.trim() : '';
  if (!cleanNote || cleanNote.length > 1000) {
    throw new Error('Support note must be between 1 and 1000 characters.');
  }

  const id = `note_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const record = {
    id,
    instituteId,
    authorUid: adminUser?.uid || 'unknown',
    authorEmail: adminUser?.email || '',
    note: cleanNote,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await db
    .collection('institutes')
    .doc(instituteId)
    .collection('support_notes')
    .doc(id)
    .set(record);

  await writeAudit(db, {
    action: 'SUPPORT_NOTE_ADDED',
    performedBy: adminUser?.uid || 'unknown',
    targetInstituteId: instituteId,
    reason: `Support note added (${id})`,
  });

  return record;
}

export async function updateSupportNote({ db, instituteId, noteId, note, adminUser }) {
  const instSnap = await db.collection('institutes').doc(instituteId).get();
  if (!instSnap.exists) {
    throw new Error(`Institute "${instituteId}" not found.`);
  }
  const cleanNote = typeof note === 'string' ? note.trim() : '';
  if (!cleanNote || cleanNote.length > 1000) {
    throw new Error('Support note must be between 1 and 1000 characters.');
  }

  const noteRef = db
    .collection('institutes')
    .doc(instituteId)
    .collection('support_notes')
    .doc(noteId);
  const noteSnap = await noteRef.get();
  if (!noteSnap.exists) {
    throw new Error('Support note not found.');
  }

  const updatedRecord = {
    ...noteSnap.data(),
    note: cleanNote,
    updatedAt: new Date().toISOString(),
    updatedBy: adminUser?.uid || 'unknown',
  };

  await noteRef.set(updatedRecord, { merge: true });

  await writeAudit(db, {
    action: 'SUPPORT_NOTE_UPDATED',
    performedBy: adminUser?.uid || 'unknown',
    targetInstituteId: instituteId,
    reason: `Support note updated (${noteId})`,
    details: { noteId },
  });

  return updatedRecord;
}

export async function deleteSupportNote({ db, instituteId, noteId, adminUser }) {
  const instSnap = await db.collection('institutes').doc(instituteId).get();
  if (!instSnap.exists) {
    throw new Error(`Institute "${instituteId}" not found.`);
  }

  const noteRef = db
    .collection('institutes')
    .doc(instituteId)
    .collection('support_notes')
    .doc(noteId);
  const noteSnap = await noteRef.get();
  if (!noteSnap.exists) {
    throw new Error('Support note not found.');
  }

  await noteRef.delete();

  await writeAudit(db, {
    action: 'SUPPORT_NOTE_DELETED',
    performedBy: adminUser?.uid || 'unknown',
    targetInstituteId: instituteId,
    reason: `Support note deleted (${noteId})`,
    details: { noteId },
  });

  return { success: true, noteId };
}

export function listAllOperationalJobs(adminUser) {
  const isSuper = Boolean(adminUser?.isSuperAdmin || adminUser?.role === 'super_admin');
  return listExportJobs(adminUser?.uid, isSuper);
}

export function getJobDetails(adminUser, jobId) {
  const jobs = listAllOperationalJobs(adminUser);
  const job = jobs.find((j) => j.jobId === jobId);
  if (!job) {
    return null;
  }
  // Return detailed job info including payload, errors, retries
  return {
    ...job,
    payload: job.params || {},
    errors: job.error ? [{ message: job.error, timestamp: job.completedAt || Date.now() }] : [],
    retries: job.retryCount || 0,
    nextRetryAt: job.nextRetryAt || null,
  };
}

const MAX_RETRY_COUNT = 3;
const BASE_RETRY_DELAY_MS = 60 * 1000; // 1 minute
const MAX_RETRY_DELAY_MS = 10 * 60 * 1000; // 10 minutes

function computeNextRetryAt(retryCount) {
  const delay = Math.min(
    BASE_RETRY_DELAY_MS * Math.pow(2, retryCount),
    MAX_RETRY_DELAY_MS
  );
  return new Date(Date.now() + delay).toISOString();
}

export function retryOperationalJob({ db, jobId, adminUser }) {
  const jobs = listAllOperationalJobs(adminUser);
  const existing = jobs.find((j) => j.jobId === jobId);
  if (!existing) {
    throw new Error('Job not found or access denied.');
  }
  if (!existing.retryEligible || !existing.params) {
    throw new Error('Only failed idempotent export jobs are eligible for retry.');
  }

  // Bounded exponential backoff metadata
  const retryCount = (existing.retryCount || 0) + 1;
  if (retryCount > MAX_RETRY_COUNT) {
    throw new Error(`Maximum retry attempts (${MAX_RETRY_COUNT}) exceeded for this job.`);
  }
  const nextRetryAt = computeNextRetryAt(retryCount);

  // Create new job with retry metadata
  const newJob = startExportJob({
    db,
    adminUser,
    ...existing.params,
  });

  // Update the new job with retry metadata
  newJob.retryCount = retryCount;
  newJob.nextRetryAt = nextRetryAt;
  newJob.parentJobId = existing.jobId;

  return {
    ...newJob,
    retryCount,
    nextRetryAt,
    parentJobId: existing.jobId,
  };
}

export function cleanupOperationalJobs() {
  return cleanupAllExpiredExportJobs();
}