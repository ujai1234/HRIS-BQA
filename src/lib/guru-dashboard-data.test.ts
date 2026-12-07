import assert from 'node:assert/strict';
import test from 'node:test';
import type { AttendanceRecord, BadalAssignment, ClassSchedule, ExamProctor, ExamReport, ExamSession } from '../types';
import { getWibClock, validateScheduleTimeWindow } from '../utils/formatters';
import { buildTeacherHistory, getTeacherExamTasks, getTeacherSchedule } from './guru-dashboard-data';

const clock = new Date('2026-12-05T18:05:00Z'); // Ahad, 01:05 WIB
const today = '2026-12-06';
const schedule: ClassSchedule = {
  id: 's-1', teacherId: 't-1', dayOfWeek: 'Ahad', subject: 'Bahasa Arab',
  className: 'VII-A', unit: 'SMP', startTime: '01:15', endTime: '02:00', hours: 1, room: 'R1',
};
const record = (data: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  id: 'a-1', scheduleId: 's-1', teacherId: 't-1', actualTeacherId: 't-1', isBadal: false,
  date: today, clockInTime: '01:05', lateMinutes: 0, lateCategory: 'TEPAT_WAKTU',
  latePenalty: 0, status: 'HADIR_JURNAL_KOSONG', ...data,
});
const assignment = (date: string): BadalAssignment => ({
  id: 'b-1', scheduleId: 's-1', originalTeacherId: 't-1', badalTeacherId: 't-2', reason: 'Sakit',
  status: 'APPROVED', date, createdAt: date,
});
const journal = {
  id: 'j-1', attendanceId: 'a-1', scheduleId: 's-1', date: today, teacherId: 't-1',
  topic: 'Fi’il mudhari', filledAt: '2026-12-05T18:06:00Z',
  studentAttendance: { totalStudents: 1, presentCount: 1, sickCount: 0, permittedCount: 0, absentCount: 0 },
};

test('WIB controls weekday, date and existing clock-in time window even in UTC browser', () => {
  assert.deepEqual(getWibClock(clock), { date: today, weekday: 'Ahad', time: '01:05', timeWithSeconds: '01:05:00' });
  assert.equal(validateScheduleTimeWindow(schedule, undefined, clock).status, 'OPEN');
  assert.equal(validateScheduleTimeWindow({ ...schedule, dayOfWeek: 'Sabtu' }, undefined, clock).status, 'NOT_TODAY');
  assert.equal(validateScheduleTimeWindow(schedule, undefined, new Date('2026-12-05T19:01:00Z')).status, 'EXPIRED');
});

test('old Badal does not reappear; today Badal belongs only to replacement, and weekly preview has no dated status', () => {
  assert.equal(getTeacherSchedule([schedule], [], [assignment('2026-11-29')], undefined, 't-2', 'Ahad', clock).length, 0);
  const active = [assignment(today)];
  assert.equal(getTeacherSchedule([schedule], [], active, undefined, 't-1', 'Ahad', clock)[0].canPresensi, false);
  assert.equal(getTeacherSchedule([schedule], [], active, undefined, 't-2', 'Ahad', clock)[0].canPresensi, true);
  const monday = { ...schedule, dayOfWeek: 'Senin' as const };
  const [preview] = getTeacherSchedule([monday], [record()], active, undefined, 't-1', 'Senin', clock);
  assert.equal(preview.record, undefined);
  assert.equal(preview.badal, undefined);
  assert.equal(preview.canPresensi, false);
});

test('foreign record is not a personal receipt and external Tahfidz is not a local presensi task', () => {
  const foreign = record({ actualTeacherId: 't-2', status: 'SELESAI', journal: { ...journal, teacherId: 't-2' } });
  const [owned] = getTeacherSchedule([schedule], [foreign], [], undefined, 't-1', 'Ahad', clock);
  assert.equal(owned.record, undefined);
  assert.equal(owned.needsJournal, false);
  assert.equal(owned.blockedByOtherRecord, true);
  assert.equal(owned.canPresensi, false);
  const [external] = getTeacherSchedule([{ ...schedule, subject: 'Tahfidz' }], [], [], undefined, 't-1', 'Ahad', clock);
  assert.equal(external.canPresensi, false);
  assert.equal(external.external, true);
});

test('monthly history uses personal KBM sessions, real journals, valid count ranges, and excludes future records', () => {
  const history = buildTeacherHistory([
    record({ status: 'SELESAI', journal }),
    record({ id: 'dup' }), // same date and schedule, count only once
    record({ id: 'foreign', actualTeacherId: 't-2' }),
    record({ id: 'exam', scheduleId: 's-3', examSessionId: 'exam-1' }),
    record({ id: 'future', date: '2026-12-13' }),
    record({ id: 'unrelated-journal', scheduleId: 's-2', status: 'SELESAI', journal: { ...journal, teacherId: 't-2', scheduleId: 's-2' } }),
    record({ id: 'izin', date: '2026-12-01', clockInTime: undefined, status: 'IZIN' }),
    record({ id: 'past-period', date: '2026-11-28' }),
  ], [schedule], 't-1', '2026-12', today);
  assert.equal(history.presence, 2);
  assert.equal(history.journals, 1);
  assert.equal(history.presentDays, 1);
  assert.deepEqual(history.ranges, [{ from: 1, to: 6, presence: 2, journals: 1 }]);
  assert.equal(history.rows.length, 3);
  assert.equal(history.rows.find(row => row.record.id === 'unrelated-journal')?.journal, undefined);
});

test('ujian card requires exact date, effective proctor, and verified BAP link', () => {
  const exam = {
    id: 'e-1', eventId: 'event', date: today, dayOfWeek: 'Ahad', sessionName: 'Sesi UAS',
    startTime: '01:15', endTime: '02:00', durationMinutes: 45, subject: 'Fiqih',
    targetClass: 'VII-A', roomName: 'R1',
  } as ExamSession;
  const att = record({ examSessionId: 'e-1', examProctorId: 'p-1' });
  const otherReport = { id: 'r-2', attendanceId: 'a-other', sessionId: 'e-1', proctorId: 'p-2' } as ExamReport;
  const proctor = { id: 'p-1', teacherId: 't-1', report: otherReport, attendance: att } as ExamProctor;
  const upcoming = { ...exam, date: '2026-12-13', proctors: [proctor] };
  const [task, ...extra] = getTeacherExamTasks([{ ...exam, proctors: [proctor] }, upcoming], [att], 't-1', today);
  assert.equal(extra.length, 0);
  assert.equal(task.attendance?.id, att.id);
  assert.equal(task.report, undefined);
  assert.equal(getTeacherExamTasks([{ ...exam, proctors: [{ ...proctor, status: 'REPLACED', replacementTeacherId: 't-2' }] }], [], 't-1', today).length, 0);
});
test('an assignment without check-in and operational staff records do not inflate teaching presence', () => {
  const history = buildTeacherHistory([
    record({ status:'GURU_BADAL', clockInTime:undefined }),
    record({ scheduleId:'SCHED-STAFF-1', id:'staff' }),
    record({ scheduleId:'s-3', id:'exam', examProctorId:'p-legacy' }),
  ], [schedule], 't-1', '2026-12', today);
  assert.equal(history.presence,0);
  assert.equal(history.rows.length,1);
});
