import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, write } from 'xlsx';
import {
  buildTeachingWorkbook, summarizeTeachingReport, teachingWorkbookFilename,
  type TeachingEntry, type TeachingReport,
} from './monthly-teaching-report';

const entry: TeachingEntry = {
  id: 'synthetic-1', date: '2026-12-05', unit: 'SMP', teacherId: 'synthetic-guru', teacherName: 'Guru Fiktif',
  subject: 'Matematika', className: 'VII', clockInTime: '07:15', status: 'SELESAI', isBadal: 1,
  attendanceCounted: true, journalCounted: false, attendanceVerified: true, journalVerified: false,
  journalId: null, topic: null, learningObjectives: null, classNotes: null, assignmentGiven: null,
};
const journalOnly: TeachingEntry = {
  ...entry, id: 'synthetic-2', unit: 'MA', isBadal: 0, attendanceCounted: false, journalCounted: true,
  attendanceVerified: false, journalVerified: true, journalId: 'j-fiktif', topic: '=1+1',
};
const report: TeachingReport = { entries: [entry, journalOnly], legacyAttendance: 1, legacyJournals: 0 };
const filters = { month: '2026-12', unit: 'ALL', verifiedOnly: true };

test('rekap identik dengan flag terhitung server dan sesi badal tidak dihitung dua kali', () => {
  const summary = summarizeTeachingReport(report.entries);
  assert.equal(summary.teacherCount, 1);
  assert.equal(summary.rows.length, 2);
  assert.deepEqual(summary.totals, { attendance: 1, journals: 1, substitutes: 1 });
});

test('ekspor adalah .xlsx asli, berisi ringkasan dan rincian, bukan CSV, dengan catatan tersimpan sebagai teks', () => {
  const book = buildTeachingWorkbook(report, filters);
  const bytes = write(book, { bookType: 'xlsx', type: 'buffer', compression: true });
  assert.equal(bytes.subarray(0, 2).toString(), 'PK');
  const reopened = read(bytes, { type: 'buffer', cellNF: true, cellStyles: true });
  assert.deepEqual(reopened.SheetNames, ['Ringkasan KBM', 'Rincian KBM']);
  const recap = reopened.Sheets['Ringkasan KBM'];
  const details = reopened.Sheets['Rincian KBM'];
  assert.match(String(recap.A3.v), /Desember 2026.*Semua unit.*Terverifikasi saja/);
  assert.deepEqual([recap.D11.v, recap.E11.v, recap.F11.v], [1, 1, 1]);
  assert.equal(details['!autofilter']?.ref, 'A5:Q7');
  assert.equal(details.B6.t, 'n');
  assert.equal(details.B6.z, 'dd/mm/yyyy');
  assert.deepEqual([details.J6.v, details.K6.v, details.J7.v, details.K7.v], [1, 0, 0, 1]);
  assert.equal(details.N7.v, '=1+1');
  assert.equal(details.N7.t, 's');
  assert.equal(details.N7.f, undefined);
  assert.equal(teachingWorkbookFilename(filters), 'laporan-kbm-2026-12-all-terverifikasi.xlsx');
  assert.notEqual(teachingWorkbookFilename(filters), teachingWorkbookFilename({ ...filters, verifiedOnly: false }));
});
