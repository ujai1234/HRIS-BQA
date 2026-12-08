export const STUDENT_ATTENDANCE_STATUSES = ['HADIR', 'SAKIT', 'IZIN', 'ALPA'] as const;
export type StudentAttendanceStatus = typeof STUDENT_ATTENDANCE_STATUSES[number];

export function isStudentAttendanceStatus(value: unknown): value is StudentAttendanceStatus {
  return typeof value === 'string' && (STUDENT_ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

const normalizeLabel = (str: string | null | undefined) => str?.trim().toUpperCase().replace(/\s+/g, ' ') ?? '';
const gradeValues: Record<string, number> = { VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };

function formalClassKey(value: string | null | undefined, unit: 'SMP' | 'MA') {
  let label = normalizeLabel(value);
  const suffix = label.match(/\s*(?:\((SMP|MA|SMK)\)|\b(SMP|MA|SMK))$/);
  if (suffix) {
    const suffixUnit = suffix[1] || suffix[2];
    if (suffixUnit !== unit && !(suffixUnit === 'SMK' && unit === 'MA')) return '';
    label = label.slice(0, suffix.index).trim();
  }
  label = label.replace(/^KELAS\s+/, '');
  const match = label.match(/^(VIII|VII|IX|XII|XI|X|[7-9]|1[0-2])(?:(?:\s*-\s*|\s+)(.+)|([A-Z]))?$/);
  if (!match) return label;
  const grade = gradeValues[match[1]] ?? Number(match[1]);
  if ((unit === 'SMP') !== (grade <= 9)) return '';
  const group = match[2] || match[3];
  return group ? `${grade}:${group}` : String(grade);
}

const pesantrenAliases: Record<string, string> = {
  AWWAL: 'AWWAL', AWAL: 'AWWAL', AWWALAH: 'AWWAL', ULA: 'AWWAL', ULAH: 'AWWAL',
  TSANI: 'TSANI', TSANIYAH: 'TSANI', SANIYAH: 'TSANI', TSANIAH: 'TSANI', SANIAH: 'TSANI',
  TSALITS: 'TSALITS', TSALITSAH: 'TSALITS', TSALISAH: 'TSALITS', SALISAH: 'TSALITS',
  ROBI: 'ROBI', RABI: 'ROBI', RABIAH: 'ROBI', ROBIAH: 'ROBI',
  KHOMIS: 'KHOMIS', KHAMIS: 'KHOMIS', KHAMISAH: 'KHOMIS', KHOMISAH: 'KHOMIS',
  SADIS: 'SADIS', SADISAH: 'SADIS',
};

function pesantrenClassKey(value: string | null | undefined) {
  const label = normalizeLabel(value).replace(/'/g, '').replace(/^(?:KELAS|SANAH)\s+/, '');
  return Object.prototype.hasOwnProperty.call(pesantrenAliases, label) ? pesantrenAliases[label] : label;
}

export function belongsToJournalClass(
  student: { status: string; className: string; classPesantren: string | null },
  schedule: { unit: string; className: string },
) {
  if (normalizeLabel(student.status) !== 'AKTIF') return false;
  const unit = normalizeLabel(schedule.unit);
  if (unit === 'PESANTREN') {
    const target = pesantrenClassKey(schedule.className);
    return Boolean(target) && pesantrenClassKey(student.classPesantren) === target;
  }
  if (unit !== 'SMP' && unit !== 'MA') return false;
  const target = formalClassKey(schedule.className, unit);
  return Boolean(target) && formalClassKey(student.className, unit) === target;
}

export function summarizeStudentAttendance(records: readonly { status: string }[], totalStudents = records.length) {
  return {
    totalStudents,
    presentCount: records.filter(row => row.status === 'HADIR').length,
    sickCount: records.filter(row => row.status === 'SAKIT').length,
    permittedCount: records.filter(row => row.status === 'IZIN').length,
    absentCount: records.filter(row => row.status === 'ALPA').length,
  };
}

export function validateJournalRoster(
  records: readonly { studentId: string; status: string }[],
  roster: readonly { id: string }[],
) {
  const ids = new Set(records.map(record => record.studentId));
  if (ids.size !== records.length || records.some(record => !isStudentAttendanceStatus(record.status))) {
    return 'Status kehadiran tidak valid atau santri tercatat lebih dari sekali.';
  }
  if (ids.size !== roster.length || roster.some(student => !ids.has(student.id))) {
    return 'Daftar atau status santri belum lengkap. Buka ulang jurnal dan periksa daftar kelas.';
  }
  return null;
}

export function journalAttendanceMonth(month: unknown) {
  if (typeof month !== 'string') return null;
  const match = month.match(/^(20\d{2})-(0[1-9]|1[0-2])$/);
  if (!match) return null;
  const year = Number(match[1]);
  const number = Number(match[2]);
  const next = number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
  return { start: `${month}-01`, end: `${next}-01` };
}

type PortalJournalRow = {
  id: string;
  status: string;
  journalId: string;
  journal: { date: string; scheduleId: string };
  individualReview: string | null;
  sourceDate: string | null;
  sourceScheduleId: string | null;
  subject: string | null;
  unit: string | null;
  startTime: string | null;
};

const journalUnits = new Set(['SMP', 'MA', 'PESANTREN']);
const sessionDatePattern = /^20\d{2}-\d{2}-\d{2}$/;
const sessionTimePattern = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

function isCalendarDate(date: string) {
  if (!sessionDatePattern.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

/**
 * Portal-only projection. A KBM occurrence is schedule + actual lesson date,
 * not a journal row or an attendance ID (multiple journals can refer to one occurrence).
 * A historical class transfer does not invalidate explicitly recorded per-student statuses.
 */
export function projectPortalAttendance(records: readonly PortalJournalRow[], today: string) {
  const occurrences = new Map<string, {
    id: string; status: StudentAttendanceStatus | 'PERLU_KONFIRMASI';
    journal: { date: string }; subject: string | null; unit: string | null; startTime: string | null;
  }>();
  for (const row of records) {
    const date = row.journal.date;
    if (!isCalendarDate(date) || date > today) continue;
    const key = JSON.stringify([date, row.journal.scheduleId || row.journalId]);
    const unit = normalizeLabel(row.unit);
    const validUnit = journalUnits.has(unit);
    const linked = Boolean(row.journal.scheduleId) && row.sourceDate === date && row.sourceScheduleId === row.journal.scheduleId;
    const status = linked && validUnit && row.individualReview && isStudentAttendanceStatus(row.status) ? row.status : 'PERLU_KONFIRMASI';
    const previous = occurrences.get(key);
    if (previous) {
      if (previous.status !== status) previous.status = 'PERLU_KONFIRMASI';
      continue;
    }
    occurrences.set(key, {
      id: row.id, status, journal: { date },
      subject: validUnit ? row.subject : null, unit: validUnit ? unit : null,
      startTime: row.startTime && sessionTimePattern.test(row.startTime) ? row.startTime.slice(0, 5) : null,
    });
  }

  // Distinct schedules at the exact same time may reflect historical timetable edits,
  // so preserve the reported entries but do not assume both can be certified.
  const timeSlots = new Map<string, (typeof occurrences extends Map<string, infer Row> ? Row : never)>();
  for (const row of occurrences.values()) {
    if (!row.startTime) continue;
    const slot = row.journal.date + 'T' + row.startTime;
    const previous = timeSlots.get(slot);
    if (previous) {
      previous.status = 'PERLU_KONFIRMASI';
      row.status = 'PERLU_KONFIRMASI';
    } else {
      timeSlots.set(slot, row);
    }
  }
  return [...occurrences.values()];
}
