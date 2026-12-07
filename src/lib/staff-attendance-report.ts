import type { AttendanceRecord, Teacher } from '../types';
import { HRIS_FIRST_MONTH, isStaffAttendanceSchedule } from '../utils/teachingActivity';

export type StaffDayStatus = 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPA' | 'BELUM_TERCATAT';
export type StaffReportRow = {
  id: string; name: string; position: string; present: number; leave: number; absent: number; missing: number;
  days: { date: string; status: StaffDayStatus; time?: string }[];
};

const dayStatus = (record: AttendanceRecord): StaffDayStatus => {
  if (record.status === 'IZIN' || record.status === 'SAKIT' || record.status === 'ALPA') return record.status;
  return record.clockInTime && ['SELESAI', 'HADIR_JURNAL_KOSONG', 'HADIR'].includes(record.status)
    ? 'HADIR' : 'BELUM_TERCATAT';
};

export function staffAttendanceReport(teachers: Teacher[], records: AttendanceRecord[], month: string, todayWib: string, onlyDate = '') {
  const days: string[] = [];
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= HRIS_FIRST_MONTH && month <= todayWib.slice(0, 7)) {
    for (const date = new Date(month + '-01T00:00:00Z'); ; date.setUTCDate(date.getUTCDate() + 1)) {
      const iso = date.toISOString().slice(0, 10);
      if (!iso.startsWith(month + '-') || iso >= todayWib) break;
      if (date.getUTCDay() !== 0 && (!onlyDate || iso === onlyDate)) days.push(iso);
    }
  }
  const daySet = new Set(days);
  const staff = teachers.filter(t => t.role === 'STAFF' && t.isActive);
  const staffIds = new Set(staff.map(t => t.id));
  const index = new Map<string, AttendanceRecord[]>();
  const keyFor = (id: string, date: string) => JSON.stringify([id, date]);
  for (const row of records) {
    if (!staffIds.has(row.teacherId) || !daySet.has(row.date) || !isStaffAttendanceSchedule(row.scheduleId) ||
      row.examSessionId || row.attendanceType === 'PENGAWAS_UJIAN') continue;
    const key = keyFor(row.teacherId, row.date);
    const set = index.get(key) ?? [];
    if (!index.has(key)) index.set(key, set);
    set.push(row);
  }

  const rows: StaffReportRow[] = staff.map(person => {
    const row: StaffReportRow = { id: person.id, name: person.name, position: person.position, present: 0, leave: 0, absent: 0, missing: 0, days: [] };
    for (const date of days) {
      const candidates = index.get(keyFor(person.id, date)) ?? [];
      // Physical attendance takes precedence over a duplicate without a check-in;
      // without a check-in, do not overwrite documented leave with an absence.
      const record = candidates.find(r => dayStatus(r) === 'HADIR') ??
        candidates.find(r => ['SAKIT', 'IZIN'].includes(dayStatus(r))) ??
        candidates.find(r => dayStatus(r) === 'ALPA');
      const status = record ? dayStatus(record) : 'BELUM_TERCATAT';
      row.days.push({ date, status, time: status === 'HADIR' ? record?.clockInTime : undefined });
      row[status === 'HADIR' ? 'present' : status === 'ALPA' ? 'absent' : status === 'BELUM_TERCATAT' ? 'missing' : 'leave']++;
    }
    return row;
  }).sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name, 'id'));
  const totals = rows.reduce((sum, row) => ({
    required: sum.required + days.length, present: sum.present + row.present,
    leave: sum.leave + row.leave, absent: sum.absent + row.absent, missing: sum.missing + row.missing,
  }), { required: 0, present: 0, leave: 0, absent: 0, missing: 0 });
  return { rows, days, totals };
}
