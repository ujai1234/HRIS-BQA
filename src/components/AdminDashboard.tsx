import { useChartReveal } from './useChartReveal';
import { DashboardBanner } from './DashboardBanner';
import { BookOpen, ChevronRight, Receipt, Users } from 'lucide-react';
import React, { useId, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useHRIS } from '../context/HRISContext';
import type { AttendanceRecord } from '../types';
import { buildAdminDashboard, dashboardUnits, hasDashboardPresence, percent, unitLabel, type DashboardGrouping, type DashboardUnit } from '../lib/admin-dashboard-data';
import type { DashboardChartModel, DashboardChartSnapshot } from '../lib/dashboard-chart-print';
import { formatRupiah, formatIndonesianDate, parsePeriodPrefix } from '../utils/formatters';
import { AdminOfficialReportModal } from './AdminOfficialReportModal';
import { isAcademicSchedule } from '../utils/teachingActivity';
import { StaffAttendanceReport } from './StaffAttendanceReport';
import { DashboardMetricTile, DashboardRecordDonut } from './DashboardVisuals';
import { DepthBar, KbmTrendChart, kbmTrendSeries } from './KbmTrendChart';
import { TeacherNotes } from './TeacherNotes';

const card = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900';
const muted = 'text-sm text-slate-600 dark:text-slate-300';
const link = 'rounded-lg px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-200 dark:hover:bg-slate-800';
const colors = ['#0d9488', '#d97706', '#6366f1', '#64748b', '#e11d48'];
type Series = { key: string; label: string; color: string };
const presenceSeries: Series[] = [
  { key: 'onTime', label: 'Tepat waktu', color: colors[0] },
  { key: 'late', label: 'Terlambat', color: colors[1] },
  { key: 'substitute', label: 'Hadir sebagai Badal', color: colors[2] },
  { key: 'excused', label: 'Izin / sakit', color: colors[3] },
  { key: 'absent', label: 'Alpa tercatat', color: colors[4] },
];
const journalSeries: Series[] = [
  { key: 'journals', label: 'Jurnal terisi', color: colors[0] },
  { key: 'journalPending', label: 'Presensi ada, jurnal kosong', color: colors[1] },
];
const payrollSeries: Series[] = [
  { key: 'base', label: 'Gaji pokok', color: colors[0] },
  { key: 'honor', label: 'Honor mengajar', color: colors[2] },
  { key: 'transport', label: 'Transport', color: colors[1] },
  { key: 'other', label: 'Tunjangan makan / Tahfidz', color: colors[3] },
];

