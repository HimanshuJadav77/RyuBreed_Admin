import test from 'node:test';
import assert from 'node:assert/strict';
import { workerClient, WorkerApiClient } from '../src/services/worker-api.js';
import { OperationsController } from '../src/controllers/operations-controller.js';
import { createMockFirestore } from './helpers/mock-firestore.js';

test('WorkerApiClient: shared workerClient singleton is an instance of WorkerApiClient with checkHealth()', () => {
  assert.ok(workerClient instanceof WorkerApiClient);
  assert.equal(typeof workerClient.checkHealth, 'function');
});

test('OperationsController.getSupportSummary: returns backups, notes, and unlimited backupQuota for SupportView', async () => {
  const db = createMockFirestore({
    'institutes/inst_bkp_1': { id: 'inst_bkp_1', name: 'Test Institute' },
    'institutes/inst_bkp_1/backup_ops_log/bkp_1': {
      operation: 'backup',
      status: 'completed',
      storageRef: 'backups/inst_bkp_1/bkp_1.snapshot',
      checksum: 'abcdef1234567890',
      timestamp: '2026-12-14T10:00:00.000Z',
    },
    'institutes/inst_bkp_1/support_notes/note_1': {
      id: 'note_1',
      instituteId: 'inst_bkp_1',
      note: 'Verified note',
      createdAt: '2026-12-14T10:01:00.000Z',
    },
  });

  const req = {
    query: { instituteId: 'inst_bkp_1' },
    params: {},
    db,
    session: { adminUser: { uid: 'super_1', role: 'super_admin', isSuperAdmin: true } },
  };
  let statusCode = 200;
  let payload = null;
  const res = {
    status(c) { statusCode = c; return this; },
    json(p) { payload = p; return this; },
  };

  await OperationsController.getSupportInstitute(req, res);
  assert.equal(statusCode, 200);
  assert.equal(payload.success, true);
  assert.equal(payload.summary.backups.length, 1);
  assert.equal(payload.summary.backups[0].id, 'bkp_1');
  assert.equal(payload.summary.notes.length, 1);
  assert.equal(payload.summary.backupQuota.unlimited, true);
  assert.equal(payload.summary.backupQuota.limit, -1);
});
