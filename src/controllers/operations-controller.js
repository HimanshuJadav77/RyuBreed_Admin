import { getFirestore } from '../config/firebase.js';
import { workerClient } from '../services/worker-api.js';
import {
  addSupportNote,
  updateSupportNote,
  deleteSupportNote,
  cleanupOperationalJobs,
  exportAuditLogsBuffer,
  filterAuditLogs,
  getInstituteBackupOverview,
  getMonitoringSnapshot,
  getSupportSummary,
  initiateAdminBackup,
  initiateAdminRestore,
  listAllOperationalJobs,
  getJobDetails,
  retryOperationalJob,
} from '../services/operations-service.js';

async function loadAuditLogsSource(req) {
  let logs = [];
  try {
    const resp = await workerClient.getAuditLogs(null);
    logs = resp.data || [];
  } catch {
    if (req.db || (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY)) {
      const db = req.db || getFirestore();
      const snap = await db.collection('subscription_audit_logs').limit(200).get();
      snap.forEach((doc) => {
        logs.push({ id: doc.id, ...(doc.data() || {}) });
      });
    }
  }
  return logs;
}

export const OperationsController = {
  async getFilteredAuditLogs(req, res) {
    try {
      const rawLogs = await loadAuditLogsSource(req);
      const { logs, total, limit, offset } = filterAuditLogs(rawLogs, req.query || {});
      return res.json({
        success: true,
        logs,
        total,
        limit,
        offset,
        user: req.session.adminUser,
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  },

  async exportAuditLogs(req, res) {
    try {
      const rawLogs = await loadAuditLogsSource(req);
      const { logs } = filterAuditLogs(rawLogs, req.query || {});
      const buffer = await exportAuditLogsBuffer(logs);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="ryubreed_audit_logs.xlsx"');
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  },

  rejectAuditMutation(req, res) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Audit logs are immutable and cannot be modified or deleted.',
    });
  },

  async getMonitoring(req, res) {
    try {
      const db =
        req.db ||
        (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
          ? getFirestore()
          : null);
      const snapshot = await getMonitoringSnapshot({
        db,
        workerClient,
        adminUser: req.session.adminUser,
      });
      return res.json({ success: true, monitoring: snapshot });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  },

  async getSupportInstitute(req, res) {
    try {
      const instituteId = String(req.query.instituteId || req.params.instituteId || '').trim();
      if (!instituteId) {
        return res.json({ success: true, summary: null, jobs: listAllOperationalJobs(req.session.adminUser) });
      }
      const db = req.db || getFirestore();
      const summary = await getSupportSummary({
        db,
        instituteId,
        adminUser: req.session.adminUser,
      });
      return res.json({
        success: true,
        summary: {
          ...summary,
          backups: summary.backupOverview?.history || [],
          notes: summary.supportNotes || [],
          backupQuota: summary.backupOverview?.quota || null,
        },
        jobs: summary.jobs,
      });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async createSupportNote(req, res) {
    try {
      const instituteId = String(req.params.instituteId || '').trim();
      const db = req.db || getFirestore();
      const note = await addSupportNote({
        db,
        instituteId,
        note: req.body?.note,
        adminUser: req.session.adminUser,
      });
      return res.json({ success: true, note });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async updateSupportNote(req, res) {
    try {
      const instituteId = String(req.params.instituteId || '').trim();
      const noteId = String(req.params.noteId || '').trim();
      const db = req.db || getFirestore();
      const note = await updateSupportNote({
        db,
        instituteId,
        noteId,
        note: req.body?.note,
        adminUser: req.session.adminUser,
      });
      return res.json({ success: true, note });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async deleteSupportNote(req, res) {
    try {
      const instituteId = String(req.params.instituteId || '').trim();
      const noteId = String(req.params.noteId || '').trim();
      const db = req.db || getFirestore();
      const result = await deleteSupportNote({
        db,
        instituteId,
        noteId,
        adminUser: req.session.adminUser,
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async getBackupOverview(req, res) {
    try {
      const instituteId = String(req.params.instituteId || '').trim();
      const db = req.db || getFirestore();
      const overview = await getInstituteBackupOverview({ db, instituteId });
      return res.json({ success: true, overview });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async triggerBackup(req, res) {
    try {
      const instituteId = String(req.params.instituteId || '').trim();
      const db = req.db || getFirestore();
      const result = await initiateAdminBackup({
        db,
        instituteId,
        adminUser: req.session.adminUser,
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  async triggerRestore(req, res) {
    try {
      const instituteId = String(req.params.instituteId || '').trim();
      const { backupId, confirm, reason } = req.body || {};
      const db = req.db || getFirestore();
      const result = await initiateAdminRestore({
        db,
        instituteId,
        backupId,
        confirm: confirm === true,
        reason,
        adminUser: req.session.adminUser,
      });
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  listJobs(req, res) {
    return res.json({
      success: true,
      jobs: listAllOperationalJobs(req.session.adminUser),
    });
  },

  async getJobDetails(req, res) {
    try {
      const jobId = String(req.params.jobId || '').trim();
      const job = getJobDetails(req.session.adminUser, jobId);
      if (!job) {
        return res.status(404).json({ success: false, error: 'Job not found or access denied.' });
      }
      return res.json({ success: true, job });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  retryJob(req, res) {
    try {
      const db = req.db || getFirestore();
      const job = retryOperationalJob({
        db,
        jobId: req.params.jobId,
        adminUser: req.session.adminUser,
      });
      return res.json({ success: true, job });
    } catch (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
  },

  cleanupJobs(req, res) {
    const removed = cleanupOperationalJobs();
    return res.json({ success: true, removed });
  },
};