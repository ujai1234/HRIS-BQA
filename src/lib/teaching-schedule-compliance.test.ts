import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, write } from 'xlsx';
import { calculateScheduleCompliance, complianceRatio, teachingReportClock } from './teaching-schedule-compliance';
import { buildTeachingWorkbook } from './monthly-teaching-report';

type Inputs = Parameters<typeof calculateScheduleCompliance>[0];
type Row = Inputs['records'][number];

const base = {
  id: 'monday', teacherId: 'G1', teacherName: 'Guru A', day: 'Senin', start: '07:00', end: '08:00',
  unit: 'SMP', className: 'VII', subject: 'Matematika',
};
const teacherNames = new Map([['G1', 'Guru A'], ['G2', 'Guru B'], ['G3', 'Guru C']]);
const record = (day: number, overrides: Partial<Row> = {}): Row => ({
  scheduleId: 'monday', date: '2026-11-' + String(day).padStart(2, '0'), teacherId: 'G1', assignedTeacherId: 'G1',
  attendanceCounted: true, journalCounted: true, hasPresence: true, hasJournal: true, status: 'SELESAI', isBadal: 0, ...overrides,
});
const inputs: Inputs = {
  month: '2026-11', now: new Date('2026-12-05T04:00:00Z'), schedules: [base], teacherNames,
  badal: [{ scheduleId: 'monday', date: '2026-11-23', teacherId: 'G2' }],
  records: [
    record(2), record(2), record(9, { journalCounted: false, hasJournal: false }),
    record(23, { teacherId: 'G2', isBadal: 1 }), record(23, { attendanceCounted: false, hasPresence: false, journalCounted: false, hasJournal: false, status: 'SAKIT' }),
    record(30, { status: 'IZIN', attendanceCounted: false, hasPresence: false, journalCounted: false, hasJournal: false }),
  ],
};

test('counts five real Mondays, zero-record sessions and approved badal once', () => {
  const result = calculateScheduleCompliance(inputs);
  const [a, b] = result.rows;
  assert.equal(result.slots.length, 5);
  assert.equal(result.totals.attendance, 3);
  assert.equal(result.totals.journals, 2);
  assert.equal(a.expected, 4);
  assert.deepEqual([a.missingAttendance, a.excused, a.missingJournals], [2, 1, 3]);
  assert.equal(complianceRatio(a.missingAttendance, a.expected), 0.5);
  assert.equal(complianceRatio(a.missingJournals, a.expected), 0.75);
  assert.deepEqual([b.expected, b.attendance, b.journals, b.substitutes], [1, 1, 1, 1]);
  assert.equal(result.slots.find(row => row.date === '2026-11-16')?.attendance, 'missing');
  assert.equal(result.slots.find(row => row.date === '2026-11-30')?.leave, 'IZIN');
  assert.equal(complianceRatio(0, 0), null);
});

test('separates unverified evidence and includes teachers with zero saved records; merges units by ID', () => {
  const given = calculateScheduleCompliance({
    ...inputs, schedules: [base, { ...base, id: 'ma', unit: 'MA' }, { ...base, id: 'zero', unit: 'PESANTREN', teacherId: 'G3' }],
    records: [record(2, { attendanceCounted: false, journalCounted: false })], badal: [],
  });
  assert.equal(given.rows.length, 2);
  assert.deepEqual(given.rows[0].units, ['MA', 'SMP']);
  assert.equal(given.rows[0].expected, 10);
  assert.equal(given.rows[0].uncertainAttendance, 1);
  assert.equal(given.rows[0].uncertainJournals, 1);
  assert.equal(given.rows[0].missingAttendance, 9);
  assert.equal(given.rows[1].missingAttendance, 5);
});

test('finish cutoff is WIB and ignores future sessions and dates outside operational months', () => {
  const sunday = { ...base, day: 'Minggu', end: '08:00' };
  const at = new Date('2026-11-01T00:59:00Z');
  assert.deepEqual(teachingReportClock(at), { date: '2026-11-01', time: '07:59' });
  assert.equal(calculateScheduleCompliance({ ...inputs, now: at, schedules: [sunday] }).slots.length, 0);
  assert.equal(calculateScheduleCompliance({ ...inputs, now: new Date('2026-11-01T01:00:00Z'), schedules: [sunday] }).slots.length, 1);
  assert.equal(calculateScheduleCompliance({ ...inputs, month: '2026-09' }).beforeReportingStart, true);
});

