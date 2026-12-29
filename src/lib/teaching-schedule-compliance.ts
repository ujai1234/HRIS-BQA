import { HRIS_FIRST_MONTH, isAcademicSchedule } from '../utils/teachingActivity';

type Schedule = {
  effectiveFrom?: string | null;
  id: string; day: string; start: string; end: string; teacherId: string; teacherName: string | null;
  unit: string; subject: string; className: string;
};
type RecordedSession = {
  scheduleId: string; date: string; teacherId: string; assignedTeacherId: string;
  attendanceCounted: boolean; journalCounted: boolean; status: string; hasPresence: boolean; hasJournal: boolean; isBadal: number;
};
type Substitute = { scheduleId: string; date: string; teacherId: string };
type Outcome = 'recorded' | 'missing' | 'unverified';
export type ComplianceSlot = {
  date: string; scheduleId: string; unit: string; subject: string; className: string; start: string; end: string;
  teacherId: string; teacherName: string; badal: boolean; historicalOnly?: boolean; attendance: Outcome; journal: Outcome; leave: string | null;
};
export type ComplianceTotals = {
  expected: number; attendance: number; missingAttendance: number; excused: number; uncertainAttendance: number;
  journals: number; missingJournals: number; uncertainJournals: number; substitutes: number; partialSchedule?: boolean;
};
export type ComplianceRow = ComplianceTotals & { teacherId: string; teacher: string; units: string[] };
export type ScheduleCompliance = {
  asOfDate: string; asOfTime: string; beforeReportingStart: boolean;
  rows: ComplianceRow[]; totals: ComplianceTotals; slots: ComplianceSlot[];
};
export const complianceNotes = [
  'Persentase = jumlah sesi pada kolom tersebut ÷ sesi terjadwal yang sudah selesai. Angka kosong berarti jumlah sesi belum bisa ditentukan atau belum ada sesi.',
  'Jadwal baru dihitung mulai tanggal pembuatan (WIB). Jadwal lama tanpa tanggal mulai memakai seluruh periode.',
  'Sesi badal yang sah dihitung pada pengganti, bukan dobel. Satu sesi = satu slot jadwal, bukan jumlah JP.',
  'Tidak presensi berarti presensi hadir tidak tercatat; izin/sakit ditampilkan sebagai bagian terpisah dari angka tersebut, bukan alpa. Jurnal diukur terhadap seluruh sesi terjadwal, termasuk sesi tanpa presensi.',
  'Ringkasan memakai jadwal reguler yang tersimpan. Jika KBM diganti ujian atau libur tanpa catatan pembatalan, angka perlu diperiksa sebelum dipakai untuk menilai kehadiran.',
  'Jika bukti bertanggal tidak cocok dengan hari jadwal saat ini, sesi tersebut tetap ditampilkan. Untuk jadwal terdampak hanya sesi dengan bukti atau penugasan Badal yang dihitung; persentase guru terdampak dan total tidak ditampilkan karena jadwal historis tidak lengkap.',
  'Dalam mode terverifikasi, catatan yang sudah ada namun belum terverifikasi dipisahkan dari catatan yang memang tidak ada.',
];
const weekdays: Record<string, number> = { ahad: 0, minggu: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, sabtu: 6 };
const empty = (): ComplianceTotals => ({
  expected: 0, attendance: 0, missingAttendance: 0, excused: 0, uncertainAttendance: 0,
  journals: 0, missingJournals: 0, uncertainJournals: 0, substitutes: 0,
});
const key = (scheduleId: string, date: string) => JSON.stringify([scheduleId, date]);

export function teachingReportClock(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const at = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? '';
  return { date: at('year') + '-' + at('month') + '-' + at('day'), time: at('hour') + ':' + at('minute') };
}
export function complianceRatio(value: number, expected: number) {
  return expected > 0 ? value / expected : null;
}
export function complianceOutcome(outcome: Outcome) {
  return ({ recorded: 'Tercatat', missing: 'Tidak tercatat', unverified: 'Belum terverifikasi' })[outcome];
}

export const complianceColumns = [
  { label: 'Sesi dari jadwal', field: 'expected' },
  { label: 'Presensi tercatat', field: 'attendance' },
  { label: '% Presensi', field: 'attendance', percent: true },
  { label: 'Tidak presensi', field: 'missingAttendance' },
  { label: '% Tidak presensi', field: 'missingAttendance', percent: true },
  { label: 'Izin/sakit¹', field: 'excused' },
  { label: 'Presensi belum terverifikasi', field: 'uncertainAttendance' },
  { label: 'Jurnal tercatat', field: 'journals' },
  { label: '% Isi jurnal', field: 'journals', percent: true },
  { label: 'Tidak isi jurnal', field: 'missingJournals' },
  { label: '% Tidak isi jurnal', field: 'missingJournals', percent: true },
  { label: 'Jurnal belum terverifikasi', field: 'uncertainJournals' },
  { label: 'Presensi badal²', field: 'substitutes' },
] as const satisfies readonly { label: string; field: keyof ComplianceTotals; percent?: boolean }[];

export function complianceValues(row: ComplianceTotals) {
  return complianceColumns.map(col => 'percent' in col ? (row.partialSchedule ? null : complianceRatio(row[col.field], row.expected)) : row[col.field]);
}

