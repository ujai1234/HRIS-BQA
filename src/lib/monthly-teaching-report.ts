import { utils, writeFile, type WorkBook, type WorkSheet } from 'xlsx';

export type TeachingEntry = {
  id: string;
  date: string;
  unit: string;
  teacherId: string;
  teacherName: string | null;
  subject: string;
  className: string;
  clockInTime: string | null;
  status: string;
  isBadal: number;
  attendanceCounted: boolean;
  journalCounted: boolean;
  attendanceVerified: boolean;
  journalVerified: boolean;
  journalId: string | null;
  topic: string | null;
  learningObjectives: string | null;
  classNotes: string | null;
  assignmentGiven: string | null;
};

export type TeachingReport = { entries: TeachingEntry[]; legacyAttendance: number; legacyJournals: number };
export type TeachingReportFilters = { month: string; unit: string; verifiedOnly: boolean };

const UNIT_LABELS: Record<string, string> = { ALL: 'Semua unit', PESANTREN: 'Pesantren', SMP: 'SMP', MA: 'MA' };
const STATUS_LABELS: Record<string, string> = {
  HADIR_JURNAL_KOSONG: 'Hadir, jurnal belum diisi',
  SELESAI: 'Selesai',
  HADIR: 'Hadir',
  IZIN: 'Izin',
  SAKIT: 'Sakit',
  ALFA: 'Alfa',
  TIDAK_HADIR: 'Tidak hadir',
};

export function unitLabel(unit: string) {
  return UNIT_LABELS[unit] ?? unit;
}

export function teachingStatusLabel(status: string) {
  return STATUS_LABELS[status] ?? (status?.replaceAll('_', ' ') || 'Tidak diketahui');
}

