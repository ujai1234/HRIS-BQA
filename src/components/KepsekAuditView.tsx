import React, { useMemo, useState } from 'react';
import { useHRIS } from '../context/HRISContext';
import { getRoleUnit, type Teacher } from '../types';
import { parsePeriodPrefix } from '../utils/formatters';
import { buildKepsekSessions, describeWibDate, pctKepsek, summarizeKepsek, wibClock, type KepsekSession, type KepsekUnit } from '../lib/kepsek-dashboard';
import { useKepsekDashboardData } from './useKepsekDashboardData';
import { KepsekCell, KepsekDataNotice, KepsekMetric, KepsekRefresh, KepsekSeries, KepsekTable, KepsekUnitSelect, kepsekControl, kepsekMuted, kepsekPanel } from './KepsekDashboardParts';

type AuditFilter = 'ALL' | 'PENDING' | 'COMPLETE';

export const KepsekAuditView: React.FC = () => {
  const { currentRole, currentUser, teachers, selectedPeriod, academicSettings } = useHRIS();
  const scope = getRoleUnit(currentRole, currentUser?.unit);
  const [selectedUnit, setUnit] = useState<KepsekUnit>('ALL');
  const unit = scope === 'ALL' ? selectedUnit : scope;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AuditFilter>('ALL');
  const [selectedMonth, setMonth] = useState('');
  const [selectedTeacherId, setTeacher] = useState('');
  const [revision, setRevision] = useState(0);
  const { data, at, loading, failed } = useKepsekDashboardData(unit, revision);
  const clock = wibClock(at);
  const period = parsePeriodPrefix(selectedPeriod);
  const month = selectedMonth || (/^\d{4}-(0[1-9]|1[0-2])$/.test(period) && period <= clock.date.slice(0, 7) ? period : clock.date.slice(0, 7));
  const { history } = useMemo(() => buildKepsekSessions({
    ...data, clock: { date: clock.date, time: clock.time }, unit, settings: academicSettings,
  }), [data, clock.date, clock.time, unit, academicSettings]);
  const monthly = useMemo(() => history.filter(s => s.date.startsWith(month + '-')), [month, history]);
  const stats = summarizeKepsek(monthly);
  const closed = summarizeKepsek(monthly.filter(s => s.finished));
  const lastDay = Math.min(
    new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate(),
    month === clock.date.slice(0, 7) ? Number(clock.date.slice(8)) : 31,
  );
  const weeks = Array.from({ length: Math.ceil(lastDay / 7) }, (_, index) => {
    const start = index * 7 + 1;
    const end = Math.min(lastDay, start + 6);
    const totals = summarizeKepsek(monthly.filter(s => Number(s.date.slice(8)) >= start && Number(s.date.slice(8)) <= end));
    return { date: `${month}-${start}`, label: `${start}–${end}`, first: totals.journal, second: totals.pending };
  });
  const rows = useMemo(() => {
    const byTeacher = new Map<string, KepsekSession[]>();
    for (const session of monthly) {
      if (!session.presence && !session.journal) continue;
      const records = byTeacher.get(session.teacherId);
      if (records) records.push(session);
      else byTeacher.set(session.teacherId, [session]);
    }
    const byId = new Map<string, Teacher>(teachers.map(t => [t.id, t]));
    return [...byTeacher].map(([id, sessions]) => ({
      id, name: byId.get(id)?.name || id, nip: byId.get(id)?.nip,
      sessions: [...sessions].sort((a, b) => b.date.localeCompare(a.date) || a.schedule.startTime.localeCompare(b.schedule.startTime)),
      totals: summarizeKepsek(sessions),
    })).sort((a, b) => b.totals.pending - a.totals.pending || b.totals.journal - a.totals.journal || a.name.localeCompare(b.name, 'id'));
  }, [monthly, teachers]);
  const query = search.trim().toLowerCase();
  const filtered = rows.filter(row =>
    (!query || `${row.name} ${row.nip || ''}`.toLowerCase().includes(query)) &&
    (filter === 'ALL' || (filter === 'PENDING' ? row.totals.pending > 0 :
      row.totals.pending === 0 && row.totals.ongoingJournal === 0 && row.totals.journal > 0)),
  );
  const detail = filtered.find(row => row.id === selectedTeacherId);

  return <div className="space-y-5 text-slate-900 dark:text-emerald-50">
    <header className={kepsekPanel + ' flex flex-wrap items-start justify-between gap-4 p-4 sm:p-6'}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">{unit === 'ALL' ? 'Semua unit' : unit} · pencatatan WIB</p>
        <h1 className="mt-1 text-2xl font-bold">Audit Jurnal Kelas</h1>
        <p className={kepsekMuted + ' mt-1'}>Temukan jurnal yang belum diisi setelah KBM selesai. Pengawasan ujian tidak dihitung.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {scope === 'ALL' && <KepsekUnitSelect unit={unit} change={next => { setUnit(next); setTeacher(''); }} />}
        <label className="flex items-center gap-2 text-sm">Bulan
          <input type="month" max={clock.date.slice(0, 7)} className={kepsekControl} value={month} onChange={e => {
            const next = e.target.value;
            if (!next || (/^\d{4}-(0[1-9]|1[0-2])$/.test(next) && next <= clock.date.slice(0, 7))) { setMonth(next); setTeacher(''); }
          }} />
        </label>
        <KepsekRefresh refresh={() => setRevision(i => i + 1)} loading={loading} />
      </div>
    </header>

    {loading || failed ? <KepsekDataNotice loading={loading} failed={failed} /> : <>
      <section aria-label="Ringkasan audit jurnal bulanan" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KepsekMetric label="Jurnal terisi" value={stats.journal} detail="Termasuk jurnal tanpa check-in tercatat" />
        <KepsekMetric label="Jurnal tertunda" value={stats.pending} detail="Sesi sudah selesai dan ada check-in" attention={stats.pending > 0} />
        <KepsekMetric label="Kelengkapan jurnal" value={pctKepsek(closed.presentWithJournal, closed.present)} detail={`${closed.presentWithJournal} dari ${closed.present} sesi selesai dengan check-in`} />
        <KepsekMetric label="Check-in tepat waktu" value={pctKepsek(stats.onTime, stats.present)} detail={`${stats.onTime} dari ${stats.present} check-in tercatat`} />
      </section>

      <KepsekSeries title="Jurnal kelas sepanjang bulan" description="Jumlah sesi per rentang tanggal. Check-in yang masih berlangsung tidak dihitung sebagai jurnal tertunda."
        legend={['Jurnal terisi', 'Jurnal tertunda']} empty="Tidak ada jurnal atau sesi selesai dengan check-in pada bulan ini." values={weeks} />

      <section className={kepsekPanel}>
        <div className="flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
          <div><h2 className="text-base font-bold">Rincian per pengajar</h2><p className={kepsekMuted + ' mt-1'}>{rows.filter(row => row.totals.pending > 0).length} pengajar memiliki jurnal tertunda. Rincian hanya mencakup sesi dengan check-in atau catatan jurnal.</p></div>
          <div className="flex flex-wrap gap-2">
            <label><span className="sr-only">Cari pengajar</span><input className={kepsekControl + ' max-w-full'} placeholder="Nama atau NIP" value={search} onChange={e => setSearch(e.target.value)} /></label>
            <label><span className="sr-only">Filter kelengkapan jurnal</span><select className={kepsekControl} value={filter} onChange={e => setFilter(e.target.value as AuditFilter)}>
              <option value="ALL">Semua pengajar</option><option value="PENDING">Ada jurnal tertunda</option><option value="COMPLETE">Tidak ada jurnal tertunda</option>
            </select></label>
          </div>
        </div>
        <KepsekTable caption="Audit jurnal per pengajar" headers={['Pengajar', 'Sesi dengan check-in', 'JP berdasarkan sesi hadir', 'Tepat waktu', 'Jurnal terisi', 'Jurnal tertunda', 'Tindakan']} empty={!rows.length ? 'Tidak ada data KBM tercatat pada bulan ini.' : !filtered.length ? 'Tidak ada pengajar sesuai filter.' : undefined}>
          {filtered.map(row => <tr key={row.id}>
            <KepsekCell><strong>{row.name}</strong>{row.nip && <p className={kepsekMuted + ' text-xs'}>{row.nip}</p>}</KepsekCell>
            <KepsekCell>{row.totals.present}</KepsekCell><KepsekCell>{row.totals.hours} JP</KepsekCell><KepsekCell>{pctKepsek(row.totals.onTime, row.totals.present)}</KepsekCell><KepsekCell>{row.totals.journal}</KepsekCell>
            <KepsekCell><span className={row.totals.pending ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}>{row.totals.pending}</span></KepsekCell>
            <KepsekCell><button type="button" className={kepsekControl} aria-expanded={row.id === selectedTeacherId} onClick={() => setTeacher(row.id === selectedTeacherId ? '' : row.id)}>{row.id === selectedTeacherId ? 'Tutup rincian' : 'Rincian'}</button></KepsekCell>
          </tr>)}
        </KepsekTable>
      </section>
      {detail && <section className={kepsekPanel + ' p-4 sm:p-5'} aria-label={`Rincian jurnal ${detail.name}`}>
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-base font-bold">Jurnal kelas: {detail.name}</h2><p className={kepsekMuted}>{describeWibDate(month + '-01', { day: undefined, month: 'long' })}</p></div>
          <button type="button" className={kepsekControl} onClick={() => setTeacher('')}>Tutup</button>
        </div>
        <ul className="mt-4 space-y-3">
          {detail.sessions.map(s => <li key={s.schedule.id + s.date} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-[#163832]">
            <div className="flex flex-wrap items-center justify-between gap-2"><strong>{s.schedule.subject} · {s.schedule.className}</strong><span className={kepsekMuted}>{describeWibDate(s.date)} · {s.schedule.unit}</span></div>
            <p className={kepsekMuted + ' mt-1'}>{s.presence?.clockInTime ? `Check-in ${s.presence.clockInTime} WIB` : 'Check-in tidak tercatat'} · {s.journal ? 'Jurnal terisi' : s.finished ? 'Jurnal belum diisi' : 'Sesi belum selesai'}</p>
            {s.journal && <div className="mt-2 space-y-1">
              <p><strong>Materi:</strong> {s.journal.topic || '—'}</p>
              {s.journal.learningObjectives && <p><strong>Capaian:</strong> {s.journal.learningObjectives}</p>}
              {s.journal.classNotes && <p><strong>Catatan:</strong> {s.journal.classNotes}</p>}
              {s.journal.assignmentGiven && <p><strong>Tugas:</strong> {s.journal.assignmentGiven}</p>}
              {Boolean(s.journal.studentAttendance?.totalStudents) && <p><strong>Presensi santri:</strong> {s.journal.studentAttendance.presentCount} dari {s.journal.studentAttendance.totalStudents} hadir</p>}
            </div>}
          </li>)}
        </ul>
      </section>}
    </>}
  </div>;
};
