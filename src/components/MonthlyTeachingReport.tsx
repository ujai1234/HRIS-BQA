import { useEffect, useMemo, useState } from 'react';

type Entry = {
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

type Report = { entries: Entry[]; legacyAttendance: number; legacyJournals: number };

const inputClass = 'rounded-lg border border-slate-300 bg-white p-2 dark:bg-slate-900';
const cellClass = 'border-b border-slate-200 p-2 align-top dark:border-slate-700';

function csvCell(value: unknown) {
  let text = String(value ?? '');
  if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function MonthlyTeachingReport() {
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7));
  const [unit, setUnit] = useState('ALL');
  const [includeLegacy, setIncludeLegacy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setReport(null);
    setError('');
    if (!month) return () => request.abort();
    const query = new URLSearchParams({ month, unit, includeLegacy: String(includeLegacy) });
    fetch('/api/reports/teaching?' + query, { signal: request.signal })
      .then(async response => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !body) throw new Error(body?.error || 'Laporan gagal dimuat.');
        return body as Report;
      })
      .then(body => { if (!request.signal.aborted) setReport(body); })
      .catch(err => { if (!request.signal.aborted) setError(err.message); });
    return () => request.abort();
  }, [month, unit, includeLegacy, attempt]);

  const summary = useMemo(() => {
    const groups = new Map<string, {unit: string; teacher: string; attendance: number; journals: number}>();
    for (const row of report?.entries ?? []) {
      const key = row.unit + '/' + row.teacherId;
      const group = groups.get(key) ?? {unit: row.unit, teacher: row.teacherName ?? row.teacherId, attendance: 0, journals: 0};
      if (row.attendanceCounted) group.attendance++;
      if (row.journalCounted) group.journals++;
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [report]);

  function downloadCsv() {
    if (!report) return;
    const rows = [
      ['Tanggal', 'Unit', 'Guru', 'Kelas', 'Mapel', 'Jam masuk', 'Status', 'Badal', 'Presensi dihitung', 'Jurnal dihitung', 'Materi', 'Tujuan pembelajaran', 'Catatan kelas', 'Tugas', 'Sumber presensi', 'Sumber jurnal'],
      ...report.entries.map(row => [row.date, row.unit, row.teacherName ?? row.teacherId, row.className, row.subject,
        row.clockInTime, row.status, row.isBadal ? 'Ya' : 'Tidak', row.attendanceCounted ? 1 : 0, row.journalCounted ? 1 : 0,
        row.topic, row.learningObjectives, row.classNotes, row.assignmentGiven,
        row.attendanceVerified ? 'Tercatat oleh guru' : 'Belum terverifikasi',
        row.journalId ? row.journalVerified ? 'Tercatat oleh guru' : 'Belum terverifikasi' : '']),
    ];
    const blob = new Blob(['\uFEFF', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'laporan-kbm-' + month + '-' + unit + '.csv';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <div>
        <h2 className="text-xl font-bold">Laporan KBM Bulanan</h2>
        <p className="text-sm">Rekap per guru dan unit. Presensi dihitung per sesi KBM dengan jam masuk. Guru badal dicatat atas namanya sendiri.</p>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label className="grid gap-1 text-sm">Bulan<input type="month" className={inputClass} value={month} onChange={event => setMonth(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Unit<select className={inputClass} value={unit} onChange={event => setUnit(event.target.value)}>
          <option value="ALL">Semua unit</option><option>SMP</option><option>MA</option><option value="PESANTREN">Pesantren</option>
        </select></label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={includeLegacy} onChange={event => setIncludeLegacy(event.target.checked)} />
          Sertakan catatan lama yang belum terverifikasi
        </label>
        <button type="button" className={inputClass} disabled={!month || !report?.entries.length} onClick={downloadCsv}>Unduh CSV</button>
      </div>
      {!month && <p>Pilih bulan laporan.</p>}
      {month && !report && !error && <p role="status">Memuat laporan…</p>}
      {error && <div role="alert" className="space-x-2"><span>{error}</span><button className={inputClass} type="button" onClick={() => setAttempt(value => value + 1)}>Coba lagi</button></div>}
      {report && <>
        {(report.legacyAttendance > 0 || report.legacyJournals > 0) && <p className="text-sm">Catatan lama yang belum terverifikasi: {report.legacyAttendance} presensi dan {report.legacyJournals} jurnal. Penyimpanan lama belum mencatat akun penulis secara terpisah.</p>}
        {!report.entries.length ? <p role="status">Tidak ada catatan untuk pilihan ini.</p> : <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="p-2 text-left font-semibold">Rekap per guru</caption>
              <thead><tr><th className={cellClass}>Unit</th><th className={cellClass}>Guru</th><th className={cellClass}>Presensi</th><th className={cellClass}>Jurnal</th></tr></thead>
              <tbody>{summary.map(row => <tr key={row.unit + '/' + row.teacher}><td className={cellClass}>{row.unit}</td><td className={cellClass}>{row.teacher}</td><td className={cellClass}>{row.attendance}</td><td className={cellClass}>{row.journals}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="p-2 text-left font-semibold">Detail presensi dan jurnal</caption>
              <thead><tr><th className={cellClass}>Tanggal / Jam</th><th className={cellClass}>Unit / Guru</th><th className={cellClass}>Kelas / Mapel</th><th className={cellClass}>Presensi</th><th className={cellClass}>Jurnal</th></tr></thead>
              <tbody>{report.entries.map(row => <tr key={row.id}>
                <td className={cellClass}>{row.date}<br />{row.clockInTime ?? '—'}</td>
                <td className={cellClass}>{row.unit}<br />{row.teacherName ?? row.teacherId}{row.isBadal ? ' (Badal)' : ''}</td>
                <td className={cellClass}>{row.className}<br />{row.subject}</td>
                <td className={cellClass}>{row.status.replaceAll('_', ' ')}{!row.attendanceVerified && <div>Belum terverifikasi</div>}</td>
                <td className={cellClass}>{row.journalId ? <details><summary>{row.topic || 'Lihat jurnal'}{!row.journalVerified ? ' (belum terverifikasi)' : ''}</summary>
                  {row.learningObjectives && <p>Tujuan: {row.learningObjectives}</p>}
                  {row.classNotes && <p>Catatan: {row.classNotes}</p>}
                  {row.assignmentGiven && <p>Tugas: {row.assignmentGiven}</p>}
                </details> : '—'}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </>}
      </>}
    </section>
  );
}

