import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ACADEMIC_SETTINGS, type AttendanceRecord, type BadalAssignment, type ClassSchedule, type ExamEvent, type ExamSession } from '../types';
import { buildKepsekSessions, kepsekDailySeries, pctKepsek, summarizeKepsek, todayUnitExams, wibClock } from './kepsek-dashboard';

const clock = { date: '2026-12-05', time: '09:30' };
const settings = DEFAULT_ACADEMIC_SETTINGS;
const schedule = (id: string, props: Partial<ClassSchedule> = {}): ClassSchedule => ({
  id, teacherId: 'original', unit: 'SMP', subject: 'Fikih', className: 'VII', room: 'R1', dayOfWeek: 'Sabtu', scheduleType: 'REGULER',
  startTime: '07:00', endTime: '08:00', hours: 2, ...props,
});
const rec = (scheduleId: string, props: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  id: scheduleId + '-rec', scheduleId, teacherId: 'original', actualTeacherId: 'original', isBadal: false,
  date: clock.date, status: 'HADIR_JURNAL_KOSONG', clockInTime: '07:03', lateCategory: 'TEPAT_WAKTU', lateMinutes: 3, latePenalty: 0, ...props,
});
const journal = (id: string) => ({
  id: 'j-' + id, attendanceId: id + '-rec', date: clock.date, scheduleId: id, teacherId: 'original', topic: 'Bab 1',
  studentAttendance: { totalStudents: 1, presentCount: 1, sickCount: 0, permittedCount: 0, absentCount: 0 },
  filledAt: clock.date + 'T01:00:00Z',
});
const assignment = (scheduleId: string, props: Partial<BadalAssignment> = {}): BadalAssignment => ({
  id: scheduleId + '-badal', scheduleId, date: clock.date, originalTeacherId: 'original',
  badalTeacherId: 'replacement', reason: 'Sakit', status: 'APPROVED', createdAt: clock.date + 'T01:00:00Z', ...props,
});

test('reporting date crosses WIB midnight independent of browser time zone', () => {
  assert.deepEqual(wibClock(new Date('2026-12-04T17:10:00Z')), { date: '2026-12-05', time: '00:10' });
});

test('today joins by date and schedule ID, respects the class unit and excludes exam records', () => {
  const rows = buildKepsekSessions({
    schedules: [schedule('regular'), schedule('ma', { unit: 'MA' }), schedule('other-weekday', { dayOfWeek: 'Senin' }), schedule('exam-type', { scheduleType: 'UAS' })],
    attendances: [rec('regular', { date: '2026-11-28' }), rec('regular', { attendanceType: 'PENGAWAS_UJIAN' }), rec('ma'), rec('exam-type'), rec('other-weekday', { date: '2026-11-30' })],
    badalAssignments: [assignment('regular', { date: '2026-11-28' })], unit: 'SMP', clock, settings,
  });
  assert.deepEqual(rows.today.map(s => [s.schedule.id, Boolean(s.presence), s.isBadal]), [['regular', false, false]]);
  assert.deepEqual(rows.history.map(s => s.schedule.id), ['regular', 'other-weekday']);
});

test('today respects current exam mode but historical KBM records remain visible without reusing the mode', () => {
  const rows = buildKepsekSessions({
    schedules: [schedule('smp'), schedule('ma', { unit: 'MA' }), schedule('smp-real')],
    attendances: [rec('smp', { date: '2026-12-03' }), rec('smp-real')], badalAssignments: [],
    unit: 'ALL', clock, settings: { ...settings, smpMode: 'UAS' },
  });
  assert.deepEqual(rows.today.map(s => s.schedule.id), ['ma', 'smp-real']);
  assert.deepEqual(rows.history.map(s => s.schedule.id), ['smp', 'smp-real']);
});

