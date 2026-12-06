import type { AttendanceRecord } from '../types';

export const HRIS_FIRST_MONTH = '2026-10';

export const isStaffAttendanceSchedule = (id?: string | null) => typeof id === 'string' && id.startsWith('SCHED-STAFF-');

export function isOperationalTeachingRecord(record: AttendanceRecord) {
  return typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
    record.date.slice(0, 7) >= HRIS_FIRST_MONTH && record.attendanceType !== 'PENGAWAS_UJIAN' &&
    !record.examSessionId && !!record.scheduleId && !isStaffAttendanceSchedule(record.scheduleId);
}

export function hasRecordedTeaching(record: AttendanceRecord) {
  return !!record.journal || (!!record.clockInTime && ['SELESAI', 'HADIR_JURNAL_KOSONG', 'HADIR'].includes(record.status));
}
