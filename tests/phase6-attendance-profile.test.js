import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateStudentAttendanceSummary } from '../src/services/attendance-accounting.js';

const baseStudent = {
  id: 'stu_att_1',
  studentId: 'STD-ATT-1',
  name: 'Meera Krishnan',
};

test('Phase 6 Admin: empty attendance returns No attendance recorded (never 0%)', () => {
  const summary = calculateStudentAttendanceSummary({ student: baseStudent, records: [] });
  assert.equal(summary.hasData, false);
  assert.equal(summary.totalSessions, 0);
  assert.equal(summary.attendancePct, null);
  assert.equal(summary.formattedPercentage, 'No attendance recorded');
  assert.deepEqual(summary.recentHistory, []);
});

test('Phase 6 Admin: present, absent, late, excused parity with Flutter', () => {
  const summary = calculateStudentAttendanceSummary({
    student: baseStudent,
    records: [
      { id: 'a1', studentId: 'stu_att_1', batch: 'Batch A', date: '2026-05-01', status: 'Present', markedAt: 1000 },
      { id: 'a2', studentId: 'stu_att_1', batch: 'Batch A', date: '2026-05-02', status: 'Late', markedAt: 1000 },
      { id: 'a3', studentId: 'stu_att_1', batch: 'Batch A', date: '2026-05-03', status: 'Absent', markedAt: 1000 },
      { id: 'a4', studentId: 'stu_att_1', batch: 'Batch A', date: '2026-05-04', status: 'Excused', markedAt: 1000 },
    ],
  });

  assert.equal(summary.hasData, true);
  assert.equal(summary.presentCount, 1);
  assert.equal(summary.lateCount, 1);
  assert.equal(summary.absentCount, 1);
  assert.equal(summary.excusedCount, 1);
  assert.equal(summary.totalSessions, 3);
  assert.equal(summary.attendancePct, 66.7);
  assert.equal(summary.formattedPercentage, '66.7%');
});

test('Phase 6 Admin: deduplicates (date, batch) keeping latest, separates multi-batch, and ignores malformed rows', () => {
  const summary = calculateStudentAttendanceSummary({
    student: baseStudent,
    records: [
      { id: 'a_old', studentId: 'stu_att_1', batch: 'Batch A', date: '2026-05-10', status: 'Absent', markedAt: 1000 },
      { id: 'a_new', studentId: 'stu_att_1', batch: 'Batch A', date: '2026-05-10', status: 'Present', markedAt: 5000 },
      { id: 'a_b2', studentId: 'STD-ATT-1', batch: 'Batch B', date: '2026-05-10', status: 'Late', markedAt: 2000 },
      { id: 'a_bad_date', studentId: 'stu_att_1', batch: 'Batch A', date: 'not-a-date', status: 'Present', markedAt: 3000 },
      { id: 'a_bad_status', studentId: 'stu_att_1', batch: 'Batch A', date: '2026-05-11', status: 'Unknown', markedAt: 3000 },
      { id: 'a_other', studentId: 'other_stu', batch: 'Batch A', date: '2026-05-11', status: 'Absent', markedAt: 3000 },
    ],
  });

  assert.equal(summary.totalSessions, 2);
  assert.equal(summary.presentCount, 1);
  assert.equal(summary.lateCount, 1);
  assert.equal(summary.absentCount, 0);
  assert.equal(summary.attendancePct, 100);
});

