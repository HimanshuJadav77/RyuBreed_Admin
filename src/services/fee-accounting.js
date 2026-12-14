export function toPaise(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100 + 1e-9);
}

function parseDateUtc(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return new Date(raw);
  if (typeof raw === 'object') {
    if (typeof raw.toDate === 'function') return raw.toDate();
    const sec = raw._seconds ?? raw.seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) return new Date(sec * 1000);
  }
  const str = String(raw).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (dateOnly) {
    return new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])));
  }
  if (/^\d+$/.test(str)) return new Date(Number(str));
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function computePayableMonths(admissionDate, endDate) {
  const adm = parseDateUtc(admissionDate) || new Date();
  const end = parseDateUtc(endDate) || new Date();
  const admY = adm.getUTCFullYear();
  const admM = adm.getUTCMonth();
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth();
  const diff = (endY - admY) * 12 + (endM - admM) + 1;
  return diff < 1 ? 1 : diff;
}

export function resolveFeeStructure(student, structures = []) {
  const active = structures.filter((s) => s && (s.isActive === undefined || s.isActive === true || s.isActive === 1));
  const batchId = String(student?.batchId || '').trim();
  if (batchId) {
    const byId = active.find((s) => String(s.batchId || '').trim() === batchId);
    if (byId) return byId;
  }
  const batchName = String(student?.batch || '').trim().toLowerCase();
  if (batchName) {
    const byName = active.find((s) => String(s.batchName || '').trim().toLowerCase() === batchName);
    if (byName) return byName;
  }
  return null;
}

