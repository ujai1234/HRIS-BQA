import { test } from 'node:test';
import assert from 'node:assert/strict';
import { staffAttendanceReport } from './staff-attendance-report';
import { isOperationalTeachingRecord } from '../utils/teachingActivity';
import type { AttendanceRecord, Teacher } from '../types';

const staff: Teacher = { id: 's', nip: 's', name: 'Staf fiktif', position: 'Staff Dapur', unit: 'UMUM', baseSalary: 0, hourlyRate: 0, dailyTransport: 0, role: 'STAFF', isActive: true };
const entry = (date: string, status: AttendanceRecord['status'] = 'SELESAI', overrides: Partial<AttendanceRecord> = {}): AttendanceRecord => ({
  id: date + status, date, status, scheduleId: 'SCHED-STAFF-s', teacherId: 's', actualTeacherId: 's', isBadal: false,
  clockInTime: status === 'SELESAI' ? '07:00' : undefined, lateMinutes: 0, latePenalty: 0, lateCategory: 'TEPAT_WAKTU', ...overrides,
});
test('counts only completed Monday–Saturday dates, once per active staff member, keeping leave separate', () => {
  const report = staffAttendanceReport([staff, { ...staff, id: 'off', isActive: false }, { ...staff, id: 'g', role: 'GURU' }], [
    entry('2026-11-01'), entry('2026-11-02'), entry('2026-11-02'), entry('2026-11-03', 'IZIN'),
    entry('2026-11-04', 'ALPA'), entry('2026-11-05', 'BELUM_HADIR'), entry('2026-11-06', 'SELESAI', { scheduleId: 'class' }),
    entry('2026-11-08'), entry('2026-11-09'),
  ], '2026-11', '2026-11-09');
  assert.equal(report.rows.length, 1);
  assert.deepEqual(report.days, ['02','03','04','05','06','07'].map(d => '2026-11-' + d));
  assert.deepEqual(report.totals, { required: 6, present: 1, leave: 1, absent: 1, missing: 3 });
  assert.equal(report.rows[0].days[5].status, 'BELUM_TERCATAT');
});
test('an actual UMUM lesson can count as KBM, but a generated staff schedule never does', () => {
  const row = entry('2026-11-02');
  assert.equal(isOperationalTeachingRecord(row), false);
  assert.equal(isOperationalTeachingRecord({ ...row, scheduleId: 'class' }), true);
  assert.equal(staffAttendanceReport([staff], [], '2026-11', '2026-10-30').days.length, 0);
});
