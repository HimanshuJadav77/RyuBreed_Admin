import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockFirestore } from './helpers/mock-firestore.js';
import { assertActiveStudentRollUnique } from '../src/controllers/domain/institute-data-domain.js';

test('Phase 1 Admin: rejects duplicate active rollNo in same batch (batch or batchId)', async () => {
  const db = createMockFirestore({
    'institutes/inst_1/students/stu_1': {
      id: 'stu_1',
      studentId: 'STD-001',
      name: 'Alice',
      batch: 'Batch Alpha',
      batchId: 'b_alpha',
      rollNo: '101',
      status: 'active',
    },
  });
  const col = db.collection('institutes').doc('inst_1').collection('students');

  await assert.rejects(
    () =>
      assertActiveStudentRollUnique(null, col, {
        rollNumber: '101',
        batch: 'Batch Alpha',
        status: 'active',
      }),
    (err) => err.statusCode === 409
  );

  // Same roll in another batch is allowed
  await assertActiveStudentRollUnique(null, col, {
    rollNo: '101',
    batch: 'Batch Beta',
    batchId: 'b_beta',
    status: 'active',
  });
});

test('Phase 1 Admin: allows reusing rollNo when prior student is inactive/left', async () => {
  const db = createMockFirestore({
    'institutes/inst_1/students/stu_old': {
      id: 'stu_old',
      studentId: 'STD-001',
      name: 'Old Student',
      batch: 'Batch Alpha',
      batchId: 'b_alpha',
      rollNo: '101',
      status: 'inactive',
      leftOn: '2026-03-15T00:00:00.000Z',
    },
  });
  const col = db.collection('institutes').doc('inst_1').collection('students');

  await assertActiveStudentRollUnique(null, col, {
    rollNo: '101',
    batch: 'Batch Alpha',
    batchId: 'b_alpha',
    status: 'active',
  });

  // Updating the same student (excludeRecordId) does not conflict with self
  await assertActiveStudentRollUnique(
    null,
    col,
    { rollNo: '101', batch: 'Batch Alpha', status: 'active' },
    'stu_old'
  );
});