export function calculateScheduleCompliance(input: {
  month: string; now: Date; schedules: Schedule[]; records: RecordedSession[];
  badal: Substitute[]; teacherNames: ReadonlyMap<string, string>;
}): ScheduleCompliance {
  const clock = teachingReportClock(input.now);
  const beforeReportingStart = input.month < HRIS_FIRST_MONTH;
  const result: ScheduleCompliance = { asOfDate: clock.date, asOfTime: clock.time, beforeReportingStart, rows: [], totals: empty(), slots: [] };
  if (beforeReportingStart || input.month > clock.date.slice(0, 7)) return result;
  const monthStart = input.month + '-01';
  const [year, month] = input.month.split('-').map(Number);
  const lastDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const maxDate = lastDate < clock.date ? lastDate : clock.date;

  const substituteBySlot = new Map<string, string>();
  for (const b of input.badal) {
    const id = key(b.scheduleId, b.date);
    if (!substituteBySlot.has(id)) substituteBySlot.set(id, b.teacherId);
  }
  const recordsBySlot = new Map<string, RecordedSession[]>();
  const recordedDatesBySchedule = new Map<string, Set<string>>();
  for (const row of input.records) {
    const id = key(row.scheduleId, row.date);
    const existing = recordsBySlot.get(id);
    if (existing) existing.push(row);
    else recordsBySlot.set(id, [row]);
    if (row.date >= monthStart && row.date <= maxDate && (row.hasPresence || row.hasJournal || ['IZIN', 'SAKIT', 'ALPA', 'ALFA'].includes(row.status))) {
      const dates = recordedDatesBySchedule.get(row.scheduleId) ?? new Set<string>();
      dates.add(row.date);
      recordedDatesBySchedule.set(row.scheduleId, dates);
    }
  }
  const teachers = new Map<string, ComplianceRow>();
  const partialTeachers = new Set<string>();
  const countSlot = (totals: ComplianceTotals, slot: ComplianceSlot) => {
    totals.expected++;
    totals[slot.attendance === 'recorded' ? 'attendance' : slot.attendance === 'unverified' ? 'uncertainAttendance' : 'missingAttendance']++;
    totals[slot.journal === 'recorded' ? 'journals' : slot.journal === 'unverified' ? 'uncertainJournals' : 'missingJournals']++;
    if (slot.attendance === 'missing' && slot.leave) totals.excused++;
    if (slot.badal && slot.attendance === 'recorded') totals.substitutes++;
  };
  for (const schedule of input.schedules) {
    if (!isAcademicSchedule(schedule)) continue;
    const weekday = weekdays[schedule.day.trim().toLowerCase().replace(/[’']/g, '')];
    const datedEvidence = recordedDatesBySchedule.get(schedule.id) ?? new Set<string>();
    const historicalOnly = [...datedEvidence].some(iso =>
      new Date(iso + 'T00:00:00Z').getUTCDay() !== weekday && !substituteBySlot.has(key(schedule.id, iso))
    );
    if (historicalOnly) partialTeachers.add(schedule.teacherId);
    for (const date = new Date(monthStart + 'T00:00:00Z'); date.toISOString().slice(0, 10) <= maxDate; date.setUTCDate(date.getUTCDate() + 1)) {
      const iso = date.toISOString().slice(0, 10);
      const id = key(schedule.id, iso);
      const sub = substituteBySlot.get(id);
      const evidenced = datedEvidence.has(iso);
      if (schedule.effectiveFrom && iso < schedule.effectiveFrom && !sub && !evidenced) continue;
      if (!sub && (historicalOnly ? !evidenced : date.getUTCDay() !== weekday)) continue;
      if (iso === clock.date && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.end) || schedule.end > clock.time)) continue;
      const records = recordsBySlot.get(id) ?? [];
      // Prefer a dated assignment, then recorded historical responsibility, before today's roster.
      const actualBadal = records.find(r => r.isBadal && (r.hasPresence || r.hasJournal));
      const assigned = records.find(r => r.hasPresence || r.hasJournal)?.assignedTeacherId || records[0]?.assignedTeacherId || schedule.teacherId;
      const teacherId = sub || actualBadal?.teacherId || assigned;
      if (!teacherId) continue;
      const teacherName = input.teacherNames.get(teacherId) ?? (teacherId === schedule.teacherId ? schedule.teacherName : null) ?? teacherId;
      const owned = records.filter(r => r.teacherId === teacherId);
      const slot: ComplianceSlot = {
        date: iso, scheduleId: schedule.id, unit: schedule.unit, subject: schedule.subject, className: schedule.className,
        start: schedule.start, end: schedule.end, teacherId, teacherName, badal: Boolean(sub || actualBadal), historicalOnly: historicalOnly || undefined,
        attendance: owned.some(r => r.attendanceCounted) ? 'recorded' : owned.some(r => r.hasPresence) ? 'unverified' : 'missing',
        leave: owned.find(r => r.status === 'IZIN' || r.status === 'SAKIT')?.status ?? null,
        journal: owned.some(r => r.journalCounted) ? 'recorded' : owned.some(r => r.hasJournal) ? 'unverified' : 'missing',
      };
      result.slots.push(slot);
      const teacher = teachers.get(teacherId) ?? { ...empty(), teacherId, teacher: teacherName, units: [] };
      if (!teacher.units.includes(schedule.unit)) teacher.units.push(schedule.unit);
      if (historicalOnly) partialTeachers.add(teacherId);
      countSlot(teacher, slot);
      countSlot(result.totals, slot);
      teachers.set(teacherId, teacher);
    }
  }
  if (partialTeachers.size) result.totals.partialSchedule = true;
  for (const id of partialTeachers) {
    const teacher = teachers.get(id);
    if (teacher) teacher.partialSchedule = true;
  }
  result.rows = [...teachers.values()].sort((a, b) => a.teacher.localeCompare(b.teacher, 'id-ID') || a.teacherId.localeCompare(b.teacherId));
  result.rows.forEach(row => row.units.sort());
  result.slots.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.scheduleId.localeCompare(b.scheduleId));
  return result;
}
