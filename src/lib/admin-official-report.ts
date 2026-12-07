import type { BadalAssignment, ClassSchedule, Teacher, TeacherPayrollItem } from '../types';
import { formatRupiah } from '../utils/formatters';
import { teachingStatusLabel, unitLabel, type TeachingEntry } from './monthly-teaching-report';

export const reportTitles = {
  foundation_summary: 'Ringkasan Pimpinan Yayasan (grafik dan tabel)',
  executive_summary: 'Laporan Eksekutif Manajemen',
  attendance_kbm: 'Rekapitulasi Presensi KBM',
  journal_compliance: 'Laporan Pengisian Jurnal KBM',
  badal_summary: 'Laporan Penugasan Guru Badal',
  payroll: "Estimasi Kafa’ah dan Penggajian",
  discipline_deduction: 'Rekap Potongan Penggajian',
};
export type AdminReportType = keyof typeof reportTitles;
export type ReportUnit = 'ALL' | 'SMP' | 'MA' | 'PESANTREN';
export type RangePreset = 'FULL_MONTH' | 'PEKAN_1' | 'PEKAN_2' | 'PEKAN_3' | 'PEKAN_4' | 'CUSTOM';
export type ReportRange = { start: string; end: string };
export const schoolName = "Pondok Pesantren Baitul Qur’an Al-Ikhwan";
export const signatoryRoles = ['Pimpinan Pesantren', 'Kepala Tata Usaha & HR', 'Bendahara & Penggajian'];
export const monthlyOnly = (type: AdminReportType) => type === 'payroll' || type === 'discipline_deduction';
export const needsTeaching = (type: AdminReportType) => !monthlyOnly(type) && type !== 'badal_summary';

export function reportRange(month: string, preset: RangePreset, custom?: ReportRange): ReportRange | null {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const weeks: Record<Exclude<RangePreset, 'CUSTOM'>, [number, number]> = {
    FULL_MONTH: [1, last], PEKAN_1: [1, 7], PEKAN_2: [8, 14], PEKAN_3: [15, 21], PEKAN_4: [22, last],
  };
  const formatDay = (n: number) => month + '-' + String(n).padStart(2, '0');
  if (preset !== 'CUSTOM') return { start: formatDay(weeks[preset][0]), end: formatDay(weeks[preset][1]) };
  const valid = (date: string) => new RegExp('^' + month + '-[0-9]{2}$').test(date) && date >= formatDay(1) && date <= formatDay(last);
  return custom && valid(custom.start) && valid(custom.end) && custom.start <= custom.end ? custom : null;
}

export function reportDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(value + 'T00:00:00Z'));
}

export type ReportTable = { title: string; head: string[]; rows: string[][]; numeric?: number[]; wide?: boolean };
export type ReportChart = {
  title: string;
  series: { label: string; color: [number, number, number] }[];
  rows: { label: string; rates: (number | null)[]; reason?: string }[];
};
export type OfficialReport = {
  title: string; filename: string; rangeLabel: string; unit: string; notes: string[]; tables: ReportTable[];
  chart?: ReportChart; compact?: boolean; detail?: string;
};
type ReportInputs = {
  type: Exclude<AdminReportType, 'foundation_summary'>; range: ReportRange; month: string; unit: ReportUnit;
  teaching: TeachingEntry[]; badal: BadalAssignment[]; schedules: ClassSchedule[];
  teachers: Teacher[]; payroll: TeacherPayrollItem[];
};

const asMoney = (n: number) => formatRupiah(n || 0).replace(/\s/g, ' ');
const statusBadal: Record<string, string> = { PENDING: 'Menunggu', APPROVED: 'Disetujui', COMPLETED: 'Selesai' };

