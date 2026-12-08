import { strict as assert } from 'node:assert';
import test from 'node:test';
import { belongsToJournalClass, journalAttendanceMonth, projectPortalAttendance, summarizeStudentAttendance, validateJournalRoster } from './student-journal-attendance';

const santri = { status: 'AKTIF', className: '7-A', classPesantren: 'Sanah Saniyah' };
test('journal class only matches correct unit, active student and exact section', () => {
  assert.equal(belongsToJournalClass(santri, { unit: 'SMP', className: 'VII A (SMP)' }), true);
  assert.equal(belongsToJournalClass(santri, { unit: 'SMP', className: 'VII B (SMP)' }), false);
  assert.equal(belongsToJournalClass(santri, { unit: 'SMP', className: 'VII (SMP)' }), false);
  assert.equal(belongsToJournalClass(santri, { unit: 'MA', className: 'VII-A' }), false);
  assert.equal(belongsToJournalClass(santri, { unit: 'PESANTREN', className: ' sanah saniyah ' }), true);
  assert.equal(belongsToJournalClass(santri, { unit: 'PESANTREN', className: 'TSANI' }), true);
  assert.equal(belongsToJournalClass({ ...santri, classPesantren: 'Sanah Saniah' }, { unit: 'PESANTREN', className: 'TSANI' }), true);
  assert.equal(belongsToJournalClass({ ...santri, className: '11 DKV' }, { unit: 'MA', className: 'XI DKV (SMK)' }), true);
  assert.equal(belongsToJournalClass({ ...santri, className: '8' }, { unit: 'SMP', className: 'VIII' }), true);
  assert.equal(belongsToJournalClass(santri, { unit: 'PESANTREN', className: '7-A' }), false);
  assert.equal(belongsToJournalClass(santri, { unit: 'SMP', className: 'Sanah Saniyah' }), false);
  assert.equal(belongsToJournalClass({ ...santri, status: 'NONAKTIF' }, { unit: 'SMP', className: 'VII A' }), false);
  assert.equal(belongsToJournalClass({ ...santri, className: '10 IPA (MA)' }, { unit: 'MA', className: 'X-IPA' }), true);
});

test('attendance requires one allowed status per eligible student', () => {
  const roster = [{ id: 'student-a' }, { id: 'student-b' }];
  const detail = [{ studentId: 'student-a', status: 'HADIR' }, { studentId: 'student-b', status: 'IZIN' }];
  assert.equal(validateJournalRoster(detail, roster), null);
  assert.ok(validateJournalRoster([detail[0], detail[0]], roster));
  assert.ok(validateJournalRoster([detail[0], { studentId: 'student-c', status: 'HADIR' }], roster));
  assert.ok(validateJournalRoster([detail[0], { studentId: 'student-b', status: '' }], roster));
  assert.ok(validateJournalRoster([], roster));
  assert.deepEqual(summarizeStudentAttendance(detail), { totalStudents: 2, presentCount: 1, sickCount: 0, permittedCount: 1, absentCount: 0 });
});
test('valid month ranges use exclusive next-month boundary', () => {
  assert.deepEqual(journalAttendanceMonth('2026-12'), { start: '2026-12-01', end: '2027-01-01' });
  assert.deepEqual(journalAttendanceMonth('2027-02'), { start: '2027-02-01', end: '2027-03-01' });
  assert.equal(journalAttendanceMonth('2026-13'), null);
  assert.equal(journalAttendanceMonth('2026-12-01'), null);
  assert.equal(journalAttendanceMonth(['2026-12']), null);
});

function portalRow(id: string, scheduleId: string, status: string, time = '08:30', date = '2026-11-23') {
  return { id, journalId: 'journal-' + id, status, journal: { date, scheduleId },
    unit: 'SMP', individualReview: 'verified', sourceDate: date, sourceScheduleId: scheduleId, subject: 'IPS', startTime: time };
}

test('portal treats two journals for one dated timetable slot as one student session', () => {
  const rows = projectPortalAttendance([
    portalRow('a', 'first', 'HADIR'), portalRow('a-copy', 'first', 'HADIR'),
    portalRow('b', 'first', 'IZIN', '08:30', '2026-11-30'),
  ], '2026-12-08');
  assert.deepEqual(rows.map(row => [row.id, row.status]), [['a', 'HADIR'], ['b', 'IZIN']]);
  assert.equal('scheduleId' in rows[0].journal, false);
});

test('portal separates conflicts, matching time, orphaned and non-KBM entries from counted status', () => {
  const rows = projectPortalAttendance([
    portalRow('a', 'first', 'HADIR'), portalRow('a-copy', 'first', 'IZIN'),
    portalRow('b', 'second', 'HADIR', '08:30:00'),
    { ...portalRow('c', 'third', 'ALPA', '10:00'), sourceDate: '2026-11-22' },
    { ...portalRow('staff', 'other', 'HADIR', '12:00'), unit: 'UMUM' },
    { ...portalRow('legacy', 'legacy', 'HADIR', '12:30'), individualReview: null },
    portalRow('d', 'fourth', 'SAKIT', '11:00'),
    portalRow('e', 'fifth', 'HADIR', '13:00'),
    portalRow('future', 'sixth', 'HADIR', '13:00', '2026-12-09'),
    portalRow('invalid', 'seventh', 'ALPA', '13:00', '2026-11-31'),
  ], '2026-12-08');
  assert.deepEqual(rows.map(row => [row.id, row.status]),
    [['a', 'PERLU_KONFIRMASI'], ['b', 'PERLU_KONFIRMASI'], ['c', 'PERLU_KONFIRMASI'],
      ['staff', 'PERLU_KONFIRMASI'], ['legacy', 'PERLU_KONFIRMASI'], ['d', 'SAKIT'], ['e', 'HADIR']]);
});