function ChartPanel({ title, takeaway, note, rows, series, kind, dark, rupiah = false }: DashboardChartModel & { dark: boolean; rupiah?: boolean }) {
  const [showTable, setShowTable] = useState(false);
  const gradient = useId();
  const bars = useChartReveal<HTMLDivElement>(kind !== "line" && rows.length > 0);
  const hasData = rows.some(row => series.some(s => Number(row[s.key]) > 0));
  const format = (value: number) => rupiah ? formatRupiah(value) : value.toLocaleString('id-ID');
  return (
    <section className={card + ' h-full'} aria-label={title}>
      <h2 className="font-bold">{title}</h2>
      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{takeaway}</p>
      {kind === "line" ? <KbmTrendChart chart={{ title, takeaway, note, rows, series, kind }} /> : hasData ? (
        <>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            {series.map(s => <li key={s.key} className="flex items-center gap-1.5"><i aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</li>)}
          </ul>
          <div ref={bars} className="hris-bars mt-3 h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={rows} margin={{ top: 6, left: 0, right: 7, bottom: 4 }}>
                <defs>{series.map(s=><linearGradient id={`${gradient}-${s.key}`} key={s.key} x1="0" y1="0" x2="0" y2="100%">
                  <stop offset="0%" stopColor={s.color}/><stop offset="100%" stopColor={s.color} stopOpacity=".88"/>
                </linearGradient>)}</defs>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke={dark ? '#334155' : '#e2e8f0'} />
                <XAxis dataKey="label" minTickGap={12} fontSize={11} tick={{ fill: dark ? '#cbd5e1' : '#475569' }} />
                <YAxis width={rupiah ? 59 : 35} allowDecimals={rupiah} fontSize={11} tick={{ fill: dark ? '#cbd5e1' : '#475569' }} tickFormatter={rupiah ? value => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value) : undefined} />
                <Tooltip formatter={(value, name) => [format(Number(value)), name]} cursor={{ fill: dark ? '#1e293b' : '#f1f5f9' }}
                  contentStyle={{ borderRadius: 8, background: dark ? '#0f172a' : '#fff', color: dark ? '#fff' : '#0f172a' }} />
                {series.map(s => <Bar key={s.key + JSON.stringify(rows.map(row => row[s.key]))} dataKey={s.key} name={s.label} stackId="totals" fill={`url(#${gradient}-${s.key})`} shape={<DepthBar />} maxBarSize={42} isAnimationActive={false} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="pb-1 text-center text-[11px] text-slate-600 dark:text-slate-300">{rupiah ? 'Unit · Rupiah' : 'Tanggal (WIB) · Sesi'}</p>
          <button type="button" className="cursor-pointer text-xs font-semibold text-sky-800 underline underline-offset-4 dark:text-sky-300" aria-expanded={showTable} onClick={() => setShowTable(!showTable)}> {showTable ? 'Sembunyikan angka' : 'Lihat angka grafik'} </button>
          {showTable && <div className="overflow-x-auto"><table className="w-full text-left text-xs">
            <caption className="sr-only">{title}</caption>
            <thead><tr className="border-b border-slate-300 dark:border-slate-700"><th scope="col" className="p-2">{rupiah ? 'Unit' : 'Tanggal'}</th>{series.map(s => <th key={s.key} scope="col" className="p-2 text-right">{s.label}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.label} className="border-b border-slate-200 dark:border-slate-800"><th scope="row" className="p-2">{row.label}</th>{series.map(s => <td key={s.key} className="p-2 text-right tabular-nums">{format(Number(row[s.key]))}</td>)}</tr>)}</tbody>
          </table></div>}
        </>
      ) : <p className="mt-4 text-sm text-slate-600 dark:text-slate-200">Belum ada catatan.</p>}
      {note && <details className="mt-2 text-xs text-slate-600 dark:text-slate-300">
        <summary className="cursor-pointer">Tentang angka ini</summary><p className="mt-1">{note}</p>
      </details>}
    </section>
  );
}

