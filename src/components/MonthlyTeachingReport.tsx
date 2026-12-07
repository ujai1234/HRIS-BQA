import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, FileSpreadsheet, LoaderCircle, Search } from 'lucide-react';
import { useHRIS } from '../context/HRISContext';
import { parsePeriodPrefix } from '../utils/formatters';
import {
  downloadTeachingWorkbook, reportMonthLabel, teachingStatusLabel, unitLabel,
  type TeachingReport,
} from '../lib/monthly-teaching-report';

import { ACADEMIC_UNITS } from '../utils/teachingActivity';
import { complianceColumns, complianceNotes, complianceRatio, complianceValues, type ComplianceTotals } from '../lib/teaching-schedule-compliance';

const field = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100';
const panel = 'overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900';
const th = 'px-4 py-3 text-xs font-semibold whitespace-nowrap';
const td = 'px-4 py-3 align-top';
const secondary = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:hover:bg-slate-800';
const pageSize = 20;
const number = new Intl.NumberFormat('id-ID');
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });

function MetricCells({ row }: { row: ComplianceTotals }) {
  return <>{complianceValues(row).map((value, index) => (
    <td key={complianceColumns[index].label} className={td + ' text-right tabular-nums'}>
      {value === null ? '—' : 'percent' in complianceColumns[index] ? percent.format(value) : number.format(value)}
    </td>
  ))}</>;
}
const formattedDay = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function dateLabel(date: string) {
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isNaN(parsed.getTime()) ? date : formattedDay.format(parsed);
}

