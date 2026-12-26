import { DashboardBanner } from './DashboardBanner';
import { CalendarDays, ChartLine, ClipboardCheck, Users } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { DashboardRecordDonut } from './DashboardVisuals';
import { useHRIS } from '../context/HRISContext';
import { getRoleUnit, type ExamSession, type ExamProctor } from '../types';
import { AssignExamBadalModal } from './AssignExamBadalModal';
import {
  academicMode, buildKepsekSessions, describeWibDate, kepsekDailySeries, pctKepsek, summarizeKepsek, todayUnitExams, wibClock,
  type KepsekSession, type KepsekUnit,
} from '../lib/kepsek-dashboard';
import { useKepsekDashboardData, useKepsekExamData } from './useKepsekDashboardData';
import { KepsekCell, KepsekDataNotice, KepsekMetric, KepsekRefresh, KepsekSeries, KepsekTable, KepsekUnitSelect, kepsekAction, kepsekControl, kepsekMuted, kepsekPanel } from './KepsekDashboardParts';

interface KepsekAnalyticsDashboardProps {
  onNavigateToAudit?: () => void;
  onNavigateToBadal?: () => void;
}
type View = 'TODAY' | 'EXAM' | 'BADAL' | 'TREND';
type StatusFilter = 'ALL' | 'PENDING' | 'MISSING' | 'LATE';

function attendanceLabel(s: KepsekSession) {
  if (s.presence) return `${s.late ? 'Terlambat' : 'Tepat waktu'} · ${s.presence.clockInTime}`;
  if (s.exception) return { IZIN: 'Izin', SAKIT: 'Sakit', ALPA: 'Alpa (tercatat)' }[s.exception];
  if (s.finished) return 'Check-in belum tercatat';
  return s.started ? 'Sedang berlangsung' : 'Belum mulai';
}

function journalLabel(s: KepsekSession) {
  if (s.journal) return 'Terisi';
  if (s.presence) return s.finished ? 'Belum diisi' : 'Sesi belum selesai';
  return '—';
}

const assignmentLabel = { PENDING: 'Menunggu persetujuan', APPROVED: 'Disetujui', COMPLETED: 'Selesai' };

const viewIcons = { TODAY: CalendarDays, TREND: ChartLine, EXAM: ClipboardCheck, BADAL: Users };

