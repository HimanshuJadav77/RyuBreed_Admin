const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})/;

export function normalizeCanonicalAttendanceDate(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return null;
    return dt.toISOString().slice(0, 10);
  }
  if (typeof raw === 'object') {
    if (typeof raw.toDate === 'function') {
      const dt = raw.toDate();
      return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
    }
    const sec = raw._seconds ?? raw.seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      return new Date(sec * 1000).toISOString().slice(0, 10);
    }
  }
  const str = String(raw).trim();
  const match = ISO_DAY_RE.exec(str);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
        return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
    return null;
  }
  if (/^\d+$/.test(str)) {
    const dt = new Date(Number(str));
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

export function normalizeAttendanceStatus(raw) {
  if (raw === undefined || raw === null) return null;
  switch (String(raw).trim().toLowerCase()) {
    case 'present':
      return 'Present';
    case 'absent':
      return 'Absent';
    case 'late':
      return 'Late';
    case 'excused':
      return 'Excused';
    default:
      return null;
  }
}

function parseMarkedAtMs(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw && typeof raw === 'object') {
    if (typeof raw.toMillis === 'function') return raw.toMillis();
    const sec = raw._seconds ?? raw.seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) return sec * 1000;
  }
  const parsed = Date.parse(String(raw ?? ''));
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function calculateStudentAttendanceSummary({
  student,
  records = [],
  recentLimit = 20,
}) {
  const docId = String(student?.id || '').trim();
  const altId = String(student?.studentId || '').trim();

  const deduped = new Map();
  for (const r of records) {
    const rSid = String(r?.studentId || '').trim();
    if (rSid !== docId && (!altId || rSid !== altId)) continue;

    const date = normalizeCanonicalAttendanceDate(r?.date);
    const status = normalizeAttendanceStatus(r?.status);
    if (!date || !status) continue;

    const batchNorm = String(r?.batch || r?.batchId || '').trim().toLowerCase();
    const sessionKey = `${date}|${batchNorm}`;
    const markedAtMs = parseMarkedAtMs(r?.markedAt ?? r?.lastModified ?? r?.updatedAt);

    const existing = deduped.get(sessionKey);
    if (!existing || markedAtMs >= existing.markedAtMs) {
      deduped.set(sessionKey, {
        id: String(r?.id || ''),
        date,
        status,
        batch: String(r?.batch || r?.batchId || '').trim(),
        markedBy: String(r?.markedBy || '').trim(),
        markedAtMs,
      });
    }
  }

  const sorted = Array.from(deduped.values()).sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return b.markedAtMs - a.markedAtMs;
  });

  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let excusedCount = 0;

  for (const item of sorted) {
    if (item.status === 'Present') presentCount += 1;
    else if (item.status === 'Absent') absentCount += 1;
    else if (item.status === 'Late') lateCount += 1;
    else if (item.status === 'Excused') excusedCount += 1;
  }

  const totalSessions = presentCount + lateCount + absentCount;
  const attendancePct =
    totalSessions > 0 ? Math.round(((presentCount + lateCount) * 1000) / totalSessions) / 10 : null;

  return {
    presentCount,
    absentCount,
    lateCount,
    excusedCount,
    totalSessions,
    attendancePct,
    hasData: totalSessions > 0 || excusedCount > 0,
    formattedPercentage:
      attendancePct === null ? 'No attendance recorded' : `${attendancePct.toFixed(1)}%`,
    latestStatus: sorted.length > 0 ? sorted[0].status : null,
    latestDate: sorted.length > 0 ? sorted[0].date : null,
    recentHistory: sorted.slice(0, recentLimit),
  };
}

