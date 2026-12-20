import { isScheduleEffective } from './schedule-effective';
import type { AcademicSettings, AttendanceRecord, BadalAssignment, ClassSchedule, ExamProctor, ExamSession } from '../types';
import { isAcademicSchedule, isStaffAttendanceSchedule } from '../utils/teachingActivity';
import { getWibClock, validateScheduleTimeWindow } from '../utils/formatters';

export const weekdayName = (day: string) => day === 'Minggu' ? 'Ahad' : day;

function isTeachingAttendance(record: AttendanceRecord) {
  return !!record.scheduleId && !isStaffAttendanceSchedule(record.scheduleId) && record.attendanceType !== 'PENGAWAS_UJIAN' && !record.examSessionId && !record.examProctorId;
}

export function belongsToTeacher(record: AttendanceRecord, teacherId: string) {
  return (record.actualTeacherId || (!record.isBadal && record.teacherId)) === teacherId;
}

export function ownJournal(record: AttendanceRecord, teacherId: string) {
  const journal = record.journal;
  return journal?.teacherId === teacherId && journal.scheduleId === record.scheduleId &&
    journal.date === record.date && !!journal.topic?.trim() ? journal : undefined;
}

export function hasPresence(record: AttendanceRecord) {
  return !!record.clockInTime && !['IZIN', 'SAKIT', 'ALPA', 'BELUM_HADIR'].includes(record.status);
}

