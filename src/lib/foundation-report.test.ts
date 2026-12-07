import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { createOfficialPdf } from './admin-official-pdf';
import { buildFoundationReport } from './foundation-report';
import type { ComplianceSlot, ScheduleCompliance } from './teaching-schedule-compliance';

const slots: ComplianceSlot[] = Array.from({ length: 10 }, (_, i) => ({
  date: '2026-11-11', scheduleId: `schedule-${i}`, unit: 'SMP', subject: 'Pelajaran', className: 'VIII',
  start: '07:00', end: '08:00', teacherId: 'u-1', teacherName: 'NAMA RAHASIA', badal: false, leave: null,
  attendance: i < 6 ? 'recorded' : 'missing', journal: i < 4 || (i >= 6 && i < 9) ? 'recorded' : 'missing',
}));
const fixture = (overrides?: Partial<ScheduleCompliance>): ScheduleCompliance => ({
  asOfDate: '2026-12-07', asOfTime: '09:30', beforeReportingStart: false,
  slots, rows: [], totals: {
    expected: 10, attendance: 6, missingAttendance: 4, excused: 0, uncertainAttendance: 0,
    journals: 7, missingJournals: 3, uncertainJournals: 0, substitutes: 0,
  }, ...overrides,
});

test('uses completed schedule slots for both rates; counts each follow-up once', () => {
  const compliance = fixture({ slots: [...slots, slots[0]] });
  const report = buildFoundationReport({ month: '2026-11', unit: 'SMP', verifiedOnly: true, compliance });
  assert.deepEqual(report.chart?.rows, [{ label: 'SMP', reason: undefined, rates: [0.6, 0.7] }]);
  assert.deepEqual(report.tables[0].rows, [['SMP', '10', '6', '7', '6']]);
  assert.equal(report.tables.length, 1);
  assert.match(report.detail ?? '', /Terverifikasi saja/);
  assert.doesNotMatch(JSON.stringify(report), /NAMA RAHASIA|u-1/);
});

test('shows supported counts but no bars for incomplete history; marks empty units and staff separately', () => {
  const original = fixture();
  const compliance = fixture({ slots: [{ ...slots[0], unit: 'MA', historicalOnly: true }, ...slots.slice(1)], totals: { ...original.totals, partialSchedule: true } });
  const report = buildFoundationReport({ month: '2026-11', unit: 'ALL', verifiedOnly: false, compliance,
    staff: { required: 26, present: 20, leave: 3, absent: 1, missing: 2 },
  });
  assert.deepEqual(report.chart?.rows[1], { label: 'MA', reason: 'Jadwal belum lengkap', rates: [null, null] });
  assert.deepEqual(report.tables[0].rows[1], ['MA', '1', '1', '1', '0']);
  assert.deepEqual(report.tables[0].rows[2], ['Pesantren', '-', '-', '-', '-']);
  assert.equal(report.chart?.rows[2].reason, 'Belum ada sesi selesai');
  assert.deepEqual(report.tables[1].rows[0], ['Senin-Sabtu', '26', '20', '3', '1', '2']);
  assert.match(report.detail ?? '', /Semua catatan/);
});

test('does not show missing staff source as zero or confuse true zero with no schedule', () => {
  const compliance = fixture({ slots: [{ ...slots[0], attendance: 'missing', journal: 'unverified' }] });
  const report = buildFoundationReport({ month: '2026-11', unit: 'ALL', verifiedOnly: true, compliance });
  assert.deepEqual(report.chart?.rows[0].rates, [0, 0]);
  assert.deepEqual(report.tables[1].rows[0], ['Data belum tersedia', '-', '-', '-', '-', '-']);
});

test('report renders one-page A4 PDF including vector chart, figures, and optional signatures', () => {
  const original = fixture();
  const compliance = fixture({ slots: [...slots, { ...slots[0], unit: 'MA', scheduleId: 'ma-1' },
    { ...slots[8], unit: 'PESANTREN', scheduleId: 'pondok-1', historicalOnly: true }], totals: { ...original.totals, partialSchedule: true } });
  const report = buildFoundationReport({ month: '2026-11', unit: 'ALL', verifiedOnly: false, compliance,
    staff: { required: 160, present: 144, leave: 6, absent: 2, missing: 8 },
  });
  const pdf = createOfficialPdf(report, { number: 'RINGKASAN/11/2026-'.repeat(4), issuedOn: '7 Desember 2026', signatures: true });
  const raw = pdf.output() ?? '';
  assert.equal(pdf.getNumberOfPages(), 1);
  assert.equal(Math.round(pdf.internal.pageSize.getWidth()), 210);
  assert.equal(Math.round(pdf.internal.pageSize.getHeight()), 297);
  for (const line of ['Ringkasan Pimpinan Yayasan', 'Presensi dan jurnal KBM per unit', '60%', '70%', 'Jadwal belum lengkap', 'Presensi staf Umum', 'Pimpinan Pesantren']) {
    assert.ok(raw.includes(line), `PDF missing '${line}'`);
  }
  assert.match(raw, /\bre\s*\nf\b/); // vector rectangles rather than a dashboard screenshot
  assert.doesNotMatch(raw, /NAMA RAHASIA|Penggajian bulanan/);
  if (process.env.FOUNDATION_SAMPLE) writeFileSync(process.env.FOUNDATION_SAMPLE, Buffer.from(pdf.output('arraybuffer')));
});
