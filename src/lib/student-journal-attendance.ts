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
