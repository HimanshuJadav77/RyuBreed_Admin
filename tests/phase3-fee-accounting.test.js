import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStudentFeeAccount,
  resolveFeeStructure,
} from '../src/services/fee-accounting.js';

const monthlyStructure = {
  id: 'fs_1',
  batchId: 'b_alpha',
  batchName: 'Batch Alpha',
  amount: 1000,
  frequency: 'monthly',
  isActive: true,
};

const baseStudent = {
  id: 'stu_1',
  studentId: 'STD-101',
  name: 'Rohan Sharma',
  batch: 'Batch Alpha',
  batchId: 'b_alpha',
  admissionDate: '2026-01-01',
  feePaid: 0,
  feeDue: 0,
};

test('Phase 3 Admin: no payments across 12 months is Unpaid (never Paid in Full)', () => {
  const summary = calculateStudentFeeAccount({
    student: baseStudent,
    feeStructure: monthlyStructure,
    payments: [],
    asOfDate: new Date(Date.UTC(2026, 11, 15)),
  });

  assert.equal(summary.totalPayableMonths, 12);
  assert.equal(summary.fullyPaidMonths, 0);
  assert.equal(summary.unpaidMonths, 12);
  assert.equal(summary.totalReceivedPaise, 0);
  assert.equal(summary.outstandingPaise, 1200000);
  assert.equal(summary.status, 'unpaid');
  assert.equal(summary.statusLabel, 'Unpaid');
});

test('Phase 3 Admin: 12 months @ 1000 with 5000 paid yields 5 paid, 7 unpaid, 7000 due', () => {
  const summary = calculateStudentFeeAccount({
    student: baseStudent,
    feeStructure: monthlyStructure,
    payments: [
      { id: 'p1', studentId: 'stu_1', amount: 2000, receiptNo: 'RCP-1', status: 'completed' },
      { id: 'p2', studentId: 'stu_1', amount: 3000, receiptNo: 'RCP-2', status: 'success' },
    ],
    asOfDate: new Date(Date.UTC(2026, 11, 1)),
  });

  assert.equal(summary.totalPayableMonths, 12);
  assert.equal(summary.fullyPaidMonths, 5);
  assert.equal(summary.partiallyPaidMonths, 0);
  assert.equal(summary.unpaidMonths, 7);
  assert.equal(summary.totalReceivedPaise, 500000);
  assert.equal(summary.outstandingPaise, 700000);
  assert.equal(summary.status, 'partiallyPaid');
});

test('Phase 3 Admin: partial 500 payment is partiallyPaid and NOT counted as fully paid', () => {
  const summary = calculateStudentFeeAccount({
    student: baseStudent,
    feeStructure: monthlyStructure,
    payments: [
      { id: 'p1', studentId: 'stu_1', amount: 500, receiptNo: 'RCP-1', status: 'completed' },
    ],
    asOfDate: new Date(Date.UTC(2026, 0, 20)),
  });

  assert.equal(summary.fullyPaidMonths, 0);
  assert.equal(summary.partiallyPaidMonths, 1);
  assert.equal(summary.partialMonthRemainingPaise, 50000);
  assert.equal(summary.outstandingPaise, 50000);
  assert.equal(summary.status, 'partiallyPaid');
});

test('Phase 3 Admin: advance +3000 beyond 12 months yields 3 advancePaidMonths', () => {
  const summary = calculateStudentFeeAccount({
    student: baseStudent,
    feeStructure: monthlyStructure,
    payments: [
      { id: 'p1', studentId: 'stu_1', amount: 15000, receiptNo: 'RCP-ADV', status: 'completed' },
    ],
    asOfDate: new Date(Date.UTC(2026, 11, 10)),
  });

  assert.equal(summary.fullyPaidMonths, 12);
  assert.equal(summary.unpaidMonths, 0);
  assert.equal(summary.advancePaidMonths, 3);
  assert.equal(summary.advanceCreditPaise, 300000);
  assert.equal(summary.outstandingPaise, 0);
  assert.equal(summary.status, 'advancePaid');
  assert.equal(summary.statusLabel, 'Advance Paid');
});

test('Phase 3 Admin: deduplicates repeated payment id / receiptNo and preserves historical feePaid', () => {
  const dedupSummary = calculateStudentFeeAccount({
    student: baseStudent,
    feeStructure: monthlyStructure,
    payments: [
      { id: 'p1', studentId: 'stu_1', amount: 1000, receiptNo: 'RCP-DUP', status: 'completed' },
      { id: 'p1', studentId: 'stu_1', amount: 1000, receiptNo: 'RCP-DUP-2', status: 'completed' },
      { id: 'p2', studentId: 'stu_1', amount: 1000, receiptNo: 'RCP-DUP', status: 'completed' },
    ],
    asOfDate: new Date(Date.UTC(2026, 2, 1)),
  });
  assert.equal(dedupSummary.totalReceivedPaise, 100000);
  assert.equal(dedupSummary.fullyPaidMonths, 1);

  const histSummary = calculateStudentFeeAccount({
    student: { ...baseStudent, feePaid: 4000 },
    feeStructure: monthlyStructure,
    payments: [],
    asOfDate: new Date(Date.UTC(2026, 5, 1)),
  });
  assert.equal(histSummary.totalReceivedPaise, 400000);
  assert.equal(histSummary.fullyPaidMonths, 4);
  assert.equal(histSummary.outstandingPaise, 200000);
});

test('Phase 3 Admin: unconfigured structure never reports Paid in Full and resolveFeeStructure matches batchId', () => {
  const unconfigured = calculateStudentFeeAccount({
    student: baseStudent,
    feeStructure: null,
    payments: [],
    asOfDate: new Date(Date.UTC(2026, 5, 1)),
  });
  assert.equal(unconfigured.status, 'unconfigured');
  assert.equal(unconfigured.statusLabel, 'No Fee Set');
  assert.notEqual(unconfigured.statusLabel, 'Paid in Full');

  const resolved = resolveFeeStructure(baseStudent, [monthlyStructure]);
  assert.equal(resolved?.id, 'fs_1');
});