test('Excel contains the same per-teacher ratios as numeric percentage cells and traceable missing slots', () => {
  const compliance = calculateScheduleCompliance(inputs);
  const book = buildTeachingWorkbook({ entries: [], legacyAttendance: 0, legacyJournals: 0, compliance },
    { month: '2026-11', unit: 'ALL', verifiedOnly: false });
  const reopened = read(write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellNF: true });
  assert.deepEqual(reopened.SheetNames, ['Ringkasan KBM', 'Rincian KBM', 'Rincian Jadwal']);
  const recap = reopened.Sheets['Ringkasan KBM'];
  assert.deepEqual([recap.D7.v, recap.G7.v, recap.H7.v, recap.M7.v, recap.N7.v], [4, 2, 0.5, 3, 0.75]);
  assert.equal(recap.H7.z, '0.0%');
  assert.equal(recap.N7.z, '0.0%');
  assert.equal(reopened.Sheets['Rincian Jadwal'].I8.v, 'Tidak tercatat');
  assert.equal(reopened.Sheets['Rincian Jadwal'].J10.v, 'Izin');
});

test('a weekday edit preserves dated evidence but suppresses incomplete historical ratios', () => {
  const compliance = calculateScheduleCompliance({
    ...inputs, schedules: [{ ...base, day: 'Selasa' }, { ...base, id: 'ma', unit: 'MA', teacherId: 'G3' }],
    records: [record(2), record(2), record(10), record(17, { status: 'IZIN', hasPresence: false, attendanceCounted: false, hasJournal: false, journalCounted: false })],
    badal: [],
  });
  const [affected, unaffected] = compliance.rows;
  assert.deepEqual(compliance.slots.filter(row => row.scheduleId === base.id).map(row => row.date), ['2026-11-02', '2026-11-10', '2026-11-17']);
  assert.deepEqual([affected.expected, affected.attendance, affected.journals, affected.excused, affected.partialSchedule], [3, 2, 2, 1, true]);
  assert.deepEqual([unaffected.expected, unaffected.missingAttendance, unaffected.partialSchedule], [5, 5, undefined]);
  const book = buildTeachingWorkbook({ entries: [], legacyAttendance: 0, legacyJournals: 0, compliance },
    { month: '2026-11', unit: 'ALL', verifiedOnly: false });
  const reopened = read(write(book, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
  const recap = reopened.Sheets['Ringkasan KBM'];
  assert.equal(recap.E7.v, 2);
  assert.equal(recap.H7?.v, undefined);
  assert.equal(recap.H8.v, 1);
  assert.equal(recap.H9?.v, undefined);
  assert.ok(Object.values(reopened.Sheets['Rincian Jadwal']).some(cell => cell?.v === 'Bukti bertanggal / Badal'));
});

test('November expands lesson slots by matching dates and leaves all operational schedules out', () => {
  const result = calculateScheduleCompliance({
    ...inputs, badal: [], records: [],
    schedules: [
      base,
      { ...base, id: 'ma-fri', unit: 'MA', day: 'Jumat' },
      { ...base, id: 'pes-sat', unit: 'PESANTREN', day: 'Sabtu' },
      { ...base, id: 'SCHED-STAFF-S1', unit: 'UMUM' },
      { ...base, id: 'legacy-operational', unit: 'UMUM' },
      { ...base, id: 'SCHED-STAFF-S2', unit: 'SMP' },
    ],
  });
  assert.equal(result.totals.expected, 13);
  assert.equal(result.totals.missingAttendance, 13);
  assert.equal(result.totals.missingJournals, 13);
  assert.deepEqual(result.slots.filter(slot => slot.unit === 'SMP').map(slot => slot.date),
    [2, 9, 16, 23, 30].map(n => '2026-11-' + String(n).padStart(2, '0')));
  assert.deepEqual(new Set(result.slots.map(slot => slot.scheduleId)), new Set(['monday', 'ma-fri', 'pes-sat']));
});

test('new schedule does not create retroactive absence, dated evidence remains', () => {
  const setup = { ...inputs, schedules:[{...base, effectiveFrom:'2026-11-16'}], badal:[], records:[] };
  const result = calculateScheduleCompliance(setup);
  assert.deepEqual(result.slots.map(x => x.date), ['2026-11-16','2026-11-23','2026-11-30']);
  assert.equal(calculateScheduleCompliance({...setup,month:'2026-10'}).totals.expected,0);
  const recorded = calculateScheduleCompliance({...setup, records:[record(2),record(2)]});
  assert.equal(recorded.totals.expected,4);
  assert.equal(recorded.totals.attendance,1);
});
