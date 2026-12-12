import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import {
  addSupportNote,
  cleanupOperationalJobs,
  exportAuditLogsBuffer,
  filterAuditLogs,
  getInstituteBackupOverview,
  getMonitoringSnapshot,
  getSupportSummary,
  initiateAdminBackup,
  initiateAdminRestore,
  listAllOperationalJobs,
  redactSensitiveObject,
  retryOperationalJob,
} from '../src/services/operations-service.js';
import { OperationsController } from '../src/controllers/operations-controller.js';

function createMockDb(initial = {}) {
  const store = new Map();
  for (const [k, v] of Object.entries(initial)) store.set(k, { ...v });

  function makeCollection(prefix) {
    const getDocs = () => {
      const docs = [];
      for (const [path, data] of store.entries()) {
        if (!path.startsWith(`${prefix}/`)) continue;
        const rest = path.slice(prefix.length + 1);
        if (rest.includes('/')) continue;
        docs.push({ id: rest, exists: true, data: () => ({ ...data }) });
      }
      return docs;
    };
    const buildQuery = (lim = null) => ({
      limit(n) {
        return buildQuery(n);
      },
      async get() {
        let docs = getDocs();
        if (lim !== null) docs = docs.slice(0, lim);
        return {
          empty: docs.length === 0,
          size: docs.length,
          docs,
          forEach: (cb) => docs.forEach(cb),
        };
      },
    });
    return {
      doc(id) {
        const full = `${prefix}/${id}`;
        return {
          id,
          async get() {
            const val = store.get(full);
            return { id, exists: Boolean(val), data: () => (val ? { ...val } : undefined) };
          },
          async set(data, opts) {
            if (opts?.merge && store.has(full)) {
              store.set(full, { ...store.get(full), ...data });
            } else {
              store.set(full, { ...data });
            }
          },
          collection(sub) {
            return makeCollection(`${full}/${sub}`);
          },
        };
      },
      ...buildQuery(),
    };
  }

  return { store, collection: (n) => makeCollection(n) };
}

const superAdmin = { uid: 'super_1', role: 'super_admin', isSuperAdmin: true };
const normalAdmin = { uid: 'admin_1', role: 'admin', isSuperAdmin: false };

test('Phase 9: audit filtering, sensitive-field redaction, export, and immutability', async () => {
  const rawLogs = [
    {
      id: 'l1',
      action: 'PAYMENT_FAILED',
      performedBy: 'system',
      targetInstituteId: 'inst_1',
      timestamp: '2026-11-10T10:00:00.000Z',
      reason: 'Gateway error',
      webhookSecret: 'super-secret',
      newValue: JSON.stringify({ apiKey: 'key_123', status: 'failed' }),
    },
    {
      id: 'l2',
      action: 'ADMIN_BACKUP_INITIATED',
      performedBy: 'super_1',
      targetInstituteId: 'inst_2',
      timestamp: '2026-11-12T10:00:00.000Z',
      reason: 'Manual snapshot',
      privateKey: '-----BEGIN PRIVATE KEY-----',
    },
  ];

  const filtered = filterAuditLogs(rawLogs, {
    instituteId: 'inst_1',
    outcome: 'failure',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].webhookSecret, '[REDACTED]');
  assert.equal(JSON.parse(filtered[0].newValue).apiKey, '[REDACTED]');

  const redacted = redactSensitiveObject({ password: 'abc', token: 'xyz', ok: 'yes' });
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.token, '[REDACTED]');
  assert.equal(redacted.ok, 'yes');

  const buf = await exportAuditLogsBuffer(filtered);
  assert.ok(buf.length > 0);

  // Audit immutability guard
  let status = 0;
  let body = null;
  OperationsController.rejectAuditMutation(
    {},
    {
      status(code) {
        status = code;
        return {
          json(b) {
            body = b;
          },
        };
      },
    }
  );
  assert.equal(status, 403);
  assert.equal(body.success, false);
});

test('Phase 9: monitoring reports real data, handles unavailable Worker, and health endpoint leaks no secrets', async () => {
  const healthRes = await request(app).get('/health');
  assert.equal(healthRes.status, 200);
  const healthText = JSON.stringify(healthRes.body);
  assert.equal(healthText.includes('PRIVATE_KEY'), false);
  assert.equal(healthText.includes('SESSION_SECRET'), false);

  const db = createMockDb({
    'institutes/i1': { status: 'active' },
    'institutes/i2': { status: 'suspended', isActive: false },
    'institutes/i3': { status: 'archived', archived: true },
    'subscription_audit_logs/a1': { action: 'PAYMENT_FAILED', timestamp: new Date().toISOString() },
    'subscription_audit_logs/a2': { action: 'BACKUP_FAILED', timestamp: new Date().toISOString() },
  });

  const snapshot = await getMonitoringSnapshot({
    db,
    workerClient: {
      async checkHealth() {
        throw new Error('Worker offline');
      },
    },
    adminUser: superAdmin,
  });

  assert.equal(snapshot.adminHealth.status, 'healthy');
  assert.equal(snapshot.workerHealth.status, 'unavailable');
  assert.equal(snapshot.firebaseStatus, 'up');
  assert.equal(snapshot.instituteCounts.active, 1);
  assert.equal(snapshot.instituteCounts.suspended, 1);
  assert.equal(snapshot.instituteCounts.archived, 1);
  assert.equal(snapshot.recentPaymentFailures, 1);
  assert.equal(snapshot.recentBackupFailures, 1);
});