export function MonthlyTeachingReport() {
  const { selectedPeriod, setSelectedPeriod } = useHRIS();
  const month = parsePeriodPrefix(selectedPeriod);
  const [unit, setUnit] = useState('ALL');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [view, setView] = useState<'summary' | 'detail'>('summary');
  const [search, setSearch] = useState('');
  const [pageState, setPageState] = useState({ scope: '', page: 1 });
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const query = new URLSearchParams({ month, unit, includeLegacy: String(!verifiedOnly), scheduleMetrics: 'true' }).toString();
  const requestKey = `${query}:${attempt}`;
  const [result, setResult] = useState<{ key: string; report?: TeachingReport; error?: string } | null>(null);
  const current = result?.key === requestKey ? result : null;
  const report = current?.report;

  useEffect(() => {
    const request = new AbortController();
    fetch('/api/reports/teaching?' + query, { signal: request.signal })
      .then(async response => {
        const body = await response.json().catch(() => null);
        if (response.status === 401) throw new Error('Sesi telah berakhir. Masuk kembali untuk membuka laporan.');
        if (!response.ok || !Array.isArray(body?.entries) || !body?.compliance) throw new Error(body?.error || 'Laporan gagal dimuat.');
        return body as TeachingReport;
      })
      .then(data => { if (!request.signal.aborted) setResult({ key: requestKey, report: data }); })
      .catch(err => { if (!request.signal.aborted) setResult({ key: requestKey, error: err instanceof Error ? err.message : 'Laporan gagal dimuat.' }); });
    return () => request.abort();
  }, [query, requestKey]);

  const compliance = report?.compliance;
  const canExport = !!report && (!!report.entries.length || !!compliance?.rows.length);
  const normalized = search.trim().toLocaleLowerCase('id-ID');
  const matching = useMemo(() => (report?.entries ?? []).filter(row =>
    !normalized || [row.teacherName ?? row.teacherId, row.subject, row.className, unitLabel(row.unit), row.date, row.topic ?? '']
      .some(value => String(value ?? '').toLocaleLowerCase('id-ID').includes(normalized))), [normalized, report]);
  const detailScope = `${requestKey}:${normalized}`;
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const page = Math.min(pageCount, pageState.scope === detailScope ? pageState.page : 1);
  const start = (page - 1) * pageSize;
  const rows = matching.slice(start, start + pageSize);

  async function exportReport() {
    if (!report || !canExport || exporting) return;
    setExportError('');
    setExporting(true);
    try {
      await new Promise<void>(resolve => window.setTimeout(resolve, 0));
      downloadTeachingWorkbook(report, { month, unit, verifiedOnly });
    } catch {
      setExportError('Excel gagal dibuat. Coba unduh lagi.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <section aria-labelledby="kbm-heading" className="space-y-5 text-slate-900 dark:text-slate-100">
      <header className={panel + ' flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6'}>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Administrasi akademik</p>
          <h2 id="kbm-heading" className="text-2xl font-bold tracking-tight">Laporan KBM Bulanan</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Rekap presensi mengajar dan jurnal pembelajaran per guru dan unit.</p>
        </div>
        <button type="button" disabled={exporting || !canExport} onClick={() => void exportReport()}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-50">
          {exporting ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <FileSpreadsheet aria-hidden="true" className="size-4" />}
          {exporting ? 'Menyiapkan Excel…' : 'Unduh Excel'}
        </button>
      </header>
      {exportError && <p role="alert" className="rounded-lg border border-red-200 p-3 text-sm text-red-700 dark:border-red-800 dark:text-red-300">{exportError}</p>}

      <div className={panel + ' space-y-4 p-4 sm:p-5'}>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="grid gap-1.5 text-sm font-semibold">Bulan laporan
            <input type="month" aria-label="Bulan laporan" className={field} value={month} onChange={event => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) setSelectedPeriod(reportMonthLabel(event.target.value));
            }} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Unit
            <select aria-label="Unit" className={field} value={unit} onChange={event => setUnit(event.target.value)}>
              {['ALL', ...ACADEMIC_UNITS].map(value => <option key={value} value={value}>{unitLabel(value)}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Sumber catatan
            <select aria-label="Sumber catatan" className={field} value={verifiedOnly ? 'verified' : 'all'} onChange={event => setVerifiedOnly(event.target.value === 'verified')}>
              <option value="all">Semua catatan</option><option value="verified">Terverifikasi saja</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-200 pt-3 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
          <CalendarDays aria-hidden="true" className="size-4" />
          <span className="font-semibold">{reportMonthLabel(month)}</span><span aria-hidden="true">·</span>
          <span>{unitLabel(unit)}</span><span aria-hidden="true">·</span><span>{verifiedOnly ? 'Terverifikasi saja' : 'Semua catatan'}</span>
        </div>
      </div>

      {!current && <div role="status" className={panel + ' p-5 text-sm text-slate-600 dark:text-slate-300'}>Memuat laporan…</div>}
      {current?.error && <div role="alert" className={panel + ' flex flex-wrap items-center justify-between gap-3 p-5 text-sm'}>
        <span className="text-red-700 dark:text-red-300">{current.error}</span>
        <button className={secondary} type="button" onClick={() => setAttempt(value => value + 1)}>Coba lagi</button>
      </div>}

      {report && compliance && <>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {([
            ['Guru terjadwal', compliance.rows.length],
            ['Sesi dari jadwal', compliance.totals.expected],
            ['Tidak presensi', compliance.totals.missingAttendance, true],
            ['Tidak isi jurnal', compliance.totals.missingJournals, true],
          ] as const).map(([label, value, showRate]) => <div key={label} className={panel + ' p-4'}>
            <dt className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{number.format(value)}</dd>
            {showRate && !compliance.totals.partialSchedule && compliance.totals.expected > 0 && (
              <dd className="mt-1 text-xs text-slate-600 dark:text-slate-300">{percent.format(complianceRatio(value, compliance.totals.expected)!)} dari {number.format(compliance.totals.expected)} sesi</dd>
            )}
          </div>)}
        </dl>
        <p className="text-xs text-slate-600 dark:text-slate-300">Satu baris Jadwal Pelajaran dihitung sekali setiap tanggal yang sesuai. Contoh: satu slot setiap Senin menjadi lima sesi jika ada lima Senin dalam bulan itu. Dua JP dalam satu slot tetap satu sesi. Staf Umum tidak dihitung.</p>
        {compliance.totals.partialSchedule && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          Ada catatan di luar hari jadwal saat ini. Catatan tetap tampil, tetapi persentase guru terdampak dan total dikosongkan karena jadwal lama tidak lengkap.
        </p>}
        <details className={panel + ' px-4 py-3 text-sm text-slate-600 dark:text-slate-300'}>
          <summary className="cursor-pointer font-semibold">Cara membaca angka</summary>
          {unit === 'ALL' && compliance.slots.length > 0 && (
            <p className="mt-2">Sesi yang dihitung per unit: {ACADEMIC_UNITS.map(u => unitLabel(u) + ' ' + number.format(compliance.slots.filter(slot => slot.unit === u).length)).join(' · ')}.</p>
          )}
          <p className="mt-2">Untuk memeriksa sumber angka per tanggal dan kelas, unduh Excel dan buka tab <strong>Rincian Jadwal</strong>.</p>
          <p className="mt-2">Data dihitung sampai {dateLabel(compliance.asOfDate)}, {compliance.asOfTime} WIB. Sesi yang belum selesai tidak dihitung.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">{complianceNotes.map(note => <li key={note}>{note}</li>)}</ul>
          <p className="mt-2">¹ Bagian dari Tidak presensi. ² Bagian dari Presensi tercatat.</p>
        </details>
        {(report.legacyAttendance > 0 || report.legacyJournals > 0) && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p><strong>Atribusi belum lengkap:</strong> {number.format(report.legacyAttendance)} catatan presensi dan {number.format(report.legacyJournals)} jurnal pada bulan dan unit ini.
              {verifiedOnly ? ' Komponen yang belum terverifikasi tidak masuk ke total.' : ' Sumbernya ditandai pada rincian dan berkas Excel.'}</p>
          </div>
        )}
        <div className={panel}>
          <div role="group" aria-label="Tampilan laporan" className="flex flex-wrap gap-2 border-b border-slate-200 p-4 dark:border-slate-700">
            {(['summary', 'detail'] as const).map(tab => <button key={tab} type="button" aria-pressed={view === tab}
              onClick={() => setView(tab)}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${view === tab ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
              {tab === 'summary' ? 'Ringkasan per guru' : 'Rincian presensi dan jurnal'}
            </button>)}
          </div>

          {view === 'summary' ? <div tabIndex={0} aria-label="Tabel ringkasan per guru" className="overflow-x-auto">
            {!compliance.rows.length ? <p role="status" className="p-4 text-sm">
              {compliance.beforeReportingStart ? 'Rekap berbasis jadwal tersedia mulai Oktober 2026.' : 'Belum ada sesi terjadwal yang selesai pada bulan dan unit ini.'}
            </p> : <table className="w-full text-left text-sm">
              <caption className="sr-only">Ringkasan presensi dan jurnal per guru berdasarkan jadwal</caption>
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-200">
                <tr><th scope="col" className={th + ' sticky left-0 z-10 bg-slate-50 dark:bg-slate-800'}>Nama guru</th>
                  <th scope="col" className={th}>Unit jadwal</th>
                  {complianceColumns.map(col => <th scope="col" key={col.label} className={th + ' text-right whitespace-normal min-w-24'}>{col.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">{compliance.rows.map(row => <tr key={row.teacherId} className="hover:bg-slate-50 dark:hover:bg-slate-800">
                <th scope="row" className={td + ' sticky left-0 z-10 min-w-36 bg-white font-medium dark:bg-slate-900'}>{row.teacher}{row.partialSchedule && <span className="mt-1 block text-xs text-amber-800 dark:text-amber-300">Jadwal historis tidak lengkap</span>}</th>
                <td className={td + ' min-w-28'}>{row.units.map(unitLabel).join(', ')}</td>
                <MetricCells row={row} />
              </tr>)}</tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-700 dark:bg-slate-800">
                <tr><th scope="row" colSpan={2} className={td}>Total</th><MetricCells row={compliance.totals} /></tr>
              </tfoot>
            </table>}
          </div> : <>
            <div className="space-y-2 p-4">
              <label htmlFor="kbm-search" className="text-sm font-semibold">Cari di rincian</label>
              <div className="relative max-w-md"><Search aria-hidden="true" className="absolute inset-y-0 left-3 my-auto size-4 text-slate-500" />
                <input id="kbm-search" type="search" className={field + ' pl-9'} value={search} onChange={event => setSearch(event.target.value)}
                  placeholder="Guru, kelas, mata pelajaran, atau materi" /></div>
              <p className="text-xs text-slate-600 dark:text-slate-300">Rincian ini menampilkan catatan yang tersimpan. Excel juga memuat rincian sesi terjadwal, termasuk yang belum memiliki catatan.</p>
            </div>
            {rows.length === 0 ? <p role="status" className="p-4 text-sm">Tidak ada catatan yang cocok dengan pencarian.</p> : <div tabIndex={0} aria-label="Tabel rincian presensi dan jurnal" className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-left text-sm">
                <caption className="sr-only">Rincian presensi dan jurnal</caption>
                <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-200"><tr>
                  <th scope="col" className={th}>Tanggal / Jam masuk</th><th scope="col" className={th}>Guru / Unit</th><th scope="col" className={th}>Kelas / Mata pelajaran</th>
                  <th scope="col" className={th}>Presensi</th><th scope="col" className={th}>Jurnal</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">{rows.map(row => <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800">
                  <td className={td}><strong>{dateLabel(row.date)}</strong><span className="block text-slate-600 dark:text-slate-300">{row.clockInTime ?? '—'}</span></td>
                  <td className={td}><strong>{row.teacherName ?? row.teacherId}</strong><span className="block text-slate-600 dark:text-slate-300">{unitLabel(row.unit)}{row.isBadal ? ' · Badal' : ''}</span></td>
                  <td className={td}><strong>{row.className}</strong><span className="block text-slate-600 dark:text-slate-300">{row.subject}</span></td>
                  <td className={td}>{teachingStatusLabel(row.status)}
                    <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">{row.attendanceVerified ? 'Terverifikasi' : 'Atribusi belum lengkap'} · {row.attendanceCounted ? 'Dihitung' : 'Tidak dihitung'}</span></td>
                  <td className={td}>{row.journalId ? <details className="space-y-1">
                    <summary className="cursor-pointer font-medium text-emerald-800 dark:text-emerald-300">{row.topic || 'Lihat jurnal'}</summary>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{row.journalVerified ? 'Terverifikasi' : 'Atribusi belum lengkap'} · {row.journalCounted ? 'Dihitung' : 'Tidak dihitung'}</p>
                    {row.learningObjectives && <p><strong>Tujuan:</strong> {row.learningObjectives}</p>}
                    {row.classNotes && <p><strong>Catatan:</strong> {row.classNotes}</p>}
                    {row.assignmentGiven && <p><strong>Tugas:</strong> {row.assignmentGiven}</p>}
                  </details> : <span className="text-slate-600 dark:text-slate-300">{verifiedOnly ? 'Tidak ada jurnal terverifikasi' : 'Belum ada jurnal'}</span>}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            {matching.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4 text-sm dark:border-slate-700">
              <p aria-live="polite">{number.format(start + 1)}–{number.format(start + rows.length)} dari {number.format(matching.length)} catatan</p>
              {pageCount > 1 && <div className="flex items-center gap-2">
                <button type="button" aria-label="Halaman sebelumnya" className={secondary} disabled={page === 1} onClick={() => setPageState({ scope: detailScope, page: page - 1 })}><ChevronLeft aria-hidden="true" className="size-4" /></button>
                <span className="tabular-nums">{page} / {pageCount}</span>
                <button type="button" aria-label="Halaman berikutnya" className={secondary} disabled={page === pageCount} onClick={() => setPageState({ scope: detailScope, page: page + 1 })}><ChevronRight aria-hidden="true" className="size-4" /></button>
              </div>}
            </div>}
          </>}
        </div>
      </>}
    </section>
  );
}
