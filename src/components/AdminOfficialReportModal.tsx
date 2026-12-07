import React, { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { toast } from 'sonner';
import { useHRIS } from '../context/HRISContext';
import { getCurrentIndonesianPeriod, parsePeriodPrefix } from '../utils/formatters';
import type { TeachingReport } from '../lib/monthly-teaching-report';
import { buildFoundationReport, foundationPercent } from '../lib/foundation-report';
import { canIncludeDashboardCharts, type DashboardChartSnapshot } from '../lib/dashboard-chart-print';
import { staffAttendanceReport } from '../lib/staff-attendance-report';
import {
  buildOfficialReport, monthlyOnly, needsTeaching, reportRange, reportTitles, schoolName, signatoryRoles,
  type AdminReportType, type RangePreset, type ReportRange, type ReportUnit,
} from '../lib/admin-official-report';

export type { AdminReportType } from '../lib/admin-official-report';

type Props = { initialType?: AdminReportType; initialUnit?: string; dashboardCharts?: DashboardChartSnapshot; dashboardPreview?: React.ReactNode; onClose: () => void };

const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-emerald-700';
const labels = { FULL_MONTH: 'Satu bulan penuh', PEKAN_1: 'Pekan I (1–7)', PEKAN_2: 'Pekan II (8–14)', PEKAN_3: 'Pekan III (15–21)', PEKAN_4: 'Pekan IV (22–akhir bulan)', CUSTOM: 'Pilih tanggal' };

export function AdminOfficialReportModal({ initialType = 'foundation_summary', initialUnit = 'ALL', dashboardCharts, dashboardPreview, onClose }: Props) {
  const { teachers, schedules, attendances, dashboardDataError, badalAssignments, selectedPeriod, calculateAllPayroll, payrollSummary, isLoading } = useHRIS();
  const [type, setType] = useState(initialType);
  const [unit, setUnit] = useState<ReportUnit>(initialUnit === 'SMP' || initialUnit === 'MA' || initialUnit === 'PESANTREN' ? initialUnit : 'ALL');
  const [preset, setPreset] = useState<RangePreset>('FULL_MONTH');
  const [customDate, setCustomDate] = useState<{ month: string; range: ReportRange }>();
  const [number, setNumber] = useState('');
  const [signatures, setSignatures] = useState(true);
  const [includeDashboard, setIncludeDashboard] = useState(true);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [request, setRequest] = useState(0);
  const [downloading, setDownloading] = useState(false);

  const selectedMonth = parsePeriodPrefix(selectedPeriod);
  const month = reportRange(selectedMonth, 'FULL_MONTH') ? selectedMonth : parsePeriodPrefix(getCurrentIndonesianPeriod());
  const full = reportRange(month, 'FULL_MONTH')!;
  const custom = customDate?.month === month ? customDate.range : full;
  const foundation = type === 'foundation_summary';
  const fullMonthOnly = foundation || monthlyOnly(type);
  const activePreset = fullMonthOnly ? 'FULL_MONTH' : preset;
  const range = reportRange(month, activePreset, custom);
  const requiresTeaching = needsTeaching(type);
  const params = new URLSearchParams({ month, unit, includeLegacy: String(!foundation || !verifiedOnly) });
  if (foundation) params.set('scheduleMetrics', 'true');
  const query = params.toString();
  const loadKey = `${query}/${request}`;
  const [source, setSource] = useState<{ key: string; data?: TeachingReport; error?: string }>();
  const teaching = source?.key === loadKey ? source.data : undefined;
  const failure = requiresTeaching && source?.key === loadKey ? source.error : undefined;

  useEffect(() => {
    if (!requiresTeaching) return;
    const controller = new AbortController();
    fetch(`/api/reports/teaching?${query}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 401 ? 'Sesi berakhir. Silakan masuk kembali.' :
          response.status === 403 ? 'Akses data KBM khusus administrator.' : 'Data KBM gagal dimuat.');
        const data: TeachingReport = await response.json();
        if (!Array.isArray(data?.entries) || (foundation && (!Array.isArray(data.compliance?.slots) || !data.compliance?.totals || !data.compliance?.asOfDate))) {
          throw new Error('Format data KBM tidak valid.');
        }
        if (!controller.signal.aborted) setSource({ key: loadKey, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setSource({ key: loadKey, error: error instanceof Error ? error.message : 'Data KBM gagal dimuat.' });
      });
    return () => controller.abort();
  }, [requiresTeaching, foundation, query, loadKey]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose]);

  const payrollReady = payrollSummary?.period === selectedPeriod && Array.isArray(payrollSummary.items);
  const canUsePayroll = payrollReady && !!range && range.start === full.start && range.end === full.end &&
    (type === 'executive_summary' || monthlyOnly(type));
  const payroll = useMemo(() => canUsePayroll ? calculateAllPayroll(selectedPeriod, unit).items : [],
    [canUsePayroll, calculateAllPayroll, selectedPeriod, unit]);
  const cutoff = teaching?.compliance?.asOfDate;
  const staff = useMemo(() => foundation && unit === 'ALL' && cutoff && !dashboardDataError ?
    staffAttendanceReport(teachers, attendances, month, cutoff).totals : undefined,
  [foundation, unit, cutoff, dashboardDataError, teachers, attendances, month]);
  const canUseDashboard = foundation && !dashboardDataError && canIncludeDashboardCharts(dashboardCharts, month, unit, verifiedOnly);
  const useDashboard = includeDashboard && canUseDashboard;
  const report = range && !isLoading && (!requiresTeaching || teaching) && (!monthlyOnly(type) || payrollReady) ?
    (type === 'foundation_summary' ? (teaching?.compliance ? buildFoundationReport({ month, unit, verifiedOnly, compliance: teaching.compliance, staff }) : null) :
      buildOfficialReport({ type, range, month, unit, teaching: teaching?.entries ?? [], badal: badalAssignments, schedules, teachers, payroll })) : null;
  const issuedOn = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(new Date());

  async function download() {
    if (!report || downloading) return;
    setDownloading(true);
    try {
      const { createOfficialPdf } = await import('../lib/admin-official-pdf');
      const charts = useDashboard ? dashboardCharts : undefined;
      const printable = charts ? { ...report, chart: undefined } : report;
      await createOfficialPdf(printable, { number, issuedOn, signatures, dashboardCharts: charts }).save(report.filename, { returnPromise: true });
      toast.success('PDF berhasil dibuat.');
    } catch {
      toast.error('PDF gagal dibuat. Coba unduh lagi.');
    } finally {
      setDownloading(false);
    }
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-2 sm:p-5"
    onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="admin-report-title"
      className="flex max-h-[95dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white text-slate-900 shadow-2xl">
      <header className="flex items-center justify-between gap-4 bg-slate-900 px-4 py-4 text-white sm:px-6">
        <div><h2 id="admin-report-title" className="font-semibold">Cetak laporan Admin</h2>
          <p className="text-xs text-slate-300">HRIS Baitul Qur’an Al-Ikhwan · {selectedPeriod}</p></div>
        <button type="button" onClick={onClose} aria-label="Tutup laporan" className="rounded-md p-2 hover:bg-slate-800"><X size={20} /></button>
      </header>
      <div className="overflow-y-auto">
        <div className="grid gap-3 border-b border-slate-200 bg-slate-50 px-4 py-4 sm:grid-cols-3 sm:px-6">
          <label className="space-y-1 text-xs font-semibold">Jenis laporan
            <select autoFocus aria-label="Jenis laporan" className={control} value={type} onChange={e => setType(e.target.value as AdminReportType)}>
              {Object.entries(reportTitles).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select></label>
          <label className="space-y-1 text-xs font-semibold">Unit
            <select aria-label="Unit" className={control} value={unit} onChange={e => setUnit(e.target.value as ReportUnit)}>
              <option value="ALL">Semua unit</option><option value="SMP">SMP</option><option value="MA">MA</option><option value="PESANTREN">Pesantren</option>
            </select></label>
          <label className="space-y-1 text-xs font-semibold">Rentang laporan
            <select aria-label="Rentang laporan" className={control} value={activePreset} disabled={fullMonthOnly} onChange={e => setPreset(e.target.value as RangePreset)}>
              {Object.entries(labels).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select></label>
          {activePreset === 'CUSTOM' && <div className="grid grid-cols-2 gap-3 sm:col-span-2">
            {(['start', 'end'] as const).map(key => <label key={key} className="space-y-1 text-xs font-semibold">
              {key === 'start' ? 'Tanggal awal' : 'Tanggal akhir'}
              <input type="date" className={control} min={full.start} max={full.end} value={custom[key]}
                onChange={e => setCustomDate({ month, range: { ...custom, [key]: e.target.value } })} />
            </label>)}
          </div>}
          {foundation && <label className="space-y-1 text-xs font-semibold">Sumber catatan KBM
            <select aria-label="Sumber catatan KBM" className={control} value={verifiedOnly ? 'verified' : 'all'} onChange={e => setVerifiedOnly(e.target.value === 'verified')}>
              <option value="all">Semua catatan</option><option value="verified">Terverifikasi saja</option>
            </select>
          </label>}
          {foundation && dashboardCharts && <div className="sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={useDashboard} disabled={!canUseDashboard}
              onChange={e => setIncludeDashboard(e.target.checked)} /> Sertakan grafik dari Dashboard Admin</label>
            <p className="mt-1 text-xs text-slate-600">{canUseDashboard ?
              `${dashboardCharts.scopeLabel} · ${dashboardCharts.grouping === 'day' ? 'Harian' : 'Pekanan'}. Tren, presensi, dan jurnal KBM, tanpa data gaji atau catatan pribadi.` :
              'Untuk mencetak grafik dashboard, samakan bulan dan unit dengan dashboard serta pilih Semua catatan.'}</p>
          </div>}
          {monthlyOnly(type) && <p className="text-xs text-slate-600 sm:col-span-3">Penggajian dan potongan hanya tersedia untuk bulan penuh.</p>}
          <details className="sm:col-span-3">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">Opsi dokumen</summary>
            <div className="mt-3 flex flex-wrap items-end gap-4">
              <label className="space-y-1 text-xs font-semibold">Nomor dokumen (opsional)
                <input className={control} maxLength={80} value={number} placeholder="Diisi jika sudah ditetapkan"
                  onChange={e => setNumber(e.target.value)} /></label>
              <label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" checked={signatures}
                onChange={e => setSignatures(e.target.checked)} />Tampilkan kolom tanda tangan</label>
            </div>
          </details>
        </div>
        <div className="px-4 py-5 sm:px-6" aria-live="polite">
          {!range ? <p role="alert" className="text-sm text-red-700">Pilih tanggal awal dan akhir yang valid dalam {selectedPeriod}.</p> :
            failure ? <p role="alert" className="text-sm text-red-700">{failure} <button type="button" className="ml-2 underline" onClick={() => setRequest(n => n + 1)}>Muat ulang</button></p> :
            !isLoading && monthlyOnly(type) && !payrollReady ? <p role="alert" className="text-sm text-red-700">Rekap penggajian untuk periode ini belum tersedia. Muat ulang data HRIS lalu coba lagi.</p> :
            !report ? <p className="text-sm text-slate-600">Memuat data laporan…</p> :
              <article>
                <header className="mb-5 border-b border-emerald-900/25 pb-4">
                  <p className="text-sm font-semibold text-emerald-800">{schoolName}</p>
                  <h3 className="my-2 text-xl font-bold">{report.title}</h3>
                  <p className="text-sm text-slate-700">Periode: {report.rangeLabel} · Unit: {report.unit}</p>
                  {report.detail && <p className="mt-1 text-sm text-slate-700">{report.detail}</p>}
                  {number.trim() && <p className="mt-1 text-sm text-slate-700">Nomor dokumen: {number.trim()}</p>}
                </header>
                {report.chart && !useDashboard && <figure className="mb-5 rounded-md border border-slate-200 p-3" aria-labelledby="foundation-chart-title">
                  <figcaption id="foundation-chart-title" className="mb-2 text-sm font-semibold text-emerald-900">{report.chart.title}</figcaption>
                  <ul className="space-y-2 text-xs">
                    {report.chart.rows.map(row => <li key={row.label} className="border-t border-slate-100 pt-2">
                      <span className="font-semibold">{row.label}</span>
                      {row.reason ? <span className="ml-2 text-slate-600">{row.reason}</span> : row.rates.map((rate, index) => {
                        const series = report.chart?.series[index];
                        if (rate === null || !series) return null;
                        return <div key={series.label} className="mt-1 grid grid-cols-[minmax(6rem,auto)_1fr_3.25rem] items-center gap-2">
                          <span>{series.label}</span>
                          <span aria-hidden="true" className="h-2 rounded bg-slate-100"><span className="block h-full rounded" style={{ width: `${rate * 100}%`, backgroundColor: `rgb(${series.color.join(',')})` }} /></span>
                          <span className="text-right tabular-nums">{foundationPercent(rate)}</span>
                        </div>;
                      })}
                    </li>)}
                  </ul>
                </figure>}
                {report.tables.map(table => <section key={table.title} className="mb-5">
                  <h4 className="mb-2 text-sm font-semibold text-emerald-900">{table.title}</h4>
                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-emerald-900 text-white"><tr>{table.head.map((value, i) =>
                        <th scope="col" key={i} className={`px-3 py-2 ${table.numeric?.includes(i) ? 'text-right' : ''}`}>{value}</th>)}</tr></thead>
                      <tbody>{table.rows.length ? table.rows.slice(0, 25).map((row, i) => <tr key={i} className="border-t border-slate-200 even:bg-slate-50">
                        {row.map((cell, j) => <td key={j} className={`break-words px-3 py-2 align-top ${table.numeric?.includes(j) ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>{cell}</td>)}
                      </tr>) : <tr><td colSpan={table.head.length} className="p-3 text-slate-600">Tidak ada data untuk pilihan ini.</td></tr>}</tbody>
                    </table>
                  </div>
                  {table.rows.length > 25 && <p className="mt-2 text-xs text-slate-600">Pratinjau 25 dari {table.rows.length} baris. Semua baris disertakan di PDF.</p>}
                </section>)}
                {useDashboard && <section className="mb-5" aria-label="Pratinjau grafik Dashboard Admin">
                  <h4 className="mb-1 text-base font-semibold text-emerald-900">Grafik dari Dashboard Admin</h4>
                  <p className="mb-3 text-xs text-slate-600">Dicetak pada halaman lampiran. Angka grafik adalah catatan yang tersimpan, bukan penyebut jadwal wajib pada tabel ringkasan.</p>
                  <div className="grid gap-3 lg:grid-cols-2">{dashboardPreview}</div>
                </section>}
                <aside className="rounded-md bg-slate-50 p-3 text-xs text-slate-700">
                  <p className="mb-1 font-semibold">Catatan pembacaan</p>
                  <ul className="list-disc space-y-1 pl-4">{report.notes.map(note => <li key={note}>{note}</li>)}</ul>
                </aside>
                {signatures && <div className="mt-5 text-xs text-slate-700">
                  <p>Jakarta, {issuedOn}</p><div className="mt-2 grid grid-cols-3 gap-3 text-center">
                    {signatoryRoles.map(role => <p key={role} className="border-b border-slate-400 pb-10 font-medium">{role}</p>)}
                  </div>
                </div>}
              </article>}
        </div>
      </div>
      <footer className="flex items-center justify-end gap-3 border-t border-slate-200 px-4 py-3 sm:px-6">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Tutup</button>
        <button type="button" onClick={download} disabled={!report || downloading}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
          <Download size={17} />{downloading ? 'Membuat PDF…' : 'Unduh PDF'}
        </button>
      </footer>
    </section>
  </div>;
}
