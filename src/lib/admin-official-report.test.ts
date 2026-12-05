import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOfficialReport, reportRange } from './admin-official-report';
import { createOfficialPdf } from './admin-official-pdf';
import type { TeachingEntry } from './monthly-teaching-report';
import type { BadalAssignment, ClassSchedule, Teacher, TeacherPayrollItem } from '../types';

const entry = (overrides: Partial<TeachingEntry> = {}): TeachingEntry => ({
  id: 'S1', teacherId: 'G1', teacherName: 'Guru Fiktif', date: '2026-11-03', unit: 'SMP', className: 'VII A',
  subject: 'Matematika', clockInTime: '07:30', status: 'SELESAI', isBadal: 0, attendanceCounted: true, journalCounted: true,
  attendanceVerified: false, journalVerified: false, journalId: 'J1', topic: 'Aljabar', learningObjectives: null,
  classNotes: null, assignmentGiven: null, ...overrides,
});
const teacher = { id: 'G1', name: 'Guru Fiktif', unit: 'SMP' } as Teacher;
const payroll = { teacher, grossSalary: 120000, totalDeductions: 45000, netSalary: 75000,
  latePenaltyTotal: 10000, emptyJournalPenalty: 20000, izinPenalty: 15000 } as TeacherPayrollItem;
const month = '2026-11';
const args = {
  month, unit: 'SMP' as const, range: reportRange(month, 'FULL_MONTH')!, teachers: [teacher],
  schedules: [{ id: 'SMP-1', unit: 'SMP', subject: 'Matematika', className: 'VII A' } as ClassSchedule],
  teaching: [entry(), entry({id:'S2', date:'2026-11-18', journalCounted:false, topic:null}),
    entry({id:'S3', teacherId:'G2', unit:'MA'}), entry({id:'S4', date:'2026-10-03'}),
    entry({id:'S5', journalCounted:true, attendanceCounted:false, clockInTime:null})],
  badal: [
    { id: 'B1', date: '2026-11-03', scheduleId: 'SMP-1', reason: 'Sakit', status: 'APPROVED' },
    { id: 'B2', date: '2026-10-03', scheduleId: 'SMP-1' },
    { id: 'B3', date: '2026-11-18', scheduleId: 'OTHER' },
  ] as BadalAssignment[],
  payroll: [payroll, {...payroll, teacher: {...teacher, unit: 'MA' as const}, netSalary: 999999}],
};

test('range is bounded to the chosen real calendar month', () => {
  assert.deepEqual(reportRange('2028-02', 'PEKAN_4'), { start:'2028-02-22', end:'2028-02-29' });
  assert.equal(reportRange('2027-02', 'CUSTOM', {start:'2027-02-01', end:'2027-02-29'}), null);
  assert.equal(reportRange(month, 'CUSTOM', {start:'2026-11-06', end:'2026-11-03'}), null);
  assert.equal(reportRange(month, 'CUSTOM', {start:'2026-10-30', end:'2026-11-03'}), null);
});
test('executive KPI uses recorded sessions and correctly filtered payroll estimates', () => {
  const monthly = buildOfficialReport({...args, type:'executive_summary'});
  assert.equal(monthly.tables[0].rows[1][1], '2');
  assert.equal(monthly.tables[0].rows[2][1], '2');
  assert.equal(monthly.tables[0].rows[3][1], '1 dari 2 (50%)');
  assert.match(monthly.tables[1].rows[2][1], /75\.000/);
  const weekly = buildOfficialReport({...args, type:'executive_summary', range: reportRange(month,'PEKAN_1')!});
  assert.equal(weekly.tables.length, 1);
  assert.equal(weekly.tables[0].rows[3][1], '1 dari 1 (100%)');
  const empty = buildOfficialReport({...args, type:'executive_summary', teaching:[]});
  assert.equal(empty.tables[0].rows[3][1], '0 dari 0 (Tidak dapat dihitung)');
  assert.equal(empty.tables.length, 1);
});
test('Badal filters both month and unit; discipline uses actual component amounts', () => {
  const badal = buildOfficialReport({...args, type:'badal_summary'});
  assert.equal(badal.tables[0].rows.length, 1);
  assert.ok(badal.tables[0].rows[0].includes('Disetujui'));
  assert.doesNotMatch(JSON.stringify(badal), /80\.000/);
  const discipline = buildOfficialReport({...args, type:'discipline_deduction'});
  assert.match(discipline.tables[0].rows[0][3], /10\.000/);
  assert.match(discipline.tables[0].rows[0][4], /20\.000/);
  assert.match(discipline.tables[0].rows[0][5], /15\.000/);
});
test('PDF renders a wide multi-page report, respects signature option and repeats headers', () => {
  const teaching = Array.from({length: 140}, (_, i) => entry({id:`R${i}`, topic:`Materi fiktif nomor ${i}`}));
  const report = buildOfficialReport({...args, type:'journal_compliance', teaching});
  const pdf = createOfficialPdf(report, {number:'UJI-01', issuedOn:'5 Desember 2026', signatures:false});
  const raw = pdf.output();
  assert.ok(raw.startsWith('%PDF'));
  assert.ok(pdf.getNumberOfPages() > 1);
  assert.ok(pdf.internal.pageSize.width > pdf.internal.pageSize.height);
  assert.equal(raw.split('(Status jurnal)').length - 1, pdf.getNumberOfPages());
  assert.match(raw, /Materi fiktif nomor 139/);
  assert.match(raw, /Nomor dokumen: UJI-01/);
  assert.doesNotMatch(raw, /Pimpinan Pesantren|100% Terverifikasi/);
  const signed = createOfficialPdf(buildOfficialReport({...args, type:'executive_summary'}),
    {number:'', issuedOn:'5 Desember 2026', signatures:true}).output();
  assert.match(signed, /Pimpinan Pesantren/);
  assert.doesNotMatch(signed, /Nomor dokumen:|\/042/);
});