export function buildOfficialReport(input: ReportInputs): OfficialReport {
  const { range, month, unit, type } = input;
  const inRange = (date: string) => date >= range.start && date <= range.end;
  const inUnit = (value?: string) => unit === 'ALL' || value === unit;
  const full = reportRange(month, 'FULL_MONTH');
  const isMonthly = range.start === full?.start && range.end === full?.end;
  const rows = input.teaching.filter(r => inRange(r.date) && inUnit(r.unit)).sort((a, b) =>
    a.date.localeCompare(b.date) || (a.clockInTime || '').localeCompare(b.clockInTime || '') || a.id.localeCompare(b.id));
  const recorded = rows.filter(r => r.attendanceCounted || r.journalCounted);
  const present = rows.filter(r => r.attendanceCounted);
  const journals = rows.filter(r => r.journalCounted);
  const presentWithJournal = present.filter(r => r.journalCounted).length;
  const percentage = present.length ? Math.round(presentWithJournal / present.length * 100) + '%' : 'Tidak dapat dihitung';
  const payroll = isMonthly ? input.payroll.filter(p => inUnit(p.teacher.unit)) : [];
  const paydaySum = (key: 'grossSalary' | 'totalDeductions' | 'netSalary') => asMoney(payroll.reduce((n, p) => n + Number(p[key] || 0), 0));
  const notes: string[] = [];
  const tables: ReportTable[] = [];
  const grade = (r: TeachingEntry) => r.journalCounted ? 'Tercatat' : r.attendanceCounted ? 'Belum diisi' : 'Tidak tercatat';
  const reportStatus = (status: string) => ({ ALPA: 'Alpa', GURU_BADAL: 'Digantikan guru badal', BELUM_HADIR: 'Belum hadir' }[status] ?? teachingStatusLabel(status));
  const subject = (r: { subject: string; className: string }) => [r.subject, r.className].filter(Boolean).join(' / ') || '-';
  const teachingNote = 'Sumber: catatan KBM HRIS, termasuk catatan historis. Presensi terhitung bila ada jam masuk dan status hadir. Pengawasan ujian tidak termasuk.';

  if (type === 'executive_summary') {
    const overview = [
      ['Pengajar dengan aktivitas tercatat', String(new Set(recorded.map(r => r.teacherId).filter(Boolean)).size)],
      ['Sesi dengan presensi tercatat', String(present.length)],
      ['Jurnal tercatat', String(journals.length)],
      ['Sesi presensi dengan jurnal', `${presentWithJournal} dari ${present.length} (${percentage})`],
      ['Presensi oleh guru badal', String(present.filter(r => r.isBadal).length)],
    ];
    tables.push({ title: 'Aktivitas KBM', head: ['Indikator', 'Hasil'], rows: overview });
    notes.push(teachingNote, 'Persentase jurnal memakai sesi dengan presensi sebagai penyebut. Jurnal tanpa presensi tetap masuk jumlah jurnal.');
    if (!recorded.length) notes.push('Belum ada catatan presensi atau jurnal untuk rentang dan unit ini.');
    if (payroll.length && recorded.length) {
      tables.push({ title: 'Estimasi penggajian bulanan', head: ['Komponen', 'Nilai'], rows: [
        ['Bruto', paydaySum('grossSalary')], ['Potongan', paydaySum('totalDeductions')], ['Neto', paydaySum('netSalary')],
      ], numeric: [1] });
      notes.push('Estimasi penggajian mengikuti unit pegawai, bukan unit sesi KBM. Nilai ini bukan bukti pembayaran.');
    } else {
      notes.push(isMonthly ? 'Estimasi penggajian tidak ditampilkan tanpa data KBM dan rekap yang tersedia untuk unit ini.' :
        'Estimasi penggajian hanya ditampilkan untuk rentang satu bulan penuh.');
    }
  } else if (type === 'attendance_kbm' || type === 'journal_compliance') {
    if (type === 'attendance_kbm') {
      const hasStatus = (r: TeachingEntry) => !!r.status && r.status !== 'BELUM_HADIR';
      tables.push({title: 'Rincian catatan presensi', wide: true,
        head: ['No.', 'Tanggal', 'Unit', 'Mata pelajaran / Kelas', 'Pengajar', 'Jam masuk', 'Status', 'Jurnal'],
        rows: rows.filter(r => r.attendanceCounted || hasStatus(r)).map((r, i) => [
          String(i + 1), r.date, unitLabel(r.unit), subject(r), (r.teacherName || '-') + (r.isBadal ? ' (badal)' : ''),
          r.clockInTime || '-', reportStatus(r.status), grade(r),
        ])});
      notes.push(`Presensi terhitung: ${present.length} sesi. Status izin, sakit, dan alpa bukan kehadiran.`);
    } else {
      tables.push({title: 'Rincian jurnal', wide: true,
        head: ['No.', 'Tanggal', 'Unit', 'Mata pelajaran / Kelas', 'Pengajar', 'Materi', 'Status jurnal'],
        rows: recorded.map((r, i) => [String(i + 1), r.date, unitLabel(r.unit), subject(r),
          (r.teacherName || '-') + (r.isBadal ? ' (badal)' : ''), r.topic?.trim() || '-', grade(r)])});
      notes.push(`Jurnal tercatat: ${journals.length}. Sesi presensi dengan jurnal: ${presentWithJournal} dari ${present.length} (${percentage}).`);
    }
    notes.push(teachingNote);
  } else if (type === 'badal_summary') {
    const schedules = new Map(input.schedules.map(s => [s.id, s]));
    const teachers = new Map(input.teachers.map(t => [t.id, t.name]));
    const assignments = input.badal.filter(b => inRange(b.date) && inUnit(schedules.get(b.scheduleId)?.unit))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    tables.push({title: 'Rincian penugasan', wide: true,
      head: ['No.', 'Tanggal', 'Unit', 'Mata pelajaran / Kelas', 'Guru utama', 'Guru badal', 'Alasan', 'Status'],
      rows: assignments.map((b, i) => {
        const s = schedules.get(b.scheduleId);
        return [String(i + 1), b.date, s ? unitLabel(s.unit) : 'Tidak tersedia', s ? subject(s) : '-',
          teachers.get(b.originalTeacherId) || '-', teachers.get(b.badalTeacherId) || '-', b.reason || '-', statusBadal[b.status] || '-'];
      })});
    notes.push('Penugasan tidak otomatis berarti guru hadir atau menerima honor. Nilai honor mengikuti rekap penggajian.');
  } else {
    if (type === 'payroll') {
      tables.push({title: 'Rincian estimasi penggajian', wide: true,
        head: ['No.', 'Nama pegawai', 'Unit', 'Gaji pokok', 'Honor mengajar', 'Honor Tahfidz', 'Transport', 'Uang makan', 'Bruto', 'Potongan', 'Neto'],
        numeric: [3, 4, 5, 6, 7, 8, 9, 10], rows: payroll.map((p, i) => [
          String(i + 1), p.teacher.name, unitLabel(p.teacher.unit), asMoney(p.baseSalary), asMoney(p.teachingHonorarium),
          asMoney(p.tahfidzHonorarium || 0), asMoney(p.totalTransport), asMoney(p.monthlyMealAllowance || 0),
          asMoney(p.grossSalary), asMoney(p.totalDeductions), asMoney(p.netSalary),
        ])});
    } else {
      tables.push({title: 'Rincian potongan', wide: true,
        head: ['No.', 'Nama pegawai', 'Unit', 'Terlambat', 'Jurnal kosong', 'Izin', 'Alpa', 'Lainnya', 'Total'],
        numeric: [3, 4, 5, 6, 7, 8], rows: payroll.filter(p => p.totalDeductions > 0).map((p, i) => [
          String(i + 1), p.teacher.name, unitLabel(p.teacher.unit), asMoney(p.latePenaltyTotal), asMoney(p.emptyJournalPenalty),
          asMoney(p.izinPenalty || 0), asMoney(p.alphaPenalty), asMoney(p.otherDeductions), asMoney(p.totalDeductions),
        ])});
    }
    if (payroll.length) {
      tables.push({title: 'Ringkasan', head: ['Komponen', 'Nilai'], numeric: [1],
        rows: type === 'payroll' ? [['Bruto', paydaySum('grossSalary')], ['Potongan', paydaySum('totalDeductions')], ['Neto', paydaySum('netSalary')]] :
          [['Total potongan', paydaySum('totalDeductions')]]});
    }
    notes.push('Sumber: rekap penggajian HRIS untuk satu bulan penuh, menurut unit pegawai. Nilai ini bukan bukti pembayaran.');
  }
  return {
    title: reportTitles[type],
    filename: `laporan-${type.replaceAll('_', '-')}-${range.start}-${range.end}-${unit.toLowerCase()}.pdf`,
    rangeLabel: `${reportDate(range.start)} s.d. ${reportDate(range.end)}`,
    unit: unit === 'ALL' ? 'Semua unit' : unitLabel(unit), tables, notes,
  };
}
