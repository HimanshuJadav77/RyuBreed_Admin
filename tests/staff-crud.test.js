import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockFirestore } from './helpers/mock-firestore.js';
import { createStaffDirectoryRecord } from '../src/controllers/domain/institute-data-domain.js';

test('Staff CRUD: createStaffDirectoryRecord appends to settings/staff_directory and strips _csrf', async () => {
  const db = createMockFirestore({
    'institutes/inst_staff_1/settings/staff_directory': {
      value: [{ id: 'stf_existing', staffId: 'stf_existing', name: 'Existing Staff' }],
      lastModified: 1700000000000,
    },
  });

  const created = await createStaffDirectoryRecord(
    db,
    'inst_staff_1',
    {
      _csrf: 'secret_csrf_token',
      name: 'New Teacher',
      email: 'teacher@inst.local',
      role: 'Faculty',
    },
    1700000005000
  );

  assert.equal(created.name, 'New Teacher');
  assert.equal(created._csrf, undefined);
  assert.ok(created.id.startsWith('STF-1700000005000-'));
  assert.equal(created.staffId, created.id);

  const docSnap = await db
    .collection('institutes')
    .doc('inst_staff_1')
    .collection('settings')
    .doc('staff_directory')
    .get();
  const data = docSnap.data();
  assert.equal(Array.isArray(data.value), true);
  assert.equal(data.value.length, 2);
  assert.equal(data.value[1].name, 'New Teacher');
  assert.equal(data.value[1]._csrf, undefined);
  assert.equal(data.lastModified, 1700000005000);
});

test('Staff CRUD: createStaffDirectoryRecord parses legacy JSON string staff_directory value', async () => {
  const db = createMockFirestore({
    'institutes/inst_staff_2/settings/staff_directory': {
      value: JSON.stringify([{ id: 'stf_legacy', staffId: 'stf_legacy', name: 'Legacy Staff' }]),
    },
  });

  const created = await createStaffDirectoryRecord(
    db,
    'inst_staff_2',
    { name: 'Second Staff', role: 'Admin' },
    1700000006000
  );

  const docSnap = await db
    .collection('institutes')
    .doc('inst_staff_2')
    .collection('settings')
    .doc('staff_directory')
    .get();
  const data = docSnap.data();
  assert.equal(data.value.length, 2);
  assert.equal(data.value[0].id, 'stf_legacy');
  assert.equal(data.value[1].id, created.id);
});

