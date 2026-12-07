import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAdminDashboard, percent, todayDashboardWib } from './admin-dashboard-data';
import type { AttendanceRecord, ClassSchedule, TeachingJournal } from '../types';

const schedules: ClassSchedule[] = [
  { id: 's', teacherId: 'a', dayOfWeek: 'Senin', className: 'VII', unit: 'SMP', hours: 2, room: 'X', startTime: '08:00', endTime: '09:30', subject: 'A' },
  { id: 'm', teacherId: 'a', dayOfWeek: 'Senin', className: 'VII', unit: 'MA', hours: 2, room: 'X', startTime: '10:00', endTime: '11:30', subject: 'B' },
  { id: 'x', teacherId: 'a', dayOfWeek: 'Senin', className: 'VII', unit: 'MA', hours: 2, room: 'X', startTime: '13:00', endTime: '14:30', subject: 'Exam', scheduleType: 'UAS' },
];
const row = (id: string, date: string, overrides: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  id, date, scheduleId: 's', teacherId: 'a', actualTeacherId: 'a', isBadal: false, clockInTime: '08:03',
  lateMinutes: 3, lateCategory: 'TEPAT_WAKTU', latePenalty: 0, status: 'HADIR_JURNAL_KOSONG', ...overrides,
});
const j = (id: string, scheduleId: string, date: string): TeachingJournal => ({ id, attendanceId: id, scheduleId, date, teacherId: 'a', topic: 'Fixture', filledAt: '' });
const rows = [
  row('a1', '2026-11-02', { journal: j('a1', 's', '2026-11-02') }),
  row('a2', '2026-11-09', { lateCategory: 'TERLAMBAT_RINGAN' }),
  row('a3', '2026-11-16', { isBadal: true }),
  row('a4', '2026-11-23', { status: 'IZIN', clockInTime: undefined, isBadal: true }),
  row('a5', '2026-11-30', { status: 'ALPA', clockInTime: undefined }),
  row('b', '2026-11-09', { scheduleId: 'm', journal: j('b', 'm', '2026-11-09') }),
  row('c', '2026-11-24', { scheduleId: 'm', clockInTime: undefined, status: 'SELESAI', journal: j('c', 'm', '2026-11-24') }),
  row('x', '2026-11-25', { scheduleId: 'x' }),
  row('y', '2026-11-26', { attendanceType: 'PENGAWAS_UJIAN' }),
  row('z', '2026-10-01'),
  row('d', '2026-12-01'),
];
test('admin applies date, unit and exam rules to both chart buckets and detail', () => {
  const data = buildAdminDashboard(rows, schedules, '2026-11', 'SMP', 'week', '2026-12-05');
  assert.deepEqual(data.buckets.map(b => b.label), ['1–7', '8–14', '15–21', '22–28', '29–30']);
  assert.deepEqual(data.totals, { onTime: 1, late: 1, substitute: 1, excused: 1, absent: 1, journals: 1, journalPending: 2 });
  assert.equal(data.actions.length, 5);
  assert.deepEqual(data.journalRows.map(r => r.id), ['a1']);
  assert.deepEqual(data.classes.map(c => [c.name, c.unit, c.journals, c.journalPending]), [['VII', 'SMP', 1, 2]]);
});
test('journal-only evidence is not promoted to presensi; percentage uses records, not weekly templates', () => {
  const data = buildAdminDashboard(rows, schedules, '2026-11', 'ALL', 'day', '2026-12-05');
  assert.equal(data.totals.onTime, 2);
  assert.equal(data.totals.journals, 3);
  assert.equal(percent(data.totals.journals, data.totals.journals + data.totals.journalPending), 60);
  assert.equal(data.buckets[23].journals, 1);
  assert.equal(data.buckets[23].onTime, 0);
});
test('today is WIB, future dates are excluded, and an empty scope has no percentage', () => {
  const today = todayDashboardWib(new Date('2026-11-29T18:20:00Z'));
  assert.equal(today, '2026-11-30');
  assert.equal(buildAdminDashboard(rows, schedules, '2026-11', 'ALL', 'day', '2026-11-28').buckets.length, 28);
  assert.equal(buildAdminDashboard(rows, schedules, '2026-09', 'ALL', 'day', today).buckets.length, 0);
  assert.equal(percent(0, 0), null);
});
test('blank journal stays pending and legacy exam proctor records stay out of the chart', () => {
  const date = '2026-11-02';
  const result = buildAdminDashboard([
    row('a', date, { journal: { ...j('a', 's', date), topic: '  ' } }),
    row('exam', date, { examProctorId:'p-legacy' }),
  ], schedules, '2026-11', 'ALL', 'day', '2026-12-05');
  assert.equal(result.totals.onTime,1);
  assert.equal(result.totals.journals,0);
  assert.equal(result.totals.journalPending,1);
});
