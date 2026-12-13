/**
 * Shared test helper module for Firestore mocking and common test utilities.
 * Consolidates duplicated mock implementations across test files.
 */

import { createMockDb as createMockDbRbac } from './mock-firestore-rbac.js';
import { createMockDb as createMockDbOps } from './mock-firestore-ops.js';
import { createMockFirestore as createMockFirestoreExcel } from './mock-firestore-excel.js';

/**
 * Creates a comprehensive Firestore mock that supports all test scenarios:
 * - Basic document/collection operations (get, set, collection)
 * - Paginated queries with limit/startAfter
 * - Batch writes with configurable failure injection
 * - Subcollection navigation
 */
export function createMockFirestore(initial = {}) {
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

/**
 * Creates a Firestore mock for RBAC and operations tests with subcollection support.
 */
export function createMockDb(initial = {}) {
  const store = new Map(Object.entries(initial));
  const auditLogs = [];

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

    const buildQuery = (limitNum = null) => ({
      limit(n) {
        return buildQuery(n);
      },
      async get() {
        let docs = getDocsMatching();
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
    auditLogs,
    store,
    collection(colName) {
      if (colName === 'audit_logs') {
        return {
          add: async (entry) => {
            auditLogs.push(entry);
            return { id: `audit_${auditLogs.length}` };
          },
        };
      }
      return makeCollectionRef(colName);
    },
  };
}

/**
 * Builds an ExcelJS workbook buffer from sheet specifications for testing.
 */
export async function buildWorkbookBuffer(sheetsSpec, schemaVersion = '1.0') {
  const ExcelJS = (await import('exceljs')).default;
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

/**
 * Standard test admin users for consistent testing.
 */
export const testUsers = {
  superAdmin: { uid: 'super_1', role: 'super_admin', isSuperAdmin: true, email: 'super@test.com' },
  admin: { uid: 'admin_1', role: 'admin', isSuperAdmin: false, email: 'admin@test.com' },
  billingAdmin: { uid: 'billing_1', role: 'billing_admin', isSuperAdmin: false, email: 'billing@test.com' },
  support: { uid: 'support_1', role: 'support', isSuperAdmin: false, email: 'support@test.com' },
  readOnly: { uid: 'ro_1', role: 'read_only', isSuperAdmin: false, email: 'ro@test.com' },
};

/**
 * Creates a base institute data structure for testing.
 */
export function createTestInstitute(overrides = {}) {
  return {
    instituteId: 'inst_1',
    name: 'Test Institute',
    email: 'test@institute.com',
    status: 'active',
    planTier: 'core99',
    planSnapshot: { quotas: { maxStudents: 1000 } },
    ...overrides,
  };
}

/**
 * Creates test data for all 10 academic entities.
 */
export function createAcademicTestData(instituteId = 'inst_1') {
  return {
    batches: [
      { id: 'b_1', instituteId, name: 'Morning Math', subject: 'Mathematics', time: '09:00 AM', room: 'Room 1', capacity: 30, enrolled: 25, teacher: 'Dr. Smith' },
      { id: 'b_2', instituteId, name: 'Evening Science', subject: 'Science', time: '04:00 PM', room: 'Room 2', capacity: 25, enrolled: 20, teacher: 'Prof. Jones' },
    ],
    students: [
      { id: 's_1', instituteId, studentId: 'STU001', name: 'Aarav Sharma', batch: 'Morning Math', rollNo: '1', phone: '9876543210', parentName: 'Rajesh Sharma', parentPhone: '9876543211', attendancePct: 95, feeDue: 0, feePaid: 5000, status: 'active' },
      { id: 's_2', instituteId, studentId: 'STU002', name: 'Diya Patel', batch: 'Morning Math', rollNo: '2', phone: '9876543212', parentName: 'Amit Patel', parentPhone: '9876543213', attendancePct: 88, feeDue: 1000, feePaid: 4000, status: 'active' },
      { id: 's_3', instituteId, studentId: 'STU003', name: 'Rohan Kumar', batch: 'Evening Science', rollNo: '1', phone: '9876543214', parentName: 'Suresh Kumar', parentPhone: '9876543215', attendancePct: 92, feeDue: 500, feePaid: 4500, status: 'active' },
    ],
    staff: [
      { id: 'st_1', instituteId, name: 'Dr. Smith', role: 'Teacher', phone: '9876500001', email: 'smith@test.com', subjects: 'Mathematics', status: 'active' },
      { id: 'st_2', instituteId, name: 'Prof. Jones', role: 'Teacher', phone: '9876500002', email: 'jones@test.com', subjects: 'Science', status: 'active' },
      { id: 'st_3', instituteId, name: 'Ms. Wilson', role: 'Admin', phone: '9876500003', email: 'wilson@test.com', subjects: '', status: 'active' },
    ],
    attendance: [
      { id: 'a_1', instituteId, studentId: 's_1', studentName: 'Aarav Sharma', batch: 'Morning Math', date: '2026-11-01', status: 'Present', markedBy: 'Dr. Smith', markedAt: Date.now() },
      { id: 'a_2', instituteId, studentId: 's_2', studentName: 'Diya Patel', batch: 'Morning Math', date: '2026-11-01', status: 'Present', markedBy: 'Dr. Smith', markedAt: Date.now() },
      { id: 'a_3', instituteId, studentId: 's_3', studentName: 'Rohan Kumar', batch: 'Evening Science', date: '2026-11-01', status: 'Absent', markedBy: 'Prof. Jones', markedAt: Date.now() },
    ],
    feeStructures: [
      { id: 'fs_1', instituteId, batchId: 'b_1', batchName: 'Morning Math', amount: 5000, frequency: 'monthly', dueDay: 5, description: 'Monthly tuition', isActive: true },
      { id: 'fs_2', instituteId, batchId: 'b_2', batchName: 'Evening Science', amount: 4500, frequency: 'monthly', dueDay: 5, description: 'Monthly tuition', isActive: true },
    ],
    feePayments: [
      { id: 'fp_1', instituteId, studentId: 's_1', studentName: 'Aarav Sharma', batch: 'Morning Math', amount: 5000, paymentMethod: 'upi', receiptNo: 'RCP001', paymentDate: Date.now(), status: 'completed', gatewayTxnId: 'TXN001' },
      { id: 'fp_2', instituteId, studentId: 's_2', studentName: 'Diya Patel', batch: 'Morning Math', amount: 4000, paymentMethod: 'cash', receiptNo: 'RCP002', paymentDate: Date.now(), status: 'completed' },
    ],
    homework: [
      { id: 'hw_1', instituteId, title: 'Algebra Worksheet', batch: 'Morning Math', subject: 'Mathematics', deadline: '2026-11-10', submitted: 20, total: 25, isCompleted: false },
      { id: 'hw_2', instituteId, title: 'Lab Report', batch: 'Evening Science', subject: 'Science', deadline: '2026-11-12', submitted: 15, total: 20, isCompleted: false },
    ],
    tests: [
      { id: 't_1', instituteId, title: 'Midterm Math', subject: 'Mathematics', batch: 'Morning Math', date: '2026-11-15', totalMarks: 100, avgScore: 78, topPerformer: 'Aarav Sharma', status: 'scheduled' },
      { id: 't_2', instituteId, title: 'Science Quiz', subject: 'Science', batch: 'Evening Science', date: '2026-11-18', totalMarks: 50, avgScore: 42, topPerformer: 'Rohan Kumar', status: 'scheduled' },
    ],
    studyMaterials: [
      { id: 'sm_1', instituteId, title: 'Calculus Notes', batch: 'Morning Math', subject: 'Mathematics', chapter: 'Calculus', topic: 'Derivatives', description: 'Comprehensive derivatives guide', createdBy: 'Dr. Smith', isPublished: true },
      { id: 'sm_2', instituteId, title: 'Periodic Table', batch: 'Evening Science', subject: 'Science', chapter: 'Chemistry', topic: 'Elements', description: 'Interactive periodic table', createdBy: 'Prof. Jones', isPublished: true },
    ],
    lessonPlans: [
      { id: 'lp_1', instituteId, title: 'Introduction to Derivatives', batch: 'Morning Math', subject: 'Mathematics', chapter: 'Calculus', topic: 'Derivatives', objectives: 'Understand basic differentiation rules', plannedDate: Date.now(), durationMinutes: 60, status: 'planned', createdBy: 'Dr. Smith' },
      { id: 'lp_2', instituteId, title: 'Chemical Bonding', batch: 'Evening Science', subject: 'Science', chapter: 'Chemistry', topic: 'Bonding', objectives: 'Explain ionic and covalent bonds', plannedDate: Date.now(), durationMinutes: 45, status: 'planned', createdBy: 'Prof. Jones' },
    ],
  };
}

/**
 * Flattens academic test data into a Firestore-compatible initial store.
 */
export function flattenAcademicDataForFirestore(academicData, instituteId = 'inst_1') {
  const store = {
    [`institutes/${instituteId}`]: createTestInstitute({ instituteId }),
    [`institutes/${instituteId}/settings/staff_directory`]: { value: JSON.stringify(academicData.staff) },
  };

  for (const batch of academicData.batches) {
    store[`institutes/${instituteId}/batches/${batch.id}`] = batch;
  }
  for (const student of academicData.students) {
    store[`institutes/${instituteId}/students/${student.id}`] = student;
  }
  for (const attendance of academicData.attendance) {
    store[`institutes/${instituteId}/attendanceRecords/${attendance.id}`] = attendance;
  }
  for (const fs of academicData.feeStructures) {
    store[`institutes/${instituteId}/feeStructures/${fs.id}`] = fs;
  }
  for (const fp of academicData.feePayments) {
    store[`institutes/${instituteId}/feePayments/${fp.id}`] = fp;
  }
  for (const hw of academicData.homework) {
    store[`institutes/${instituteId}/homeworks/${hw.id}`] = hw;
  }
  for (const test of academicData.tests) {
    store[`institutes/${instituteId}/tests/${test.id}`] = test;
  }
  for (const sm of academicData.studyMaterials) {
    store[`institutes/${instituteId}/studyMaterials/${sm.id}`] = sm;
  }
  for (const lp of academicData.lessonPlans) {
    store[`institutes/${instituteId}/lessonPlans/${lp.id}`] = lp;
  }

  return store;
}