export function reportMonthLabel(month: string) {
  const date = new Date(month + '-01T00:00:00Z');
  return Number.isNaN(date.getTime()) ? month : new Intl.DateTimeFormat('id-ID', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(date);
}

export function summarizeTeachingReport(entries: TeachingEntry[]) {
  const groups = new Map<string, {key: string; unit: string; teacher: string; attendance: number; journals: number; substitutes: number}>();
  const teacherIds = new Set<string>();
  for (const row of entries) {
    const key = JSON.stringify([row.unit, row.teacherId]);
    teacherIds.add(row.teacherId);
    const group = groups.get(key) ?? {
      key, unit: row.unit, teacher: row.teacherName ?? row.teacherId, attendance: 0, journals: 0, substitutes: 0,
    };
    if (row.attendanceCounted) {
      group.attendance++;
      if (row.isBadal) group.substitutes++;
    }
    if (row.journalCounted) group.journals++;
    groups.set(key, group);
  }
  const rows = [...groups.values()].sort((a, b) =>
    unitLabel(a.unit).localeCompare(unitLabel(b.unit), 'id-ID') || a.teacher.localeCompare(b.teacher, 'id-ID'));
  const totals = rows.reduce((sum, row) => ({
    attendance: sum.attendance + row.attendance,
    journals: sum.journals + row.journals,
    substitutes: sum.substitutes + row.substitutes,
  }), { attendance: 0, journals: 0, substitutes: 0 });
  return { rows, totals, teacherCount: teacherIds.size };
}

export function teachingWorkbookFilename(filters: TeachingReportFilters) {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(filters.month) ? filters.month : 'periode';
  const unit = Object.hasOwn(UNIT_LABELS, filters.unit) ? filters.unit.toLowerCase() : 'unit';
  return `laporan-kbm-${month}-${unit}-${filters.verifiedOnly ? 'terverifikasi' : 'semua-catatan'}.xlsx`;
}

function excelDate(day: string): number | string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const parsed = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return day;
  return (parsed.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function applySheetLayout(sheet: WorkSheet, widths: number[], mergedRows: number[]) {
  sheet['!cols'] = widths.map(wch => ({ wch }));
  sheet['!merges'] = mergedRows.map(r => ({ s: { r, c: 0 }, e: { r, c: widths.length - 1 } }));
}

export function buildTeachingWorkbook(report: TeachingReport, filters: TeachingReportFilters): WorkBook {
  const summary = summarizeTeachingReport(report.entries);
  const scope = `Periode: ${reportMonthLabel(filters.month)} | Unit: ${unitLabel(filters.unit)} | Sumber: ${filters.verifiedOnly ? 'Terverifikasi saja' : 'Semua catatan'}`;
  const filenameTitle = 'LAPORAN KEGIATAN BELAJAR MENGAJAR BULANAN';
  const school = 'BAITUL QUR’AN AL-IKHWAN';
  const book = utils.book_new();
  book.Props = { Title: filenameTitle, Subject: scope, Company: school, Author: school };
  const recap = utils.aoa_to_sheet([
    [school],
    [filenameTitle],
    [scope],
    [],
    ['Guru unik', summary.teacherCount, 'Sesi presensi', summary.totals.attendance, 'Jurnal', summary.totals.journals],
    ['Sesi oleh guru badal', summary.totals.substitutes, 'Presensi: atribusi belum lengkap', report.legacyAttendance,
      'Jurnal: atribusi belum lengkap', report.legacyJournals],
    [],
    ['No.', 'Unit', 'Nama guru', 'Sesi presensi', 'Jurnal tercatat', 'Sesi badal*'],
    ...summary.rows.map((row, i) => [i + 1, unitLabel(row.unit), row.teacher, row.attendance, row.journals, row.substitutes]),
    ['', '', 'TOTAL', summary.totals.attendance, summary.totals.journals, summary.totals.substitutes],
    [],
    ['* Sesi badal merupakan bagian dari sesi presensi, bukan tambahan.'],
    ['Verifikasi presensi dan jurnal dinilai terpisah; angka rekap mengikuti pilihan sumber catatan.'],
    ['Jumlah atribusi belum lengkap merujuk pada seluruh catatan di periode/unit, termasuk yang tidak masuk mode terverifikasi.'],
  ]);
  const footer = 10 + summary.rows.length;
  applySheetLayout(recap, [23, 18, 41, 19, 32, 16], [0, 1, 2, footer, footer + 1, footer + 2]);
  recap['!rows'] = [{ hpt: 21 }, { hpt: 25 }, { hpt: 19 }];
  recap['!autofilter'] = { ref: `A8:F${8 + summary.rows.length}` };
  utils.book_append_sheet(book, recap, 'Ringkasan KBM');

  const details = utils.aoa_to_sheet([
    [school],
    ['RINCIAN PRESENSI DAN JURNAL KBM'],
    [scope],
    [],
    ['No.', 'Tanggal', 'Unit', 'Nama guru', 'Kelas', 'Mata pelajaran', 'Jam masuk', 'Status presensi', 'Guru badal',
      'Presensi dihitung', 'Jurnal dihitung', 'Verifikasi presensi', 'Verifikasi jurnal', 'Materi', 'Tujuan pembelajaran',
      'Catatan kelas', 'Tugas'],
    ...report.entries.map((row, i) => [
      i + 1, excelDate(row.date), unitLabel(row.unit), row.teacherName ?? row.teacherId, row.className, row.subject,
      row.clockInTime ?? '', teachingStatusLabel(row.status), row.isBadal ? 'Ya' : 'Tidak',
      Number(row.attendanceCounted), Number(row.journalCounted),
      row.attendanceVerified ? 'Terverifikasi' : 'Atribusi belum lengkap',
      row.journalId ? row.journalVerified ? 'Terverifikasi' : 'Atribusi belum lengkap' : 'Tidak ditampilkan / belum ada',
      row.topic ?? '', row.learningObjectives ?? '', row.classNotes ?? '', row.assignmentGiven ?? '',
    ]),
  ]);
  for (let i = 0; i < report.entries.length; i++) {
    const cell = details['B' + (i + 6)];
    if (cell?.t === 'n') cell.z = 'dd/mm/yyyy';
  }
  applySheetLayout(details, [8, 15, 15, 32, 16, 25, 16, 28, 14, 21, 18, 27, 29, 40, 42, 40, 36], [0, 1, 2]);
  details['!rows'] = [{ hpt: 21 }, { hpt: 25 }, { hpt: 19 }];
  details['!autofilter'] = { ref: `A5:Q${5 + report.entries.length}` };
  utils.book_append_sheet(book, details, 'Rincian KBM');
  return book;
}

export function downloadTeachingWorkbook(report: TeachingReport, filters: TeachingReportFilters) {
  writeFile(buildTeachingWorkbook(report, filters), teachingWorkbookFilename(filters), { compression: true });
}
