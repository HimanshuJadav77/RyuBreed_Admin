import ExcelJS from 'exceljs';

export const EXCEL_SCHEMA_VERSION = '1.0';

export const DATA_TRANSFER_LIMITS = {
  MAX_IMPORT_FILE_BYTES: 5 * 1024 * 1024, // 5 MB
  MAX_IMPORT_ROWS_PER_SHEET: 2000,
  MAX_EXPORT_ROWS_PER_CATEGORY: 10000,
  EXPORT_PAGE_SIZE: 200,
  BATCH_WRITE_SIZE: 400,
  PREVIEW_TTL_MS: 15 * 60 * 1000,
  EXPORT_JOB_TTL_MS: 10 * 60 * 1000,
};

const SECRET_FIELD_PATTERNS = [
  'password',
  'passwordhash',
  'token',
  'idtoken',
  'refreshtoken',
  'privatekey',
  'signingkey',
  'webhooksecret',
  'apikey',
  'secret',
];

export function isSecretFieldName(name) {
  const normalized = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return SECRET_FIELD_PATTERNS.some((p) => normalized === p || normalized.endsWith(p));
}

export function sanitizeExcelCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    try {
      return value.toDate().toISOString();
    } catch {
      return '';
    }
  }
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function stripSecretFields(record) {
  if (!record || typeof record !== 'object') return {};
  const clean = {};
  for (const [k, v] of Object.entries(record)) {
    if (!isSecretFieldName(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

/**
 * Canonical worksheet definitions aligned with Firestore collections in RyuBreed Academia.
 */
export const WORKSHEET_DEFS = {
  Institutes: {
    key: 'Institutes',
    label: 'Institutes',
    collection: 'institutes',
    importable: true,
    superAdminOnlyImport: true,
    columns: [
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Unique institute identifier (alphanumeric, _ or -)' },
      { key: 'name', header: 'Name', required: true, type: 'string', description: 'Institute display name' },
      { key: 'email', header: 'Email', required: true, type: 'email', description: 'Primary contact email' },
      { key: 'phone', header: 'Phone', required: false, type: 'string', description: 'Contact phone number' },
      { key: 'address', header: 'Address', required: false, type: 'string', description: 'Institute address' },
      { key: 'ownerUid', header: 'Owner UID', required: false, type: 'string', description: 'Firebase owner user ID' },
      { key: 'planTier', header: 'Plan Tier', required: false, type: 'string', description: 'Plan ID (e.g. core99, smart199, free)' },
      { key: 'status', header: 'Status', required: false, type: 'enum', enumValues: ['active', 'suspended', 'archived'], description: 'active | suspended | archived' },
      { key: 'isActive', header: 'Is Active', required: false, type: 'boolean', description: 'true or false' },
      { key: 'archived', header: 'Archived', required: false, type: 'boolean', description: 'true or false' },
      { key: 'createdAt', header: 'Created At', required: false, type: 'string', description: 'ISO timestamp' },
    ],
  },
  Batches: {
    key: 'Batches',
    label: 'Batches',
    collection: 'batches',
    importable: true,
    columns: [
      { key: 'id', header: 'Batch ID', required: true, type: 'string', description: 'Unique batch record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Parent institute ID' },
      { key: 'name', header: 'Batch Name', required: true, type: 'string', description: 'Unique batch name within institute' },
      { key: 'subject', header: 'Subject', required: true, type: 'string', description: 'Subject taught' },
      { key: 'time', header: 'Schedule Time', required: true, type: 'string', description: 'Class timing (e.g. 09:00 AM - 10:30 AM)' },
      { key: 'room', header: 'Room', required: false, type: 'string', description: 'Classroom or hall' },
      { key: 'capacity', header: 'Capacity', required: false, type: 'integer_positive', description: 'Max student capacity (> 0)' },
      { key: 'enrolled', header: 'Enrolled', required: false, type: 'integer_nonneg', description: 'Current enrolled count (>= 0)' },
      { key: 'teacher', header: 'Teacher', required: false, type: 'string', description: 'Assigned teacher name' },
      { key: 'lastModified', header: 'Last Modified', required: false, type: 'integer_nonneg', description: 'Epoch milliseconds' },
    ],
  },
  Students: {
    key: 'Students',
    label: 'Students',
    collection: 'students',
    importable: true,
    columns: [
      { key: 'id', header: 'Record ID', required: true, type: 'string', description: 'Unique student document ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Parent institute ID' },
      { key: 'studentId', header: 'Student Code', required: true, type: 'string', description: 'Institute student code' },
      { key: 'name', header: 'Student Name', required: true, type: 'string', description: 'Full student name' },
      { key: 'batch', header: 'Batch Name', required: true, type: 'string', description: 'Must match an existing Batch Name in the same institute' },
      { key: 'rollNo', header: 'Roll No', required: true, type: 'string', description: 'Roll number' },
      { key: 'phone', header: 'Phone', required: false, type: 'string', description: 'Student phone' },
      { key: 'parentName', header: 'Parent Name', required: false, type: 'string', description: 'Guardian name' },
      { key: 'parentPhone', header: 'Parent Phone', required: false, type: 'string', description: 'Guardian phone' },
      { key: 'attendancePct', header: 'Attendance %', required: false, type: 'number_pct', description: '0 to 100' },
      { key: 'feeDue', header: 'Fee Due', required: false, type: 'number_nonneg', description: 'Amount due (>= 0)' },
      { key: 'feePaid', header: 'Fee Paid', required: false, type: 'number_nonneg', description: 'Amount paid (>= 0)' },
      { key: 'status', header: 'Status', required: false, type: 'enum', enumValues: ['active', 'inactive', 'graduated', 'transferred'], description: 'active | inactive | graduated | transferred' },
      { key: 'lastModified', header: 'Last Modified', required: false, type: 'integer_nonneg', description: 'Epoch milliseconds' },
    ],
  },
  Staff: {
    key: 'Staff',
    label: 'Staff Directory',
    collection: 'settings/staff_directory',
    importable: false,
    columns: [
      { key: 'id', header: 'Staff ID', required: true, type: 'string', description: 'Staff identifier' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Parent institute ID' },
      { key: 'name', header: 'Name', required: true, type: 'string', description: 'Staff full name' },
      { key: 'role', header: 'Role', required: false, type: 'string', description: 'Teacher / Admin / Staff' },
      { key: 'phone', header: 'Phone', required: false, type: 'string', description: 'Contact phone' },
      { key: 'email', header: 'Email', required: false, type: 'string', description: 'Contact email' },
      { key: 'subjects', header: 'Subjects', required: false, type: 'string', description: 'Assigned subjects' },
      { key: 'status', header: 'Status', required: false, type: 'string', description: 'Active status' },
    ],
  },
  StudentBatches: {
    key: 'StudentBatches',
    label: 'Student-Batch Relationships',
    collection: 'derived:studentBatches',
    importable: false,
    columns: [
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Institute ID' },
      { key: 'studentRecordId', header: 'Student Record ID', required: true, type: 'string', description: 'Student document ID' },
      { key: 'studentCode', header: 'Student Code', required: false, type: 'string', description: 'Student code' },
      { key: 'studentName', header: 'Student Name', required: false, type: 'string', description: 'Student name' },
      { key: 'batchName', header: 'Batch Name', required: true, type: 'string', description: 'Assigned batch name' },
      { key: 'batchId', header: 'Batch ID', required: false, type: 'string', description: 'Matched batch document ID' },
    ],
  },
  Attendance: {
    key: 'Attendance',
    label: 'Attendance Records',
    collection: 'attendanceRecords',
    importable: true,
    dateField: 'date',
    columns: [
      { key: 'id', header: 'Record ID', required: true, type: 'string', description: 'Unique attendance record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Parent institute ID' },
      { key: 'studentId', header: 'Student Record ID', required: true, type: 'string', description: 'Must reference an existing Student ID in same institute' },
      { key: 'studentName', header: 'Student Name', required: false, type: 'string', description: 'Student name' },
      { key: 'batch', header: 'Batch Name', required: false, type: 'string', description: 'Batch name' },
      { key: 'date', header: 'Date', required: true, type: 'string', description: 'YYYY-MM-DD' },
      { key: 'status', header: 'Status', required: true, type: 'enum', enumValues: ['Present', 'Absent', 'Late', 'Excused'], description: 'Present | Absent | Late | Excused' },
      { key: 'markedBy', header: 'Marked By', required: false, type: 'string', description: 'Marker name or UID' },
      { key: 'markedAt', header: 'Marked At', required: false, type: 'integer_nonneg', description: 'Epoch milliseconds' },
    ],
  },
  FeeStructures: {
    key: 'FeeStructures',
    label: 'Fee Structures',
    collection: 'feeStructures',
    importable: false,
    columns: [
      { key: 'id', header: 'Fee Structure ID', required: true, type: 'string', description: 'Record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Institute ID' },
      { key: 'batchId', header: 'Batch ID', required: true, type: 'string', description: 'Batch ID' },
      { key: 'batchName', header: 'Batch Name', required: true, type: 'string', description: 'Batch name' },
      { key: 'amount', header: 'Amount', required: true, type: 'number_nonneg', description: 'Fee amount' },
      { key: 'frequency', header: 'Frequency', required: true, type: 'string', description: 'monthly | quarterly | annually | one-time' },
      { key: 'dueDay', header: 'Due Day', required: true, type: 'integer_positive', description: 'Day of month (1-31)' },
      { key: 'description', header: 'Description', required: false, type: 'string', description: 'Fee description' },
      { key: 'isActive', header: 'Is Active', required: false, type: 'boolean', description: 'true | false' },
    ],
  },
  FeePayments: {
    key: 'FeePayments',
    label: 'Fee Payments',
    collection: 'feePayments',
    importable: false,
    dateField: 'paymentDate',
    columns: [
      { key: 'id', header: 'Payment Record ID', required: true, type: 'string', description: 'Record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Institute ID' },
      { key: 'studentId', header: 'Student Record ID', required: true, type: 'string', description: 'Student ID' },
      { key: 'studentName', header: 'Student Name', required: false, type: 'string', description: 'Student name' },
      { key: 'batch', header: 'Batch Name', required: false, type: 'string', description: 'Batch name' },
      { key: 'amount', header: 'Amount', required: true, type: 'number_nonneg', description: 'Paid amount' },
      { key: 'paymentMethod', header: 'Payment Method', required: true, type: 'string', description: 'cash | upi | card | bank_transfer | razorpay | other' },
      { key: 'receiptNo', header: 'Receipt No', required: true, type: 'string', description: 'Unique receipt number' },
      { key: 'paymentDate', header: 'Payment Date', required: true, type: 'integer_nonneg', description: 'Epoch milliseconds' },
      { key: 'status', header: 'Status', required: false, type: 'string', description: 'Payment status' },
      { key: 'gatewayTxnId', header: 'Gateway Txn ID', required: false, type: 'string', description: 'Gateway transaction reference' },
      { key: 'razorpayOrderId', header: 'Razorpay Order ID', required: false, type: 'string', description: 'Razorpay order reference' },
      { key: 'razorpayPaymentId', header: 'Razorpay Payment ID', required: false, type: 'string', description: 'Razorpay payment reference' },
      { key: 'notes', header: 'Notes', required: false, type: 'string', description: 'Payment notes' },
    ],
  },
  Homework: {
    key: 'Homework',
    label: 'Homework',
    collection: 'homeworks',
    importable: false,
    columns: [
      { key: 'id', header: 'Homework ID', required: true, type: 'string', description: 'Record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Institute ID' },
      { key: 'title', header: 'Title', required: true, type: 'string', description: 'Assignment title' },
      { key: 'batch', header: 'Batch Name', required: true, type: 'string', description: 'Batch name' },
      { key: 'subject', header: 'Subject', required: true, type: 'string', description: 'Subject' },
      { key: 'deadline', header: 'Deadline', required: true, type: 'string', description: 'Due date' },
      { key: 'submitted', header: 'Submitted Count', required: false, type: 'integer_nonneg', description: 'Submitted count' },
      { key: 'total', header: 'Total Count', required: false, type: 'integer_nonneg', description: 'Total students' },
      { key: 'isCompleted', header: 'Is Completed', required: false, type: 'boolean', description: '0 or 1 / true or false' },
    ],
  },
  Tests: {
    key: 'Tests',
    label: 'Tests',
    collection: 'tests',
    importable: false,
    dateField: 'date',
    columns: [
      { key: 'id', header: 'Test ID', required: true, type: 'string', description: 'Record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Institute ID' },
      { key: 'title', header: 'Title', required: true, type: 'string', description: 'Test title' },
      { key: 'subject', header: 'Subject', required: true, type: 'string', description: 'Subject' },
      { key: 'batch', header: 'Batch Name', required: true, type: 'string', description: 'Batch name' },
      { key: 'date', header: 'Date', required: true, type: 'string', description: 'Test date' },
      { key: 'totalMarks', header: 'Total Marks', required: false, type: 'integer_positive', description: 'Max marks' },
      { key: 'avgScore', header: 'Average Score', required: false, type: 'number_nonneg', description: 'Average score' },
      { key: 'topPerformer', header: 'Top Performer', required: false, type: 'string', description: 'Top student' },
      { key: 'status', header: 'Status', required: false, type: 'string', description: 'scheduled | completed | cancelled' },
    ],
  },
  StudyMaterials: {
    key: 'StudyMaterials',
    label: 'Study Materials',
    collection: 'studyMaterials',
    importable: false,
    columns: [
      { key: 'id', header: 'Material ID', required: true, type: 'string', description: 'Record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Institute ID' },
      { key: 'title', header: 'Title', required: true, type: 'string', description: 'Material title' },
      { key: 'batch', header: 'Batch Name', required: false, type: 'string', description: 'Batch name' },
      { key: 'subject', header: 'Subject', required: false, type: 'string', description: 'Subject' },
      { key: 'chapter', header: 'Chapter', required: false, type: 'string', description: 'Chapter' },
      { key: 'topic', header: 'Topic', required: false, type: 'string', description: 'Topic' },
      { key: 'description', header: 'Description', required: false, type: 'string', description: 'Description' },
      { key: 'createdBy', header: 'Created By', required: false, type: 'string', description: 'Author' },
      { key: 'isPublished', header: 'Is Published', required: false, type: 'boolean', description: '0 or 1 / true or false' },
    ],
  },
  LessonPlans: {
    key: 'LessonPlans',
    label: 'Lesson Plans',
    collection: 'lessonPlans',
    importable: false,
    columns: [
      { key: 'id', header: 'Lesson Plan ID', required: true, type: 'string', description: 'Record ID' },
      { key: 'instituteId', header: 'Institute ID', required: true, type: 'string', description: 'Institute ID' },
      { key: 'title', header: 'Title', required: false, type: 'string', description: 'Lesson title' },
      { key: 'batch', header: 'Batch Name', required: false, type: 'string', description: 'Batch name' },
      { key: 'subject', header: 'Subject', required: false, type: 'string', description: 'Subject' },
      { key: 'chapter', header: 'Chapter', required: false, type: 'string', description: 'Chapter' },
      { key: 'topic', header: 'Topic', required: false, type: 'string', description: 'Topic' },
      { key: 'objectives', header: 'Objectives', required: false, type: 'string', description: 'Learning objectives' },
      { key: 'plannedDate', header: 'Planned Date', required: false, type: 'integer_nonneg', description: 'Epoch milliseconds' },
      { key: 'durationMinutes', header: 'Duration (min)', required: false, type: 'integer_nonneg', description: 'Duration in minutes' },
      { key: 'status', header: 'Status', required: false, type: 'string', description: 'Status' },
      { key: 'createdBy', header: 'Created By', required: false, type: 'string', description: 'Author' },
    ],
  },
};

export const IMPORTABLE_WORKSHEETS = Object.values(WORKSHEET_DEFS)
  .filter((w) => w.importable)
  .map((w) => w.key);

export const EXPORTABLE_WORKSHEETS = Object.values(WORKSHEET_DEFS).map((w) => w.key);

export async function generateImportTemplateBuffer(requestedCategories = IMPORTABLE_WORKSHEETS) {
  const categories = requestedCategories.filter((c) => WORKSHEET_DEFS[c]?.importable);
  const selected = categories.length > 0 ? categories : ['Batches', 'Students'];

  const wb = new ExcelJS.Workbook();
  wb.creator = 'RyuBreed Academia Admin';
  wb.created = new Date();

  const meta = wb.addWorksheet('Metadata');
  meta.addRow(['Key', 'Value']);
  meta.addRow(['schemaVersion', EXCEL_SCHEMA_VERSION]);
  meta.addRow(['generatedAt', new Date().toISOString()]);
  meta.addRow(['instructions', 'Row 1 is machine-readable column key, Row 2 is description (* = required). Keep Row 1 intact. Do not include password/token/secret columns.']);
  meta.addRow(['includedWorksheets', selected.join(', ')]);

  for (const sheetName of selected) {
    const def = WORKSHEET_DEFS[sheetName];
    const ws = wb.addWorksheet(sheetName);
    ws.addRow(def.columns.map((c) => (c.required ? `${c.key}*` : c.key)));
    ws.addRow(def.columns.map((c) => `${c.header}${c.required ? ' (Required)' : ' (Optional)'}: ${c.description}`));
    ws.getRow(1).font = { bold: true };
    ws.getRow(2).font = { italic: true, color: { argb: 'FF666666' } };
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function generateErrorReportBuffer(errors = []) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('ImportErrors');
  ws.addRow(['Worksheet', 'Row', 'Field', 'Reason']);
  ws.getRow(1).font = { bold: true };
  for (const err of errors) {
    ws.addRow([
      sanitizeExcelCell(err.worksheet || ''),
      Number(err.row || 0),
      sanitizeExcelCell(err.field || ''),
      sanitizeExcelCell(err.reason || ''),
    ]);
  }
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

