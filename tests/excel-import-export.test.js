import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import ExcelJS from 'exceljs';
import request from 'supertest';
import app from '../src/app.js';
import {
  EXCEL_SCHEMA_VERSION,
  generateImportTemplateBuffer,
  generateErrorReportBuffer,
  sanitizeExcelCell,
} from '../src/services/excel-schema.js';
import { previewExcelImport, confirmExcelImport } from '../src/services/excel-import.js';
import { runExportJobSync } from '../src/services/excel-export.js';

function createMockFirestore(initial = {}) {
  const store = new Map();
  for (const [k, v] of Object.entries(initial)) {
    store.set(k, { ...v });
  }

  let failNextBatchCommit = false;
  let failBatchOnCallIndex = -1;
  let batchCommitCount = 0;

  function makeCollectionRef(prefix) {
    const getDocsMatching = () => {
      const docs = [];
      for (const [path, data] of store.entries()) {
        if (!path.startsWith(`${prefix}/`)) continue;
        const rest = path.slice(prefix.length + 1);
        if (rest.includes('/')) continue; // direct children only
        docs.push({
          id: rest,
          exists: true,
          data: () => ({ ...data }),
        });
      }
      docs.sort((a, b) => a.id.localeCompare(b.id));
      return docs;
    };

    const buildQuery = (limitNum = null, afterDoc = null) => ({
      limit(n) {
        return buildQuery(n, afterDoc);
      },
      startAfter(doc) {
        return buildQuery(limitNum, doc);
      },
      async get() {
        let docs = getDocsMatching();
        if (afterDoc) {
          const idx = docs.findIndex((d) => d.id === afterDoc.id);
          docs = idx >= 0 ? docs.slice(idx + 1) : [];
        }
        if (limitNum !== null) {
          docs = docs.slice(0, limitNum);
        }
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
        const fullPath = `${prefix}/${id}`;
        return {
          _path: fullPath,
          id,
          async get() {
            const val = store.get(fullPath);
            return {
              id,
              exists: Boolean(val),
              data: () => (val ? { ...val } : undefined),
            };
          },
          async set(data, opts) {
            if (opts?.merge && store.has(fullPath)) {
              store.set(fullPath, { ...store.get(fullPath), ...data });
            } else {
              store.set(fullPath, { ...data });
            }
          },
          collection(sub) {
            return makeCollectionRef(`${fullPath}/${sub}`);
          },
        };
      },
      ...buildQuery(),
    };
  }

  return {
    store,
    setFailBatchCommit(val, onIndex = -1) {
      failNextBatchCommit = val;
      failBatchOnCallIndex = onIndex;
      batchCommitCount = 0;
    },
    collection(name) {
      return makeCollectionRef(name);
    },
    batch() {
      const ops = [];
      return {
        set(docRef, data, opts) {
          ops.push({ docRef, data, opts });
        },
        async commit() {
          const idx = batchCommitCount++;
          if (failNextBatchCommit && (failBatchOnCallIndex === -1 || failBatchOnCallIndex === idx)) {
            throw new Error('Simulated Firestore batch failure');
          }
          for (const op of ops) {
            await op.docRef.set(op.data, op.opts);
          }
        },
      };
    },
  };
}

async function buildWorkbookBuffer(sheetsSpec, schemaVersion = EXCEL_SCHEMA_VERSION) {
  const wb = new ExcelJS.Workbook();
  if (schemaVersion !== null) {
    const meta = wb.addWorksheet('Metadata');
    meta.addRow(['Key', 'Value']);
    meta.addRow(['schemaVersion', schemaVersion]);
  }
  for (const [name, rows] of Object.entries(sheetsSpec)) {
    const ws = wb.addWorksheet(name);
    for (const r of rows) ws.addRow(r);
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

const superAdmin = { uid: 'super_1', role: 'super_admin', isSuperAdmin: true };

test('Phase 8: template generation, valid import preview + confirmation, and quota enforcement', async () => {
  const tplBuf = await generateImportTemplateBuffer(['Batches', 'Students']);
  const tplWb = new ExcelJS.Workbook();
  await tplWb.xlsx.load(tplBuf);
  assert.ok(tplWb.getWorksheet('Metadata'));
  assert.ok(tplWb.getWorksheet('Batches'));
  assert.ok(tplWb.getWorksheet('Students'));

  const db = createMockFirestore({
    'institutes/inst_1': {
      instituteId: 'inst_1',
      name: 'Alpha Academy',
      email: 'alpha@test.com',
      status: 'active',
      planSnapshot: { quotas: { maxStudents: 2 } },
    },
  });

  const validBuf = await buildWorkbookBuffer({
    Batches: [
      ['id*', 'instituteId*', 'name*', 'subject*', 'time*'],
      ['b_1', 'inst_1', 'Morning Math', 'Mathematics', '09:00 AM'],
    ],
    Students: [
      ['id*', 'instituteId*', 'studentId*', 'name*', 'batch*', 'rollNo*'],
      ['s_1', 'inst_1', 'STU001', 'Aarav', 'Morning Math', '1'],
      ['s_2', 'inst_1', 'STU002', 'Diya', 'Morning Math', '2'],
    ],
  });

  const preview = await previewExcelImport({
    db,
    buffer: validBuf,
    fileName: 'valid.xlsx',
    adminUser: superAdmin,
    onConflict: 'reject',
  });
  assert.equal(preview.summary.valid, 3);
  assert.equal(preview.summary.invalid, 0);

  await assert.rejects(
    () => confirmExcelImport({ db, previewId: preview.previewId, adminUser: superAdmin, confirm: false }),
    /Explicit confirmation/
  );

  const outcome = await confirmExcelImport({
    db,
    previewId: preview.previewId,
    adminUser: superAdmin,
    confirm: true,
  });
  assert.equal(outcome.status, 'completed');
  assert.equal(outcome.importedCount, 3);
  assert.ok(db.store.has('institutes/inst_1/batches/b_1'));
  assert.ok(db.store.has('institutes/inst_1/students/s_2'));

  // Exceed maxStudents quota (2)
  const quotaBuf = await buildWorkbookBuffer({
    Students: [
      ['id*', 'instituteId*', 'studentId*', 'name*', 'batch*', 'rollNo*'],
      ['s_3', 'inst_1', 'STU003', 'Over Quota', 'Morning Math', '3'],
    ],
  });
  const quotaPreview = await previewExcelImport({
    db,
    buffer: quotaBuf,
    fileName: 'quota.xlsx',
    adminUser: superAdmin,
    onConflict: 'reject',
  });
  assert.equal(quotaPreview.summary.invalid, 1);
  assert.ok(quotaPreview.errors.some((e) => e.reason.includes('Student quota exceeded')));
});

test('Phase 8: rejects missing columns, invalid types, secret columns, unknown worksheets, and cross-institute relationships', async () => {
  const db = createMockFirestore({
    'institutes/inst_1': { instituteId: 'inst_1', name: 'Inst 1', email: 'i1@test.com' },
    'institutes/inst_2': { instituteId: 'inst_2', name: 'Inst 2', email: 'i2@test.com' },
    'institutes/inst_2/batches/b_2': { id: 'b_2', instituteId: 'inst_2', name: 'Inst2Batch', subject: 'Sci', time: '10:00' },
  });

  // Invalid schemaVersion
  const badMetaBuf = await buildWorkbookBuffer({ Batches: [['id']] }, '9.9');
  await assert.rejects(
    () => previewExcelImport({ db, buffer: badMetaBuf, fileName: 'bad.xlsx', adminUser: superAdmin }),
    /Unsupported or missing schemaVersion/
  );

  // Missing required columns, secret column, unknown worksheet, and cross-institute batch mismatch
  const badBuf = await buildWorkbookBuffer({
    UnknownSheet: [['a'], ['1']],
    Batches: [
      ['id*', 'instituteId*', 'name*', 'subject*', 'time*', 'password'],
      ['b_x', 'inst_1', 'Batch X', 'Physics', '11:00', 'secret123'],
    ],
    Students: [
      ['id*', 'instituteId*', 'studentId*', 'name*', 'batch*', 'rollNo*', 'attendancePct'],
      ['s_1', 'inst_1', 'S1', 'Bad Pct', 'Inst2Batch', '1', '150'],
      ['s_2', 'inst_1', 'S2', 'Cross Inst Batch', 'Inst2Batch', '2', '90'],
    ],
  });

  const preview = await previewExcelImport({
    db,
    buffer: badBuf,
    fileName: 'errors.xlsx',
    adminUser: superAdmin,
    targetInstituteId: 'inst_1',
  });
  assert.ok(preview.errors.some((e) => e.reason.includes('Unknown worksheet')));
  assert.ok(preview.errors.some((e) => e.reason.includes('Forbidden credential/secret column')));
  assert.ok(preview.errors.some((e) => e.reason.includes('percentage between 0 and 100')));
  assert.ok(preview.errors.some((e) => e.reason.includes('does not exist in institute "inst_1"')));

  const errBuf = await generateErrorReportBuffer(preview.errors);
  assert.ok(errBuf.length > 0);
});

test('Phase 8: duplicate detection (reject/skip/update) and partial batch failure reporting', async () => {
  const db = createMockFirestore({
    'institutes/inst_1': { instituteId: 'inst_1', name: 'Inst 1', email: 'i1@test.com', planSnapshot: { quotas: { maxStudents: 1000 } } },
    'institutes/inst_1/batches/b_1': { id: 'b_1', instituteId: 'inst_1', name: 'Batch A', subject: 'Math', time: '9AM' },
  });

  const dupBuf = await buildWorkbookBuffer({
    Batches: [
      ['id*', 'instituteId*', 'name*', 'subject*', 'time*'],
      ['b_1', 'inst_1', 'Batch A', 'Math', '10AM'],
      ['b_2', 'inst_1', 'Batch B', 'Chem', '11AM'],
    ],
  });

  const rejectPrev = await previewExcelImport({ db, buffer: dupBuf, fileName: 'dup.xlsx', adminUser: superAdmin, onConflict: 'reject' });
  assert.equal(rejectPrev.summary.duplicate, 1);
  assert.equal(rejectPrev.summary.valid, 1);

  const skipPrev = await previewExcelImport({ db, buffer: dupBuf, fileName: 'dup.xlsx', adminUser: superAdmin, onConflict: 'skip' });
  assert.equal(skipPrev.summary.skipped, 1);
  assert.equal(skipPrev.summary.valid, 1);

  const updatePrev = await previewExcelImport({ db, buffer: dupBuf, fileName: 'dup.xlsx', adminUser: superAdmin, onConflict: 'update' });
  assert.equal(updatePrev.summary.valid, 2);

  // Test partial batch failure (> 400 ops -> 2 batches, fail 2nd batch)
  const manyRows = [['id*', 'instituteId*', 'studentId*', 'name*', 'batch*', 'rollNo*']];
  for (let i = 1; i <= 405; i++) {
    manyRows.push([`s_${i}`, 'inst_1', `CODE_${i}`, `Student ${i}`, 'Batch A', String(i)]);
  }
  const bigBuf = await buildWorkbookBuffer({ Students: manyRows });
  const bigPrev = await previewExcelImport({ db, buffer: bigBuf, fileName: 'big.xlsx', adminUser: superAdmin });
  assert.equal(bigPrev.summary.valid, 405);

  db.setFailBatchCommit(true, 1);
  const partialRes = await confirmExcelImport({
    db,
    previewId: bigPrev.previewId,
    adminUser: superAdmin,
    confirm: true,
  });
  assert.equal(partialRes.status, 'partial_failure');
  assert.equal(partialRes.importedCount, 400);
  assert.equal(partialRes.failedBatches, 1);
});

test('Phase 8: complete institute export, all-institutes shared sheets, formula injection protection, and paginated streaming', async () => {
  assert.equal(sanitizeExcelCell('=CMD|calc'), "'=CMD|calc");
  assert.equal(sanitizeExcelCell('+1+1'), "'+1+1");
  assert.equal(sanitizeExcelCell('-2+3'), "'-2+3");
  assert.equal(sanitizeExcelCell('@SUM(A1)'), "'@SUM(A1)");

  const initial = {
    'institutes/inst_1': { instituteId: 'inst_1', name: '=EvilName', email: 'i1@test.com', privateKey: 'SHOULD_NOT_EXPORT' },
    'institutes/inst_2': { instituteId: 'inst_2', name: 'Inst 2', email: 'i2@test.com' },
    'institutes/inst_1/batches/b_1': { id: 'b_1', instituteId: 'inst_1', name: 'Batch 1', subject: 'Math', time: '9AM' },
    'institutes/inst_1/attendanceRecords/a_1': { id: 'a_1', instituteId: 'inst_1', studentId: 's_1', date: '2026-11-01', status: 'Present' },
    'institutes/inst_1/feePayments/fp_1': { id: 'fp_1', instituteId: 'inst_1', studentId: 's_1', amount: 500, paymentMethod: 'upi', receiptNo: 'R1', paymentDate: Date.now() },
    'institutes/inst_1/settings/staff_directory': { value: JSON.stringify([{ id: 'st_1', name: 'Teacher 1', role: 'Teacher', passwordHash: 'hidden' }]) },
  };
  // Seed 450 students to exercise multi-page paginated Firestore iteration (> 200 page size)
  for (let i = 1; i <= 450; i++) {
    initial[`institutes/inst_1/students/s_${String(i).padStart(3, '0')}`] = {
      id: `s_${String(i).padStart(3, '0')}`,
      instituteId: 'inst_1',
      studentId: `STU_${i}`,
      name: `Student ${i}`,
      batch: 'Batch 1',
      rollNo: String(i),
    };
  }
  const db = createMockFirestore(initial);

  const { filePath, rowCounts } = await runExportJobSync({
    db,
    adminUser: superAdmin,
    scope: 'all',
  });

  try {
    assert.equal(rowCounts.Institutes, 2);
    assert.equal(rowCounts.Students, 450);
    assert.equal(rowCounts.StudentBatches, 450);
    assert.equal(rowCounts.Staff, 1);
    assert.equal(rowCounts.FeePayments, 1);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);
    // Shared worksheets (no per-institute worksheet)
    assert.ok(wb.getWorksheet('Institutes'));
    assert.ok(wb.getWorksheet('Students'));
    assert.ok(wb.getWorksheet('StudentBatches'));
    assert.equal(wb.getWorksheet('inst_1'), undefined);

    // Formula injection neutralized & secret column absent
    const instSheet = wb.getWorksheet('Institutes');
    assert.equal(instSheet.getRow(2).getCell(2).value, "'=EvilName");
    const headers = instSheet.getRow(1).values;
    assert.equal(headers.includes('privateKey'), false);
  } finally {
    await fs.promises.unlink(filePath).catch(() => {});
  }
});

test('Phase 8: RBAC rejects unauthorized import/export and non-Super Admin all-institutes export', async () => {
  const agent = request.agent(app);

  // Unauthenticated GET rejected with 401; POST without CSRF rejected with 403
  const unauthGet = await agent.get('/api/data-transfer');
  assert.equal(unauthGet.status, 401);
  const noCsrfPost = await agent.post('/api/data-transfer/export').send({ scope: 'all' });
  assert.equal(noCsrfPost.status, 403);

  // Get CSRF token via /api/session, then POST without admin session -> 401
  const sessRes = await agent.get('/api/session');
  const csrfToken = sessRes.body.csrfToken;
  const unauthPost = await agent
    .post('/api/data-transfer/export')
    .set('X-CSRF-Token', csrfToken)
    .send({ scope: 'all' });
  assert.equal(unauthPost.status, 401);

  // Verify non-super-admin cannot run scope: 'all' via runExportJobSync
  const db = createMockFirestore();
  await assert.rejects(
    () =>
      runExportJobSync({
        db,
        adminUser: { uid: 'admin_1', role: 'admin', isSuperAdmin: false },
        scope: 'all',
      }),
    /Super Admin role is required/
  );
  assert.ok(csrfToken);
});