export const AdminDashboard: React.FC = () => {
  const { teachers, schedules, attendances, selectedPeriod, calculateAllPayroll, learningNeedRequests, badalAssignments, expenses,
    setCurrentPath, refreshData, dashboardDataError, isDarkMode, tahfidzPayroll } = useHRIS();
  const [unit, setUnit] = useState<DashboardUnit>('ALL');
  const [grouping, setGrouping] = useState<DashboardGrouping>('week');
  const [search, setSearch] = useState('');
  const [classKey, setClassKey] = useState('');
  const [recordView, setRecordView] = useState<'journal' | 'presence'>('journal');
  const [pageIndex, setPageIndex] = useState(0);
  const [showPdf, setShowPdf] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const reload = async () => {
    setRefreshing(true);
    try { await refreshData({ keepView: true }); } finally { setRefreshing(false); }
  };
  const period = parsePeriodPrefix(selectedPeriod);
  const academicSchedules = useMemo(() => schedules.filter(isAcademicSchedule), [schedules]);
  const academicScheduleIds = useMemo(() => new Set(academicSchedules.map(s => s.id)), [academicSchedules]);
  const data = useMemo(() => buildAdminDashboard(
    attendances.filter(row => academicScheduleIds.has(row.scheduleId)), academicSchedules, period, unit, grouping,
  ), [attendances, academicSchedules, academicScheduleIds, period, unit, grouping]);
  const scheduleById = useMemo(() => new Map(schedules.map(s => [s.id, s])), [schedules]);
  const teacherById = useMemo(() => new Map(teachers.map(t => [t.id, t])), [teachers]);
  const teacherName = (row: AttendanceRecord) => teacherById.get((recordView === 'journal' ? row.journal?.teacherId : null) || row.actualTeacherId || row.teacherId)?.name || 'Guru tidak diketahui';
  const totals = data.totals;
  const present = totals.onTime + totals.late + totals.substitute;
  const journalRate = percent(totals.journals, totals.journals + totals.journalPending);
  const punctuality = percent(totals.onTime, totals.onTime + totals.late);
  // Payroll uses staff home unit, while KBM uses the unit where the class ran.
  const payroll = !dashboardDataError && (present || totals.journals) ? calculateAllPayroll(selectedPeriod, unit) : null;
  const payrollGroups = dashboardUnits.filter(u => unit === 'ALL' || u === unit).map(u =>
    (payroll?.items ?? []).filter(item => item.teacher.unit === u).reduce((total, item) => ({
      label: total.label, base: total.base + Number(item.baseSalary || 0), honor: total.honor + item.teachingHonorarium,
      transport: total.transport + item.totalTransport, other: total.other + (item.monthlyMealAllowance ?? 0) + (item.tahfidzHonorarium ?? 0),
    }), { label: unitLabel(u), base: 0, honor: 0, transport: 0, other: 0 }));
  const regularSchedules = academicSchedules.filter(s => (!s.scheduleType || s.scheduleType === 'REGULER') && (unit === 'ALL' || s.unit === unit));
  const pendingLearning = learningNeedRequests.filter(r => r.status === 'PENDING').length;
  const pendingExpenses = expenses.filter(e => e.status === 'PENDING').length;
  const pendingBadal = badalAssignments.filter(b => b.status === 'PENDING').length;
  const currentClass = data.classes.some(c => c.key === classKey) ? classKey : '';
  const rows = (recordView === 'journal' ? data.journalRows : data.actions).filter(row => {
    const s = scheduleById.get(row.scheduleId);
    const key = JSON.stringify([s ? unitLabel(s.unit) : 'Unit tidak diketahui', s?.className || 'Kelas tidak diketahui']);
    if (recordView === 'journal' && currentClass && currentClass !== key) return false;
    return !search.trim() || [teacherName(row), s?.className, s?.subject, recordView === 'journal' ? row.journal?.topic : undefined]
      .some(value => value?.toLocaleLowerCase('id').includes(search.trim().toLocaleLowerCase('id')));
  });
  const page = Math.min(pageIndex, Math.max(0, Math.ceil(rows.length / 10) - 1));
  const periodScope = selectedPeriod + ' · ' + unitLabel(unit);
  const dashboardCharts: DashboardChartSnapshot = {
    month: period, unit, scopeLabel: periodScope, grouping,
    composition: {
      title:'Cakupan jurnal kelas', basis:'Dari sesi dengan presensi atau jurnal',
      primary:{label:'Jurnal terisi',count:totals.journals},
      remainder:{label:'Presensi tanpa jurnal',count:totals.journalPending},
    },
    charts: [
      { kind:'line', title:'Tren aktivitas KBM', takeaway:'Presensi hadir dan jurnal terisi',
        note:'Jumlah yang tercatat, bukan jumlah jadwal wajib. Hari ini dan rentang terakhir yang sedang berjalan belum lengkap.',
        rows:data.buckets.map(bucket => ({ label:bucket.label, presence:bucket.onTime + bucket.late + bucket.substitute, journals:bucket.journals })),
        series:kbmTrendSeries },
      { title:'Presensi KBM', takeaway:punctuality === null ? present + ' sesi hadir tercatat' : punctuality + '% tepat waktu dari ' + (totals.onTime + totals.late) + ' presensi non-Badal',
        note:'Jumlah catatan presensi, bukan persentase dari jadwal. Alpa hanya ditampilkan bila tercatat.', rows:data.buckets, series:presenceSeries },
      { title:'Jurnal Kelas', takeaway:journalRate === null ? 'Belum ada jurnal atau sesi hadir' : totals.journals + ' jurnal terisi · ' + journalRate + '% dari sesi dengan jurnal atau presensi',
        note:'Diambil dari jurnal KBM yang tersimpan. Kolom kosong hanya menghitung sesi yang sudah presensi; tidak termasuk pengawasan ujian.', rows:data.buckets, series:journalSeries },
    ],
  };
  const highestPending = data.classes.find(c => c.journalPending > 0);
  const hasTahfidz = tahfidzPayroll?.period === selectedPeriod && Array.isArray(tahfidzPayroll.items);
  return (
    <div className="space-y-5 text-slate-900 dark:text-slate-100">
      <header className="space-y-3">
        <DashboardBanner role="Administrasi akademik" title="Ringkasan akademik">
          {periodScope} · WIB
        </DashboardBanner>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-semibold">Unit pendidikan
            <select className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-600" value={unit}
              onChange={e => { setUnit(e.target.value as DashboardUnit); setClassKey(''); setPageIndex(0); setShowPdf(false); }}>
              {(['ALL', ...dashboardUnits] as const).map(u => <option key={u} value={u} className="dark:bg-slate-900">{unitLabel(u)}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => void reload()} disabled={refreshing} className={link}>{refreshing ? 'Sedang memuat…' : 'Muat ulang data'}</button>
          {unit !== 'UMUM' && <button type="button" onClick={() => setShowPdf(true)} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">Cetak laporan PDF</button>}
        </div>
      </header>

      <section className={card} aria-label="Antrean tindak lanjut">
        <h2 className="font-semibold">Perlu ditindaklanjuti</h2>
        <p className={muted + ' mt-1'}>Antrean pengajuan seluruh unit, tidak dibatasi periode dashboard.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            { label: 'Kebutuhan guru', count: pendingLearning, path: 'kebutuhan', Icon: BookOpen },
            { label: 'Badal', count: pendingBadal, path: 'badal', Icon: Users },
            { label: 'Pengeluaran staf', count: pendingExpenses, path: 'laporan-staff', Icon: Receipt },
          ].map(({ label, count, path, Icon }) => (
            <button key={path} type="button" onClick={() => setCurrentPath('/dashboard/admin/' + path)}
              className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-left text-sm font-semibold transition hover:border-emerald-600 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-700">
              <Icon aria-hidden className="size-5 shrink-0 text-emerald-700 dark:text-emerald-300" />
              {label}
              <span className="ml-auto rounded-lg bg-amber-100 px-2 py-1 text-base tabular-nums text-amber-950">{dashboardDataError ? '—' : count}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0" />
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={link} onClick={() => setCurrentPath('/dashboard/admin/laporan-kbm')}>Buka Laporan KBM bulanan</button>
          <button type="button" className={link} onClick={() => setCurrentPath('/dashboard/admin/laporan-staff')}>Presensi staf</button>
        </div>
      </section>

      {unit === 'UMUM' ? <StaffAttendanceReport /> : dashboardDataError ? (
        <section role="alert" className={card}>Data guru, jadwal, atau presensi gagal dimuat. Angka dashboard tidak ditampilkan agar tidak terbaca sebagai nol.</section>
      ) : <>
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <DashboardMetricTile tone="sky" label="Sesi hadir tercatat" value={present} detail={periodScope} />
          <DashboardMetricTile tone="teal" label="Jurnal kelas" value={totals.journals} detail={totals.journalPending + ' sesi presensi tanpa jurnal'} />
          <DashboardMetricTile tone="violet" label="Jadwal reguler aktif" value={regularSchedules.length} detail={regularSchedules.reduce((n, s) => n + Number(s.hours || 0), 0) + ' JP per pekan pada master jadwal'} />
          <DashboardMetricTile tone="amber" label="Estimasi Kafa’ah bersih" value={payroll ? formatRupiah(payroll.totalNet) : '—'} detail={!payroll ? 'Belum ada aktivitas KBM dalam pilihan ini' : hasTahfidz ? 'Unit induk pegawai; bukan bukti pembayaran' : 'Honor Tahfidz belum tersedia untuk periode ini'} />
        </dl>
        <section aria-label="Tren KBM">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-semibold">Tren KBM</h2><p className={muted}>{periodScope} · Berdasarkan tanggal pelaksanaan</p></div>
            <label className="flex items-center gap-2 text-sm font-medium">Tampilan tren
              <select className="rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-600" value={grouping} onChange={e => setGrouping(e.target.value as DashboardGrouping)}>
                <option value="day" className="dark:bg-slate-900">Harian</option><option value="week" className="dark:bg-slate-900">Pekanan</option>
              </select>
            </label>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:col-span-2">
              <ChartPanel {...dashboardCharts.charts[0]} dark={isDarkMode} />
              {dashboardCharts.composition && <DashboardRecordDonut composition={dashboardCharts.composition} />}
            </div>
            {dashboardCharts.charts.slice(1).map(chart => <React.Fragment key={chart.title}><ChartPanel {...chart} dark={isDarkMode} /></React.Fragment>)}
          </div>
        </section>

        <section className={card} aria-label="Rincian Jurnal Kelas dan Presensi">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-semibold">Jurnal Kelas & Presensi</h2>
              <p className={muted + ' mt-1'}>{highestPending ? highestPending.name + ' (' + highestPending.unit + ') memiliki ' + highestPending.journalPending + ' sesi presensi tanpa jurnal.' : 'Telusuri jurnal dan presensi yang sudah tercatat.'}</p></div>
            <div className="flex flex-wrap gap-2">
              {(['journal', 'presence'] as const).map(view => <button key={view} type="button" aria-pressed={recordView === view}
                className={link + (recordView === view ? ' bg-emerald-100 dark:bg-slate-800' : '')} onClick={() => { setRecordView(view); setPageIndex(0); }}>
                {view === 'journal' ? 'Jurnal terisi' : 'Catatan presensi'}
              </button>)}
            </div>
          </div>
          {recordView === 'journal' && data.classes.length > 0 && (
            <details className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <summary className="cursor-pointer font-medium">Rincian per kelas</summary>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {data.classes.map(c => <li key={c.key} className="rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800"><div className="font-semibold">{c.name} · {c.unit}</div>
                  <div className={muted + ' text-xs'}>{c.journals} terisi · {c.journalPending} belum isi setelah presensi</div>
                  <div aria-hidden="true" className="mt-2 flex h-1.5 max-w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <span className="bg-teal-600" style={{ width: percent(c.journals, c.journals + c.journalPending) + '%' }} />
                    <span className="flex-1 bg-amber-500" />
                  </div></li>)}
              </ul>
            </details>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <label className="grid gap-1 text-xs font-semibold">Cari guru, kelas, atau materi
              <input value={search} onChange={e => { setSearch(e.target.value); setPageIndex(0); }} className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-600" />
            </label>
            {recordView === 'journal' && <label className="grid gap-1 text-xs font-semibold">Kelas jurnal
              <select value={currentClass} onChange={e => { setClassKey(e.target.value); setPageIndex(0); }} className="max-w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-600">
                <option value="" className="dark:bg-slate-900">Semua kelas</option>
                {data.classes.map(c => <option value={c.key} key={c.key} className="dark:bg-slate-900">{c.name} · {c.unit}</option>)}
              </select>
            </label>}
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-300 dark:border-slate-700">
                {['Tanggal', 'Kelas / mapel', 'Guru', recordView === 'journal' ? 'Materi & catatan' : 'Jam masuk / status'].map(label => <th className="p-2" key={label} scope="col">{label}</th>)}
              </tr></thead>
              <tbody>{rows.slice(page * 10, page * 10 + 10).map(row => {
                const s = scheduleById.get(row.scheduleId);
                const journal = row.journal;
                return <tr key={row.id} className="border-b border-slate-200 align-top dark:border-slate-800">
                  <td className="p-2 whitespace-nowrap">{formatIndonesianDate(row.date)}</td>
                  <td className="p-2">{s?.className ?? 'Kelas tidak diketahui'}<br /><span className={muted}>{s?.subject} {s && '· ' + unitLabel(s.unit)}</span></td>
                  <td className="p-2">{teacherName(row)}{row.isBadal && ' (Badal)'}</td>
                  <td className="p-2">{recordView === 'journal' && journal ? <details><summary className="cursor-pointer font-medium">{journal.topic || 'Tanpa topik'}</summary>
                    {journal.learningObjectives && <p>Capaian: {journal.learningObjectives}</p>}
                    {journal.classNotes && <p>Catatan: {journal.classNotes}</p>}
                    {journal.assignmentGiven && <p>Tugas: {journal.assignmentGiven}</p>}
                    {journal.studentAttendance && journal.studentAttendance.totalStudents > 0 ? <p>Santri hadir: {journal.studentAttendance.presentCount}/{journal.studentAttendance.totalStudents}</p> : <p>Jumlah santri tidak tercatat.</p>}
                  </details> : hasDashboardPresence(row) ? row.clockInTime + ' WIB · ' + (row.isBadal ? 'Badal' : row.lateCategory && row.lateCategory !== 'TEPAT_WAKTU' ? 'Terlambat ' + row.lateMinutes + ' menit' : 'Tepat waktu') : row.status}</td>
                </tr>;
              })}{rows.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-sm text-slate-600 dark:text-slate-300">Tidak ada catatan untuk pilihan ini.</td></tr>}</tbody>
            </table>
          </div>
          {rows.length > 0 && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className={muted}>{page * 10 + 1}–{Math.min(page * 10 + 10, rows.length)} dari {rows.length} catatan</p>
            <div className="flex gap-2"><button type="button" className={link + ' disabled:opacity-40'} disabled={page === 0} onClick={() => setPageIndex(page - 1)}>Sebelumnya</button>
              <button type="button" className={link + ' disabled:opacity-40'} disabled={(page + 1) * 10 >= rows.length} onClick={() => setPageIndex(page + 1)}>Berikutnya</button></div>
          </div>}
        </section>
        <ChartPanel title="Estimasi Kafa’ah per unit" takeaway={payroll ? formatRupiah(payroll.totalGross) + ' bruto · ' + formatRupiah(payroll.totalDeductions) + ' potongan' : 'Belum ada estimasi untuk pilihan ini'}
          note={'Pengelompokan mengikuti unit induk pegawai. ' + (hasTahfidz ? 'Termasuk honor Tahfidz yang tersedia.' : 'Belum termasuk honor Tahfidz yang belum tersedia.')}
          rows={payrollGroups} series={payrollSeries} dark={isDarkMode} rupiah />
      </>}
      {unit !== 'UMUM' && <TeacherNotes readOnly />}
      {showPdf && unit !== 'UMUM' && <AdminOfficialReportModal initialType="foundation_summary" initialUnit={unit} dashboardCharts={dashboardDataError ? undefined : dashboardCharts}
        dashboardPreview={<>
          {dashboardCharts.charts.map(chart => <React.Fragment key={chart.title}><ChartPanel {...chart} dark={false} /></React.Fragment>)}
          {dashboardCharts.composition && <DashboardRecordDonut composition={dashboardCharts.composition} />}
        </>}
        onClose={() => setShowPdf(false)} />}
    </div>
  );
};