export const KepsekAnalyticsDashboard: React.FC<KepsekAnalyticsDashboardProps> = ({ onNavigateToAudit, onNavigateToBadal }) => {
  const { teachers, currentUser, currentRole, academicSettings } = useHRIS();
  const scope = getRoleUnit(currentRole, currentUser?.unit);
  const [selectedUnit, selectUnit] = useState<KepsekUnit>('ALL');
  const unit = scope === 'ALL' ? selectedUnit : scope;
  const mode = academicMode(unit, academicSettings);
  const [chosenView, setChosenView] = useState<View>();
  const view = chosenView ?? (mode === 'UTS' || mode === 'UAS' ? 'EXAM' : 'TODAY');
  const [revision, setRevision] = useState(0);
  const [examRevision, setExamRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [detail, setDetail] = useState<KepsekSession | null>(null);
  const [examBadal, setExamBadal] = useState<{ session: ExamSession; proctor: ExamProctor } | null>(null);
  const { data, at, failed, loading } = useKepsekDashboardData(unit, revision);
  const clock = wibClock(at);
  const examDate = wibClock().date;
  const exams = useKepsekExamData(unit, examRevision, examDate, view === 'EXAM');
  const examRows = useMemo(() => todayUnitExams(exams.sessions, exams.events, unit, examDate), [exams.sessions, exams.events, unit, examDate]);
  const { today, history } = useMemo(() => buildKepsekSessions({
    ...data, clock: { date: clock.date, time: clock.time }, unit, settings: academicSettings,
  }), [data, clock.date, clock.time, unit, academicSettings]);
  const names = useMemo(() => new Map(teachers.map(teacher => [teacher.id, teacher.name])), [teachers]);
  const name = (id?: string | null) => id ? names.get(id) ?? id : 'Belum ditunjuk';
  const stats = summarizeKepsek(today);
  const daily = useMemo(() => kepsekDailySeries(history, clock.date), [history, clock.date]);
  const badalRows = today.filter(row => row.assignment || row.isBadal);
  const pendingBadal = badalRows.filter(row => row.assignment?.status === 'PENDING').length;
  const filtered = today.filter(row => {
    const query = search.trim().toLowerCase();
    if (query && ![name(row.teacherId), name(row.originalTeacherId), row.schedule.subject, row.schedule.className].join(' ').toLowerCase().includes(query)) return false;
    if (filter === 'PENDING') return Boolean(row.presence && !row.journal && row.finished);
    if (filter === 'MISSING') return !row.presence && row.finished && row.exception !== 'IZIN' && row.exception !== 'SAKIT';
    if (filter === 'LATE') return row.late;
    return true;
  });
  const refresh = () => {
    if (view === 'EXAM') setExamRevision(i => i + 1);
    else setRevision(i => i + 1);
  };
  const tabs: [View, string][] = [
    ['TODAY', 'KBM hari ini'], ['TREND', 'Tren 7 hari'], ['EXAM', 'Pengawasan ujian'], ['BADAL', 'Guru pengganti'],
  ];

  return <div className="space-y-5 text-slate-900 dark:text-emerald-50">
    <header className="space-y-4">
      <DashboardBanner role="Kepala sekolah" title="Pemantauan KBM">
        <p>{unit === 'ALL' ? 'Semua unit' : unit} · {describeWibDate(view === 'EXAM' ? examDate : clock.date, { weekday: 'long' })} WIB</p>
        <p>{mode && mode !== 'CAMPURAN' && `Mode unit: ${mode}. `}{at && view !== 'EXAM' && `Data dimuat pukul ${clock.time} WIB`}</p>
      </DashboardBanner>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {scope === 'ALL' && <KepsekUnitSelect unit={unit} change={next => { selectUnit(next); setDetail(null); setExamBadal(null); }} />}
          <KepsekRefresh refresh={refresh} loading={view === 'EXAM' ? exams.loading : loading} />
        </div>
        {onNavigateToAudit && <button type="button" className={kepsekAction} onClick={onNavigateToAudit}>Audit jurnal bulanan</button>}
      </div>
      <nav aria-label="Bagian monitoring" className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {tabs.map(([id, label]) => {
          const Icon = viewIcons[id];
          return <button key={id} type="button" aria-pressed={view === id}
            className={(view === id ? kepsekAction : kepsekControl) + ' flex items-center justify-center gap-2'}
            onClick={() => setChosenView(id)}>
            <Icon aria-hidden className="size-4 shrink-0" />{label}
          </button>;
        })}
      </nav>
    </header>

    {view !== 'EXAM' && (loading || failed) ? <KepsekDataNotice loading={loading} failed={failed} /> : null}
    {!loading && !failed && view === 'TODAY' && <>
      <dl aria-label="Ringkasan KBM hari ini" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KepsekMetric label="Sesi KBM hari ini" value={today.length} detail="Jadwal reguler dan catatan hari ini" />
        <KepsekMetric label="Presensi tercatat" tone="teal" value={stats.present} detail={stats.present ? `${stats.onTime} tepat waktu · ${stats.late} terlambat` : 'Belum ada check-in KBM'} />
        <KepsekMetric label="Jurnal terisi" tone="violet" value={stats.journal} detail={`${stats.pending} belum diisi setelah sesi selesai`} attention={stats.pending > 0} />
        <KepsekMetric label="Sesi selesai tanpa presensi" tone="slate" value={stats.noCheckIn} detail={`Di luar ${stats.excused} sesi izin/sakit tercatat`} attention={stats.noCheckIn > 0} />
      </dl>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
      <section className={kepsekPanel + ' min-w-0'}>
        <div className="flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
          <div><h2 className="text-base font-bold">Sesi yang perlu ditindaklanjuti</h2><p className={kepsekMuted + ' mt-1'}>Belum tercatat bukan berarti alpa. Periksa sesi sebelum menilai ketidakhadiran.</p></div>
          <div className="flex flex-wrap gap-2">
            <label><span className="sr-only">Cari sesi</span><input placeholder="Guru, mapel, atau kelas" className={kepsekControl + ' max-w-full'} value={search} onChange={e => setSearch(e.target.value)} /></label>
            <label><span className="sr-only">Filter status sesi</span><select className={kepsekControl} value={filter} onChange={e => setFilter(e.target.value as StatusFilter)}>
              <option value="ALL">Semua sesi</option><option value="PENDING">Jurnal belum diisi</option><option value="MISSING">Sesi selesai tanpa presensi</option><option value="LATE">Terlambat</option>
            </select></label>
          </div>
        </div>
        <KepsekTable caption="Sesi KBM hari ini" headers={['Waktu WIB', 'Kelas dan mapel', 'Guru bertugas', 'Presensi', 'Jurnal', 'Tindakan']} empty={!today.length ? 'Tidak ada sesi KBM reguler pada tanggal ini.' : !filtered.length ? 'Tidak ada sesi sesuai filter.' : undefined}>
          {filtered.map(s => <tr key={s.schedule.id}>
            <KepsekCell><span className="whitespace-nowrap tabular-nums">{s.schedule.startTime}–{s.schedule.endTime}</span></KepsekCell>
            <KepsekCell><strong>{s.schedule.subject}</strong><p className={kepsekMuted + ' text-xs'}>{s.schedule.className} · {s.schedule.unit}</p></KepsekCell>
            <KepsekCell>{name(s.teacherId)}{s.isBadal && <p className={kepsekMuted + ' text-xs'}>Pengganti {name(s.originalTeacherId)}</p>}</KepsekCell>
            <KepsekCell>{attendanceLabel(s)}</KepsekCell>
            <KepsekCell><span className={s.presence && s.finished && !s.journal ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}>{journalLabel(s)}</span></KepsekCell>
            <KepsekCell><button type="button" className={kepsekControl} onClick={() => setDetail(s)} aria-label={`Rincian ${s.schedule.subject} ${s.schedule.className}`}>Rincian</button></KepsekCell>
          </tr>)}
        </KepsekTable>
      </section>
      <DashboardRecordDonut composition={{title:'Ketepatan presensi',basis:'Dari presensi KBM hari ini',
        primary:{label:'Tepat waktu',count:stats.onTime},
        remainder:{label:'Terlambat',count:stats.late}}} />
      </div>
    </>}

    {!loading && !failed && view === 'TREND' && <>
      <section className={kepsekPanel + ' flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5'}>
        <div><h2 className="text-base font-bold">Aktivitas KBM 7 hari terakhir</h2><p className={kepsekMuted + ' mt-1'}>{describeWibDate(daily[0].date)} s.d. {describeWibDate(clock.date)} · Catatan KBM reguler, tidak termasuk ujian. Hari ini belum lengkap.</p></div>
        {onNavigateToAudit && <button type="button" className={kepsekAction} onClick={onNavigateToAudit}>Buka audit jurnal bulanan</button>}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <KepsekSeries title="Check-in KBM per hari" description="Tepat waktu vs terlambat" legend={['Tepat waktu', 'Terlambat']} empty="Belum ada check-in KBM pada periode ini." values={daily.map(day => ({ ...day, first: day.onTime, second: day.late }))} />
        <KepsekSeries title="Jurnal kelas per hari" description="Jurnal terisi vs presensi tanpa jurnal" legend={['Jurnal terisi', 'Belum diisi']} empty="Belum ada jurnal atau sesi selesai dengan check-in pada periode ini." values={daily.map(day => ({ ...day, first: day.journal, second: day.pending }))} />
      </div>
    </>}

    {view === 'EXAM' && (exams.loading || exams.failed ? <KepsekDataNotice loading={exams.loading} failed={exams.failed} /> :
      <section className={kepsekPanel}>
        <div className="p-4 sm:p-5"><h2 className="text-base font-bold">Pengawasan ujian hari ini</h2><p className={kepsekMuted + ' mt-1'}>{examRows.length} sesi ujian · {examRows.reduce((n, row) => n + (row.proctors?.filter(p => Boolean(p.attendance?.clockInTime)).length ?? 0), 0)} check-in pengawas tercatat.</p></div>
        <KepsekTable caption="Ruang dan pengawas ujian" headers={['Ruang dan waktu', 'Mapel dan kelas', 'Pengawas, presensi, dan BAP']} empty={!examRows.length ? 'Tidak ada sesi ujian pada tanggal ini.' : undefined}>
          {examRows.map(session => <tr key={session.id}>
            <KepsekCell><strong>{session.roomName}</strong><p className={kepsekMuted + ' whitespace-nowrap text-xs'}>{session.startTime}–{session.endTime} WIB</p></KepsekCell>
            <KepsekCell>{session.subject}<p className={kepsekMuted + ' text-xs'}>{session.targetClass} · {session.sessionName}</p></KepsekCell>
            <KepsekCell>{!session.proctors?.length ? <p className={kepsekMuted}>Belum ada pengawas ditunjuk.</p> : <ul className="space-y-2">
              {session.proctors.map(proctor => <li key={proctor.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div><strong>{name(proctor.replacementTeacherId || proctor.teacherId)}</strong>{proctor.replacementTeacherId && <span className={kepsekMuted + ' text-xs'}> · Badal</span>}
                  <p className={kepsekMuted + ' text-xs'}>{proctor.attendance?.clockInTime ? `Check-in ${proctor.attendance.clockInTime}` : 'Belum check-in'} · {proctor.report ? 'BAP terisi' : 'BAP belum terisi'}</p>
                </div>
                <button type="button" className={kepsekControl + ' text-xs'} onClick={() => setExamBadal({ session, proctor })}>Tunjuk badal</button>
              </li>)}
            </ul>}</KepsekCell>
          </tr>)}
        </KepsekTable>
      </section>
    )}

    {!loading && !failed && view === 'BADAL' && <section className={kepsekPanel}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div><h2 className="text-base font-bold">Guru pengganti hari ini</h2><p className={kepsekMuted + ' mt-1'}>{badalRows.length} sesi dengan catatan badal · {pendingBadal} menunggu persetujuan.</p></div>
        {onNavigateToBadal && <button type="button" className={kepsekAction} onClick={onNavigateToBadal}>Kelola penugasan badal</button>}
      </div>
      <KepsekTable caption="Penugasan badal KBM hari ini" headers={['Kelas dan mapel', 'Guru terjadwal', 'Guru pengganti', 'Alasan dan status']} empty={!badalRows.length ? 'Tidak ada penugasan badal pada tanggal ini.' : undefined}>
        {badalRows.map(row => <tr key={row.schedule.id}>
          <KepsekCell><strong>{row.schedule.subject}</strong><p className={kepsekMuted + ' text-xs'}>{row.schedule.className} · {row.schedule.startTime} WIB</p></KepsekCell>
          <KepsekCell>{name(row.assignment?.originalTeacherId || row.originalTeacherId)}</KepsekCell>
          <KepsekCell>{name(row.assignment?.badalTeacherId || (row.isBadal ? row.teacherId : null))}</KepsekCell>
          <KepsekCell>{row.assignment ? assignmentLabel[row.assignment.status] : 'Tercatat pada presensi'}{row.assignment?.reason && <p className={kepsekMuted + ' text-xs'}>{row.assignment.reason}</p>}</KepsekCell>
        </tr>)}
      </KepsekTable>
    </section>}

    {detail && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={() => setDetail(null)}>
      <section className={kepsekPanel + ' max-h-[85vh] w-full max-w-lg overflow-y-auto p-5'} role="dialog" aria-modal="true" aria-labelledby="kepsek-session-title" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') setDetail(null); }}>
        <div className="flex items-start justify-between gap-3">
          <div><h2 id="kepsek-session-title" className="text-lg font-bold">{detail.schedule.subject}</h2><p className={kepsekMuted}>{detail.schedule.className} · {detail.schedule.startTime}–{detail.schedule.endTime} WIB</p></div>
          <button type="button" onClick={() => setDetail(null)} className={kepsekControl} autoFocus>Tutup</button>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className={kepsekMuted}>Guru bertugas</dt><dd>{name(detail.teacherId)}</dd>
          <dt className={kepsekMuted}>Presensi</dt><dd>{attendanceLabel(detail)}</dd>
          <dt className={kepsekMuted}>Jurnal</dt><dd>{journalLabel(detail)}</dd>
        </dl>
        {detail.journal && <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm dark:border-[#163832]">
          <p><strong>Materi:</strong> {detail.journal.topic || '—'}</p>
          {detail.journal.learningObjectives && <p><strong>Capaian:</strong> {detail.journal.learningObjectives}</p>}
          {detail.journal.classNotes && <p><strong>Catatan kelas:</strong> {detail.journal.classNotes}</p>}
        </div>}
      </section>
    </div>}

    {examBadal && <AssignExamBadalModal isOpen session={examBadal.session} proctor={examBadal.proctor} onClose={() => { setExamBadal(null); setExamRevision(i => i + 1); }} />}
  </div>;
};