export function buildTeacherHistory(
  records: AttendanceRecord[], schedules: ClassSchedule[], teacherId: string, month: string, today: string,
) {
  const bySchedule = new Map(schedules.map(s => [s.id, s]));
  const bySlot = new Map<string, AttendanceRecord>();
  const rank = (record: AttendanceRecord) => (hasPresence(record) ? 4 : 0) +
    (ownJournal(record, teacherId) ? 2 : 0) + (['IZIN', 'SAKIT', 'ALPA'].includes(record.status) ? 1 : 0);
  for (const record of records) {
    if (!belongsToTeacher(record, teacherId) || !isTeachingAttendance(record) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(record.date) || !record.date.startsWith(month + '-') || record.date > today) continue;
    const schedule = bySchedule.get(record.scheduleId);
    if (schedule && (!isAcademicSchedule(schedule) || (schedule.scheduleType || 'REGULER') !== 'REGULER')) continue;
    // Historic pre-ID rows may not use the current attendance ID; still require
    // that the journal belongs to this lesson, date and actual teacher.
    const id = `${record.scheduleId}/${record.date}`;
    const existing = bySlot.get(id);
    if (!existing || rank(record) > rank(existing)) bySlot.set(id, record);
  }
  const rows = Array.from(bySlot.values())
    .sort((a, b) => b.date.localeCompare(a.date) || (b.clockInTime || '').localeCompare(a.clockInTime || '') || a.id.localeCompare(b.id))
    .map(record => ({ record, schedule: bySchedule.get(record.scheduleId), journal: ownJournal(record, teacherId), present: hasPresence(record) }));
  const [year, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const lastDayInPeriod = month > today.slice(0, 7) ? 0 : month === today.slice(0, 7) ? Number(today.slice(8)) : lastDay;
  const ranges: { from: number; to: number; presence: number; journals: number }[] = [];
  for (let from = 1; from <= lastDayInPeriod; from += 7) {
    ranges.push({ from, to: Math.min(from + 6, lastDayInPeriod), presence: 0, journals: 0 });
  }
  for (const row of rows) {
    const group = ranges[Math.floor((Number(row.record.date.slice(8)) - 1) / 7)];
    if (group && row.present) group.presence++;
    if (group && row.journal) group.journals++;
  }

  return {
    rows, ranges,
    presence: rows.filter(row => row.present).length,
    journals: rows.filter(row => row.journal).length,
    presentDays: new Set(rows.filter(row => row.present).map(row => row.record.date)).size,
  };
}

export function getTeacherSchedule(
  schedules: ClassSchedule[], records: AttendanceRecord[], assignments: BadalAssignment[],
  settings: AcademicSettings | undefined, teacherId: string, selectedDay: string, now: Date,
) {
  const clock = getWibClock(now);
  const isToday = selectedDay === clock.weekday;
  const datedBadal = new Map<string, BadalAssignment>();
  for (const assignment of assignments) {
    if (isToday && assignment.date === clock.date && (assignment.status === 'APPROVED' || assignment.status === 'COMPLETED')) {
      if (!datedBadal.has(assignment.scheduleId)) datedBadal.set(assignment.scheduleId, assignment);
    }
  }

  const recordsToday = new Map<string, AttendanceRecord[]>();
  if (isToday) {
    for (const record of records) {
      if (record.date !== clock.date || !isTeachingAttendance(record)) continue;
      const forSlot = recordsToday.get(record.scheduleId);
      if (forSlot) forSlot.push(record);
      else recordsToday.set(record.scheduleId, [record]);
    }
  }

  return schedules.flatMap(schedule => {
    if (!isScheduleEffective(schedule, clock.date) && !recordsToday.has(schedule.id)) return [];
    const mode = schedule.unit === 'SMP' ? settings?.smpMode : schedule.unit === 'MA'
      ? settings?.maMode : schedule.unit === 'PESANTREN' ? settings?.pesantrenMode : 'REGULER';
    if (weekdayName(schedule.dayOfWeek) !== selectedDay || (schedule.scheduleType || 'REGULER') !== (mode || 'REGULER')) return [];
    const badal = datedBadal.get(schedule.id);
    if (schedule.teacherId !== teacherId && badal?.badalTeacherId !== teacherId) return [];
    const candidates = recordsToday.get(schedule.id) || [];
    const ownCandidates = candidates.filter(record => belongsToTeacher(record, teacherId));
    const record = ownCandidates.find(row => !!ownJournal(row, teacherId)) ||
      ownCandidates.find(hasPresence) || ownCandidates[0];
    const journal = record ? ownJournal(record, teacherId) : undefined;
    const redirected = !!badal && badal.originalTeacherId === teacherId && badal.badalTeacherId !== teacherId;
    const blockedByOtherRecord = candidates.some(row => !belongsToTeacher(row, teacherId) &&
      ['SELESAI', 'IZIN', 'SAKIT'].includes(row.status));
    const external = schedule.subject.toLowerCase().includes('tahfidz');
    const time = validateScheduleTimeWindow(schedule, clock.time, now);
    const needsJournal = !!record?.clockInTime && hasPresence(record) && !journal && !redirected && !external && !blockedByOtherRecord;
    const canPresensi = !journal && time.canClockIn && !record?.clockInTime && (!record || ['BELUM_HADIR', 'GURU_BADAL'].includes(record.status))
      && !redirected && !external && !blockedByOtherRecord;
    return [{ schedule, badal, record, journal, redirected, external, blockedByOtherRecord, time, needsJournal, canPresensi }];
  }).sort((a, b) => a.schedule.startTime.localeCompare(b.schedule.startTime) || a.schedule.id.localeCompare(b.schedule.id));
}

export function getTeacherExamTasks(
  sessions: ExamSession[], records: AttendanceRecord[], teacherId: string, today: string,
) {
  const isAssigned = (p: ExamProctor) => p.replacementTeacherId ? p.replacementTeacherId === teacherId
    : p.teacherId === teacherId && p.status !== 'REPLACED';
  return sessions.filter(session => session.date === today).flatMap(session =>
    (session.proctors || []).filter(isAssigned).map(proctor => {
      const matches = (record?: AttendanceRecord | null): record is AttendanceRecord =>
        !!record && record.date === today && record.examSessionId === session.id &&
        (!record.examProctorId || record.examProctorId === proctor.id) && belongsToTeacher(record, teacherId);
      const attendance = matches(proctor.attendance) ? proctor.attendance : records.find(matches);
      const report = [proctor.report, attendance?.examReport].find(row => row &&
        row.sessionId === session.id && (!row.proctorId || row.proctorId === proctor.id) &&
        (attendance ? row.attendanceId === attendance.id : row.proctorId === proctor.id));
      return { session, proctor, attendance, report };
    }),
  ).sort((a, b) => a.session.startTime.localeCompare(b.session.startTime) || a.proctor.id.localeCompare(b.proctor.id));
}