export function calculateStudentFeeAccount({
  student,
  feeStructure = null,
  payments = [],
  asOfDate = new Date(),
}) {
  const effectiveEnd = student?.leftOn || asOfDate;
  const studentDocId = String(student?.id || '');
  const studentAltId = String(student?.studentId || '');

  const seenIds = new Set();
  const seenReceipts = new Set();
  let itemizedPaidPaise = 0;

  for (const p of payments) {
    const pSid = String(p?.studentId || '');
    if (pSid !== studentDocId && (!studentAltId || pSid !== studentAltId)) continue;
    const status = String(p?.status || '').trim().toLowerCase();
    if (status !== 'completed' && status !== 'success') continue;

    if (p.id) {
      if (seenIds.has(p.id)) continue;
      seenIds.add(p.id);
    }
    const rec = String(p?.receiptNo ?? p?.receiptNumber ?? '').trim();
    if (rec) {
      if (seenReceipts.has(rec)) continue;
      seenReceipts.add(rec);
    }
    const pPaise = p?.amountPaise != null ? Math.round(Number(p.amountPaise)) : toPaise(p?.amount);
    if (pPaise > 0) itemizedPaidPaise += pPaise;
  }

  const studentPaidPaise =
    student?.feePaidPaise != null ? Math.round(Number(student.feePaidPaise)) : toPaise(student?.feePaid);
  const totalReceivedPaise = Math.max(itemizedPaidPaise, studentPaidPaise);

  let monthlyFeePaise = 0;
  let totalPayableMonths = 0;
  let totalPayablePaise = 0;

  const structAmountPaise =
    feeStructure?.amountPaise != null
      ? Math.round(Number(feeStructure.amountPaise))
      : toPaise(feeStructure?.amount);

  if (feeStructure && (feeStructure.isActive === undefined || feeStructure.isActive === true || feeStructure.isActive === 1) && structAmountPaise > 0) {
    const freq = String(feeStructure.frequency || 'monthly').trim().toLowerCase();
    if (freq === 'one-time') {
      totalPayableMonths = 1;
      monthlyFeePaise = structAmountPaise;
      totalPayablePaise = structAmountPaise;
    } else if (freq === 'quarterly') {
      monthlyFeePaise = Math.round(structAmountPaise / 3);
      totalPayableMonths = computePayableMonths(student?.admissionDate, effectiveEnd);
      totalPayablePaise = monthlyFeePaise * totalPayableMonths;
    } else if (freq === 'annually' || freq === 'yearly') {
      monthlyFeePaise = Math.round(structAmountPaise / 12);
      totalPayableMonths = computePayableMonths(student?.admissionDate, effectiveEnd);
      totalPayablePaise = monthlyFeePaise * totalPayableMonths;
    } else {
      monthlyFeePaise = structAmountPaise;
      totalPayableMonths = computePayableMonths(student?.admissionDate, effectiveEnd);
      totalPayablePaise = monthlyFeePaise * totalPayableMonths;
    }
  } else {
    const legacyDuePaise =
      student?.feeDuePaise != null ? Math.round(Number(student.feeDuePaise)) : toPaise(student?.feeDue);
    if (legacyDuePaise > 0 || totalReceivedPaise > 0) {
      totalPayableMonths = 1;
      totalPayablePaise = legacyDuePaise + totalReceivedPaise;
      monthlyFeePaise = totalPayablePaise;
    }
  }

  if (totalPayablePaise === 0) {
    const status = totalReceivedPaise > 0 ? 'advancePaid' : 'unconfigured';
    const statusLabel = totalReceivedPaise > 0 ? 'Advance Paid' : 'No Fee Set';
    return {
      totalPayableMonths: 0,
      monthlyFeePaise: 0,
      totalPayablePaise: 0,
      fullyPaidMonths: 0,
      partiallyPaidMonths: 0,
      unpaidMonths: 0,
      remainingPayableMonths: 0,
      partialMonthPaidPaise: 0,
      partialMonthRemainingPaise: 0,
      advancePaidMonths: 0,
      advancePartialPaise: totalReceivedPaise,
      advanceCreditPaise: totalReceivedPaise,
      totalReceivedPaise,
      outstandingPaise: 0,
      monthlyFee: 0,
      totalPayable: 0,
      totalReceived: totalReceivedPaise / 100,
      outstanding: 0,
      advanceCredit: totalReceivedPaise / 100,
      partialMonthRemaining: 0,
      status,
      statusLabel,
    };
  }

  let remaining = totalReceivedPaise;
  let fullyPaidMonths = 0;
  let partiallyPaidMonths = 0;
  let unpaidMonths = 0;
  let partialMonthPaidPaise = 0;
  let partialMonthRemainingPaise = 0;

  for (let m = 0; m < totalPayableMonths; m++) {
    const monthObligation =
      m === totalPayableMonths - 1
        ? totalPayablePaise - monthlyFeePaise * (totalPayableMonths - 1)
        : monthlyFeePaise;
    const alloc = Math.min(remaining, monthObligation);
    remaining -= alloc;
    if (alloc >= monthObligation) {
      fullyPaidMonths++;
    } else if (alloc > 0) {
      partiallyPaidMonths++;
      partialMonthPaidPaise = alloc;
      partialMonthRemainingPaise = monthObligation - alloc;
    } else {
      unpaidMonths++;
    }
  }

  const advanceCreditPaise = remaining;
  const advancePaidMonths = monthlyFeePaise > 0 ? Math.floor(advanceCreditPaise / monthlyFeePaise) : 0;
  const advancePartialPaise = monthlyFeePaise > 0 ? advanceCreditPaise % monthlyFeePaise : advanceCreditPaise;
  const outstandingPaise = totalPayablePaise > totalReceivedPaise ? totalPayablePaise - totalReceivedPaise : 0;

  let status;
  let statusLabel;
  if (totalReceivedPaise <= 0) {
    status = 'unpaid';
    statusLabel = 'Unpaid';
  } else if (outstandingPaise > 0) {
    status = 'partiallyPaid';
    statusLabel = 'Partially Paid';
  } else if (advanceCreditPaise > 0) {
    status = 'advancePaid';
    statusLabel = 'Advance Paid';
  } else {
    status = 'paidInFull';
    statusLabel = 'Paid in Full';
  }

  return {
    totalPayableMonths,
    monthlyFeePaise,
    totalPayablePaise,
    fullyPaidMonths,
    partiallyPaidMonths,
    unpaidMonths,
    remainingPayableMonths: unpaidMonths + partiallyPaidMonths,
    partialMonthPaidPaise,
    partialMonthRemainingPaise,
    advancePaidMonths,
    advancePartialPaise,
    advanceCreditPaise,
    totalReceivedPaise,
    outstandingPaise,
    monthlyFee: monthlyFeePaise / 100,
    totalPayable: totalPayablePaise / 100,
    totalReceived: totalReceivedPaise / 100,
    outstanding: outstandingPaise / 100,
    advanceCredit: advanceCreditPaise / 100,
    partialMonthRemaining: partialMonthRemainingPaise / 100,
    status,
    statusLabel,
  };
}

