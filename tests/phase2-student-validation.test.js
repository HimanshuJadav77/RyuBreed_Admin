import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockFirestore } from './helpers/mock-firestore.js';
import {
  normalizeAndValidateIndianMobile,
  normalizeAdmissionDateMs,
  resolveStudentBatchFields,
} from '../src/controllers/domain/institute-data-domain.js';

test('Phase 2 Admin: normalizeAndValidateIndianMobile validates exact 10 digits', () => {
  assert.deepEqual(normalizeAndValidateIndianMobile('98765 43210'), { provided: true, value: '9876543210' });
  assert.deepEqual(normalizeAndValidateIndianMobile('98765-43210'), { provided: true, value: '9876543210' });
  assert.deepEqual(normalizeAndValidateIndianMobile(''), { provided: true, value: '' });
  assert.deepEqual(normalizeAndValidateIndianMobile(undefined), { provided: false });

  assert.throws(() => normalizeAndValidateIndianMobile('123456789'), (e) => e.statusCode === 400);
  assert.throws(() => normalizeAndValidateIndianMobile('98765432101'), (e) => e.statusCode === 400);
  assert.throws(() => normalizeAndValidateIndianMobile('98765abc10'), (e) => e.statusCode === 400);
});

test('Phase 2 Admin: normalizeAdmissionDateMs handles YYYY-MM-DD, Timestamp, ISO, and epoch ms without timezone shift', () => {
  assert.equal(normalizeAdmissionDateMs('2026-04-01'), Date.UTC(2026, 3, 1));
  assert.equal(normalizeAdmissionDateMs('2025-12-31'), Date.UTC(2025, 11, 31));
  assert.equal(normalizeAdmissionDateMs(1700000000000), 1700000000000);
  const tsSec = Math.floor(Date.UTC(2026, 0, 15) / 1000);
  assert.equal(normalizeAdmissionDateMs({ _seconds: tsSec }), Date.UTC(2026, 0, 15));
});

test('Phase 2 Admin: resolveStudentBatchFields maps batch <-> batchId and preserves unassigned', async () => {
  const db = createMockFirestore({
    'institutes/inst_1/batches/b_1': { id: 'b_1', name: 'Alpha Batch' },
    'institutes/inst_1/batches/b_2': { id: 'b_2', name: 'Beta Batch' },
  });

  const recByName = { batch: 'Alpha Batch' };
  await resolveStudentBatchFields(db, 'inst_1', recByName);
  assert.equal(recByName.batchId, 'b_1');
  assert.equal(recByName.batch, 'Alpha Batch');

  const recById = { batchId: 'b_2' };
  await resolveStudentBatchFields(db, 'inst_1', recById);
  assert.equal(recById.batchId, 'b_2');
  assert.equal(recById.batch, 'Beta Batch');

  const recUnassigned = { batch: '', batchId: '' };
  await resolveStudentBatchFields(db, 'inst_1', recUnassigned);
  assert.equal(recUnassigned.batchId, null);
  assert.equal(recUnassigned.batch, '');
});