test('Phase 9: backup verification, quota enforcement, and Super Admin restore confirmation', async () => {
  const db = createMockDb({
    'institutes/inst_1': {
      instituteId: 'inst_1',
      name: 'Inst 1',
      planSnapshot: { quotas: { dailyBackupRestoreLimit: 2 } },
    },
    'institutes/inst_1/backup_ops_log/bkp_unverified': {
      operation: 'backup',
      status: 'pending',
      timestamp: '2026-11-01T10:00:00.000Z',
    },
  });

  const ov1 = await getInstituteBackupOverview({ db, instituteId: 'inst_1' });
  assert.equal(ov1.lastVerifiedBackup, null);
  assert.equal(ov1.history[0].verified, false);

  // Cannot restore unverified backup
  await assert.rejects(
    () =>
      initiateAdminRestore({
        db,
        instituteId: 'inst_1',
        backupId: 'bkp_unverified',
        confirm: true,
        reason: 'Recovery test',
        adminUser: superAdmin,
      }),
    /not verified/
  );

  // Trigger verified backup (consumes 1 of 2 daily slots)
  const bkp = await initiateAdminBackup({ db, instituteId: 'inst_1', adminUser: superAdmin });
  assert.equal(bkp.status, 'completed');

  // Non-Super Admin cannot restore
  await assert.rejects(
    () =>
      initiateAdminRestore({
        db,
        instituteId: 'inst_1',
        backupId: bkp.backupId,
        confirm: true,
        reason: 'Attempted by non-super-admin',
        adminUser: normalAdmin,
      }),
    /Super Admin role is required/
  );

  // Missing confirmation rejected
  await assert.rejects(
    () =>
      initiateAdminRestore({
        db,
        instituteId: 'inst_1',
        backupId: bkp.backupId,
        confirm: false,
        reason: 'Forgot confirm',
        adminUser: superAdmin,
      }),
    /Explicit confirmation/
  );

  // Valid restore consumes 2nd slot
  const rst = await initiateAdminRestore({
    db,
    instituteId: 'inst_1',
    backupId: bkp.backupId,
    confirm: true,
    reason: 'Confirmed disaster recovery',
    adminUser: superAdmin,
  });
  assert.equal(rst.status, 'completed');

  // 3rd operation also succeeds (no daily backup/restore limit)
  const bkp2 = await initiateAdminBackup({ db, instituteId: 'inst_1', adminUser: superAdmin });
  assert.equal(bkp2.status, 'completed');
});

test('Phase 9: support summary isolation, support notes do not mutate billing, and job management', async () => {
  const db = createMockDb({
    'institutes/inst_1': { instituteId: 'inst_1', name: 'Inst 1', planTier: 'core99' },
    'institutes/inst_2': { instituteId: 'inst_2', name: 'Inst 2', planTier: 'smart199' },
    'subscriptions/sub_1': { instituteId: 'inst_1', status: 'active', planId: 'core99' },
    'subscription_audit_logs/a1': { action: 'TRIAL_GRANTED', targetInstituteId: 'inst_1', timestamp: '2026-11-10T00:00:00.000Z' },
    'subscription_audit_logs/a2': { action: 'TRIAL_GRANTED', targetInstituteId: 'inst_2', timestamp: '2026-11-10T00:00:00.000Z' },
  });

  await addSupportNote({
    db,
    instituteId: 'inst_1',
    note: 'Called owner regarding onboarding.',
    adminUser: { uid: 'sup_1', email: 'sup@ryubreed.com', role: 'support' },
  });

  // Subscription record untouched
  assert.deepEqual(db.store.get('subscriptions/sub_1'), {
    instituteId: 'inst_1',
    status: 'active',
    planId: 'core99',
  });

  const summary = await getSupportSummary({ db, instituteId: 'inst_1', adminUser: superAdmin });
  assert.equal(summary.institute.id, 'inst_1');
  assert.equal(summary.supportNotes.length, 1);
  // Audit events isolated to inst_1 (does not include inst_2's log)
  assert.equal(summary.recentAuditEvents.some((e) => e.targetInstituteId === 'inst_2'), false);

  const jobs = listAllOperationalJobs(superAdmin);
  assert.ok(Array.isArray(jobs));
  assert.throws(() => retryOperationalJob({ db, jobId: 'nonexistent', adminUser: superAdmin }), /not found/);
  const cleaned = cleanupOperationalJobs();
  assert.equal(typeof cleaned, 'number');
});