test('actual presences, journals, and exceptions are separate; duplicate rows and unfinished sessions do not inflate pending', () => {
  const rows = buildKepsekSessions({
    schedules: [schedule('completed'), schedule('journal-only'), schedule('ongoing', { endTime: '09:45' }), schedule('late'), schedule('excused'), schedule('missing'), schedule('future', { startTime: '10:00', endTime: '11:00' })],
    attendances: [
      rec('completed', { journal: journal('completed'), status: 'SELESAI' }), rec('completed', { id: 'duplicate' }),
      rec('journal-only', { clockInTime: undefined, status: 'SELESAI', journal: journal('journal-only') }),
      rec('ongoing'), rec('late', { lateMinutes: 16, lateCategory: 'TERLAMBAT_SEDANG' }),
      rec('excused', { status: 'SAKIT', clockInTime: undefined }),
    ], badalAssignments: [], unit: 'SMP', clock, settings,
  });
  const totals = summarizeKepsek(rows.today);
  assert.deepEqual(totals, { present: 3, onTime: 2, late: 1, journal: 2, presentWithJournal: 1, pending: 1, ongoingJournal: 1, badal: 0, noCheckIn: 2, excused: 1, hours: 6 });
  assert.equal(pctKepsek(0, 0), '—');
  assert.equal(rows.today.find(s => s.schedule.id === 'future')?.started, false);
  const daily = kepsekDailySeries(rows.history, clock.date);
  assert.equal(daily.length, 7);
  assert.equal(daily[0].date, '2026-11-29');
  assert.equal(daily[6].present, 3);
  assert.equal(daily[6].journal, 2);
  assert.equal(daily[6].pending, 1);
});

test('dated replacement uses the actual teacher and does not turn a pending badal into an active substitute', () => {
  const rows = buildKepsekSessions({
    schedules: [schedule('active'), schedule('pending')],
    attendances: [rec('active', { actualTeacherId: 'replacement', isBadal: true }), rec('active', { id: 'older-duplicate' })],
    badalAssignments: [assignment('active'), assignment('pending', { status: 'PENDING' })], unit: 'SMP', clock, settings,
  });
  assert.deepEqual(rows.today.map(s => [s.teacherId, s.isBadal, s.assignment?.status]), [['replacement', true, 'APPROVED'], ['original', false, 'PENDING']]);
});

test('exam overview accepts only today and the selected event unit, not older equal weekdays or draft events', () => {
  const event = (id: string, unit: ExamEvent['unit'], status: ExamEvent['status'] = 'ACTIVE'): ExamEvent => ({
    id, unit, status, title: id, type: 'UAS', startDate: '2026-12-01', endDate: '2026-12-09',
  });
  const session = (eventId: string, date: string): ExamSession => ({
    id: eventId + '-' + date, eventId, date, dayOfWeek: 'Sabtu', sessionName: 'A', startTime: '07:00', endTime: '08:00',
    durationMinutes: 60, subject: 'Fikih', targetClass: 'VII', roomName: 'Ruang 1',
  });
  const rows = todayUnitExams([
    session('active', clock.date), session('active', '2026-11-28'), session('draft', clock.date), session('ma', clock.date), session('missing', clock.date),
  ], [event('active', 'SMP'), event('draft', 'SMP', 'DRAFT'), event('ma', 'MA')], 'SMP', clock.date);
  assert.deepEqual(rows.map(s => s.eventId), ['active']);
});
test('Kepsek across all units excludes operational staff and does not count blank journals', () => {
  const { history } = buildKepsekSessions({ schedules:[schedule('valid'), schedule('umum',{unit:'UMUM'})],
    attendances:[rec('valid',{journal:{...journal('valid'),topic:'  '}}),rec('umum')], badalAssignments:[],
    unit:'ALL', clock, settings });
  const stats = kepsekDailySeries(history, clock.date).at(-1);
  assert.equal(stats?.present,1);
  assert.equal(stats?.journal,0);
  assert.equal(stats?.pending,1);
});
