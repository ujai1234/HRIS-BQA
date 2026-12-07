import { reportDate, type OfficialReport, type ReportUnit } from './admin-official-report';
import { reportMonthLabel, unitLabel } from './monthly-teaching-report';
import { complianceRatio, type ScheduleCompliance } from './teaching-schedule-compliance';
import { ACADEMIC_UNITS } from '../utils/teachingActivity';
import type { staffAttendanceReport } from './staff-attendance-report';

type StaffSummary = ReturnType<typeof staffAttendanceReport>['totals'];
const number = new Intl.NumberFormat('id-ID');
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
export const foundationPercent = (ratio: number) => percent.format(ratio);
const value = (n: number | null) => n === null ? '-' : number.format(n);

export function buildFoundationReport({ month, unit, verifiedOnly, compliance, staff }: {
  month: string; unit: ReportUnit; verifiedOnly: boolean; compliance: ScheduleCompliance; staff?: StaffSummary;
}): OfficialReport {
  const uniqueSlots = [...new Map(compliance.slots.map(slot => [JSON.stringify([slot.scheduleId, slot.date]), slot])).values()];
  const partialUnits = new Set(uniqueSlots.filter(slot => slot.historicalOnly).map(slot => slot.unit));
  const displayUnits = unit === 'ALL' ? ACADEMIC_UNITS : [unit];
  const rows = displayUnits.map(key => {
    const slots = uniqueSlots.filter(slot => slot.unit === key);
    const expected = slots.length;
    const partial = partialUnits.has(key) || (compliance.totals.partialSchedule && !partialUnits.size);
    const attendance = slots.filter(slot => slot.attendance === 'recorded').length;
    const journals = slots.filter(slot => slot.journal === 'recorded').length;
    const review = slots.filter(slot => slot.attendance !== 'recorded' || slot.journal !== 'recorded').length;
    const reason = compliance.beforeReportingStart ? 'Di luar periode pelaporan' : partial ? 'Jadwal belum lengkap' :
      !expected ? 'Belum ada sesi selesai' : undefined;
    return { label: unitLabel(key), expected, attendance, journals, review, reason };
  });
  const report: OfficialReport = {
    title: 'Ringkasan Pimpinan Yayasan', filename: `ringkasan-yayasan-${month}-${unit.toLowerCase()}.pdf`,
    rangeLabel: reportMonthLabel(month), unit: unitLabel(unit), compact: true,
    detail: `Data HRIS per ${reportDate(compliance.asOfDate)}, ${compliance.asOfTime} WIB | ${verifiedOnly ? 'Terverifikasi saja' : 'Semua catatan'}`,
    chart: {
      title: 'Presensi dan jurnal KBM per unit',
      series: [{ label: 'Presensi tercatat', color: [19, 84, 65] }, { label: 'Jurnal tercatat', color: [64, 115, 155] }],
      rows: rows.map(row => ({ label: row.label, reason: row.reason, rates: row.reason ? [null, null] :
        [complianceRatio(row.attendance, row.expected), complianceRatio(row.journals, row.expected)] })),
    },
    tables: [{
      title: 'Rincian sesi KBM', head: ['Unit', 'Sesi terhitung', 'Presensi', 'Jurnal', 'Perlu dicek'], numeric: [1, 2, 3, 4],
      rows: rows.map(row => [row.label, ...[row.expected, row.attendance, row.journals, row.review].map(n => row.expected ? value(n) : '-')]),
    }],
    notes: [
      'Persentase dihitung dari sesi KBM terjadwal yang sudah selesai. Sesi dengan data kurang dihitung satu kali pada Perlu dicek, bukan otomatis alpa.',
    ],
  };
  if (rows.some(row => row.reason === 'Jadwal belum lengkap')) {
    report.notes.push('Unit dengan jadwal belum lengkap hanya menampilkan hitungan sesi yang dapat ditelusuri. Periksa jadwal pengganti, ujian, dan libur sebelum menilai.');
  }
  if (unit === 'ALL') {
    report.tables.push({
      title: 'Presensi staf Umum (hari-staf)', head: ['Perhitungan', 'Wajib', 'Hadir', 'Izin/sakit', 'Alpa tercatat', 'Belum tercatat'], numeric: [1, 2, 3, 4, 5],
      rows: staff?.required ? [['Senin-Sabtu', value(staff.required), value(staff.present), value(staff.leave), value(staff.absent), value(staff.missing)]] :
        [[staff ? 'Belum ada hari-staf' : 'Data belum tersedia', '-', '-', '-', '-', '-']],
    });
    if (staff?.required) report.notes.push('Staf memakai daftar staf aktif dan hari Senin-Sabtu yang telah lewat. Libur khusus belum dikurangkan.');
  }
  return report;
}
