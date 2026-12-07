import React, { useMemo, useState } from 'react';
import { useHRIS } from '../context/HRISContext';
import { reportMonthLabel } from '../lib/monthly-teaching-report';
import { HRIS_FIRST_MONTH } from '../utils/teachingActivity';
import { staffAttendanceReport, type StaffDayStatus } from '../lib/staff-attendance-report';
import { StaffReportFilters, useStaffReportFilter } from './StaffReportFilters';
import { matchesStaffName, operationalDivision, type StaffReportFilter } from '../lib/staff-report-filter';
import { getWibClock, parsePeriodPrefix } from '../utils/formatters';

const card = 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900';
const muted = 'text-sm text-slate-600 dark:text-slate-300';
const pct = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
const label = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const statuses: Record<StaffDayStatus, string> = { HADIR: 'Hadir', IZIN: 'Izin', SAKIT: 'Sakit', ALPA: 'Alpa tercatat', BELUM_TERCATAT: 'Belum tercatat' };
const formatPct = (present: number, required: number) => required ? pct.format(present / required) : '—';

export function StaffAttendanceReport({ externalFilter }: { externalFilter?: StaffReportFilter } = {}) {
  const { teachers, attendances, selectedPeriod, dashboardDataError } = useHRIS();
  const today = getWibClock().date;
  const localControls = useStaffReportFilter(selectedPeriod);
  const { month: selectedMonth, date, name, division } = externalFilter || localControls.filter;
  const month = selectedMonth || parsePeriodPrefix(selectedPeriod);
  const matching = useMemo(()=>teachers.filter(t => (division==='ALL' || operationalDivision(t.position)===division) && matchesStaffName(name,t.name)),[teachers,division,name]);
  const data = useMemo(() => staffAttendanceReport(matching, attendances, month, today, date), [matching, attendances, month, today,date]);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState('');
  const problems = data.rows.filter(row => row.missing > 0);
  const rows = onlyOpen ? problems : data.rows;
  const detail = rows.find(row => row.id === selectedStaff);
  if (dashboardDataError) return <p role="alert" className={card + ' p-5'}>Data presensi atau daftar staf gagal dimuat. Muat ulang halaman sebelum memakai rekap.</p>;
  return (
    <section className="space-y-4 text-slate-900 dark:text-slate-100" aria-label="Presensi staf bulanan">
      <div className={card + ' p-4 sm:p-5'}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Kehadiran operasional</p>
            <h3 className="mt-1 text-xl font-bold">Presensi Staf Umum</h3>
            <p className={muted}>{date || reportMonthLabel(month)} · Senin–Sabtu · 1 presensi per staf per hari kerja</p>
          </div>
        </div>
        <p className={muted + ' mt-2'}>Hanya hari yang sudah lewat (WIB). Rekap memakai daftar staf aktif saat ini. Libur, cuti, atau perubahan masa kerja yang belum tercatat perlu diperiksa.</p>
      </div>
      {!externalFilter && <StaffReportFilters controls={localControls} />}
      {!data.rows.length ? <p className={card + ' p-4'}>Tidak ada akun staf aktif yang cocok.</p> : !data.days.length ? <p className={card + ' p-4'}>{month < HRIS_FIRST_MONTH ? 'Rekap tersedia mulai Oktober 2026.' : 'Tidak ada hari kerja yang sudah selesai untuk pilihan ini.'}</p> : <>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Cakupan', data.rows.length + ' staf', data.days.length + ' hari kerja per staf'],
            ['Presensi tercatat', formatPct(data.totals.present, data.totals.required), data.totals.present + ' dari ' + data.totals.required + ' hari-staf'],
            ['Belum tercatat', data.totals.missing, problems.length + ' staf perlu diperiksa'],
            ['Izin/Sakit · Alpa tercatat', data.totals.leave + ' · ' + data.totals.absent, 'Dua status berbeda'],
          ].map(([title, number, subtitle]) => <div key={title} className={card + ' min-w-0 p-3 sm:p-4'}><dt className={muted}>{title}</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{number}</dd><dd className={muted + ' mt-1 text-xs'}>{subtitle}</dd></div>)}
        </dl>
        <div className={card}>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-700">
            <div><h4 className="font-semibold">Ringkasan per staf</h4><p className={muted}>Belum tercatat bukan berarti alpa. Buka tanggalnya untuk memeriksa.</p></div>
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} /> Hanya yang perlu diperiksa</label>
          </div>
          <div className="overflow-x-auto" tabIndex={0} aria-label="Tabel ringkasan presensi per staf">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800"><tr>
                {['Staf', 'Hari kerja', 'Hadir', '% Hadir', 'Izin/Sakit', 'Alpa tercatat', 'Belum tercatat', 'Rincian'].map(h =>
                  <th key={h} className="px-3 py-2" scope="col">{h}</th>)}
              </tr></thead>
              <tbody>{rows.map(row => <tr key={row.id} className="border-t border-slate-200 dark:border-slate-700">
                <th scope="row" className="px-3 py-2">{row.name}<span className={muted + ' block text-xs font-normal'}>{row.position}</span></th>
                {[data.days.length, row.present, formatPct(row.present, data.days.length), row.leave, row.absent, row.missing].map((v, i) =>
                  <td key={i} className={'px-3 py-2 tabular-nums ' + (i === 5 && row.missing ? 'font-bold text-amber-800 dark:text-amber-300' : '')}>{v}</td>)}
                <td className="px-3 py-2"><button className="font-semibold text-emerald-800 underline dark:text-emerald-300" type="button" aria-expanded={detail?.id === row.id} aria-label={'Tanggal presensi ' + row.name}
                  onClick={() => setSelectedStaff(detail?.id === row.id ? '' : row.id)}>{detail?.id === row.id ? 'Tutup' : 'Lihat tanggal'}</button></td>
              </tr>)}
              {!rows.length && <tr><td className="p-4" colSpan={8}>Tidak ada presensi tanpa catatan dalam pilihan ini.</td></tr>}</tbody>
            </table>
          </div>
        </div>
        {detail && <section className={card + ' p-4'} aria-label={'Detail presensi ' + detail.name}>
          <h4 className="font-semibold">Rincian tanggal: {detail.name}</h4>
          <ul className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
            {detail.days.map(d => <li key={d.date} className="rounded-lg border border-slate-200 p-2 text-sm dark:border-slate-700">
              <time className="block font-semibold" dateTime={d.date}>{label.format(new Date(d.date + 'T00:00:00Z'))}</time>
              <span className={d.status === 'BELUM_TERCATAT' ? 'text-amber-800 dark:text-amber-300' : muted}>{statuses[d.status]}{d.time && ' · ' + d.time + ' WIB'}</span>
            </li>)}
          </ul>
        </section>}
      </>}
    </section>
  );
}
