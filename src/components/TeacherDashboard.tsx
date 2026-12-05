import React, { useState, useEffect, useMemo } from 'react';
import { 
  Clock, 
  Calendar,
  MapPin, 
  CheckCircle2, 
  AlertCircle, 
  FileText, 
  CalendarOff,
  Lock,
  Camera,
  UserCheck
} from 'lucide-react';
import { toast } from 'sonner';
import { useHRIS } from '../context/HRISContext';
import { ClassSchedule, AttendanceRecord, ExamSession, ExamProctor } from '../types';
import { ClockInModal } from './ClockInModal';
import { JournalModal } from './JournalModal';
import { TeacherLeaveModal } from './TeacherLeaveModal';
import { GpsPermissionPromptModal } from './GpsPermissionPromptModal';
import { TeacherAvatar } from './TeacherAvatar';
import { UserProfileModal } from './UserProfileModal';
import { ExamReportModal } from './ExamReportModal';
import { preCheckDeviceGps, GpsPreCheckState } from '../services/geofenceService';
import { formatIndonesianDate, formatShortDate, getWibClock, parsePeriodPrefix, validateScheduleTimeWindow } from '../utils/formatters';
import { belongsToTeacher, buildTeacherHistory, getTeacherExamTasks, getTeacherSchedule } from '../lib/guru-dashboard-data';

export const TeacherDashboard: React.FC = () => {
  const { 
    currentUser, 
    schedules, 
    attendances, 
    dashboardDataError,
    refreshData,
    badalAssignments, 
    selectedPeriod, 
    academicSettings,
    examSessions,
    clockInExamProctor
  } = useHRIS();

  const daysOfWeek = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Ahad'] as const;
  const [previewDay, setPreviewDay] = useState<string | null>(null);
  const [currentTick, setCurrentTick] = useState<number>(Date.now);
  const now = useMemo(() => new Date(currentTick), [currentTick]);
  const { date: todayStr, weekday: realTodayName } = getWibClock(now);
  const selectedDay = previewDay || realTodayName;
  const viewingToday = selectedDay === realTodayName;

  // Ticker to refresh schedule status every 10 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTick(Date.now());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Modals state
  const [activeClockInSchedule, setActiveClockInSchedule] = useState<ClassSchedule | null>(null);
  const [cachedGpsCoords, setCachedGpsCoords] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [gpsPromptSchedule, setGpsPromptSchedule] = useState<ClassSchedule | null>(null);
  const [gpsPromptState, setGpsPromptState] = useState<GpsPreCheckState>('PERMISSION_BLOCKED');
  const [isPreCheckingGps, setIsPreCheckingGps] = useState(false);
  const [activeJournalData, setActiveJournalData] = useState<{
    attendance: AttendanceRecord;
    schedule: ClassSchedule;
  } | null>(null);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveTargetSchedule, setLeaveTargetSchedule] = useState<ClassSchedule | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Exam Module States
  const [activeExamReportData, setActiveExamReportData] = useState<{
    session: ExamSession;
    proctor: ExamProctor;
    attendance: AttendanceRecord;
  } | null>(null);
  const [isClockingInExam, setIsClockingInExam] = useState(false);

  const todaySchedules = useMemo(
    () => getTeacherSchedule(schedules, attendances, badalAssignments, academicSettings, currentUser.id, realTodayName, now),
    [schedules, attendances, badalAssignments, academicSettings, currentUser.id, realTodayName, now]
  );
  const daySchedules = viewingToday ? todaySchedules
    : getTeacherSchedule(schedules, attendances, badalAssignments, academicSettings, currentUser.id, selectedDay, now);
  const myExamTasksToday = useMemo(
    () => getTeacherExamTasks(examSessions, attendances, currentUser.id, todayStr),
    [examSessions, attendances, currentUser.id, todayStr]
  );

  const history = useMemo(
    () => buildTeacherHistory(attendances, schedules, currentUser.id, parsePeriodPrefix(selectedPeriod), todayStr),
    [attendances, schedules, currentUser.id, selectedPeriod, todayStr]
  );
  const pendingJournals = todaySchedules.filter(task => task.needsJournal);
  const openAttendance = todaySchedules.filter(task => task.canPresensi);
  const pendingBap = myExamTasksToday.filter(task => task.attendance?.clockInTime && !task.report).length;
  const upcoming = todaySchedules.find(task => task.time.status === 'TOO_EARLY' && !task.record && !task.external && !task.redirected && !task.blockedByOtherRecord);
  const nextAction = openAttendance.length
    ? `Presensi ${openAttendance[0].schedule.subject} dibuka sampai ${openAttendance[0].schedule.endTime} WIB.`
    : pendingJournals.length
    ? `Presensi ${pendingJournals[0].schedule.subject} sudah tercatat. Lengkapi jurnalnya hari ini.`
    : pendingBap
    ? 'Presensi ujian sudah tercatat. Lengkapi berita acara pengawasan.'
    : upcoming
    ? `Berikutnya: presensi ${upcoming.schedule.subject} dibuka pukul ${upcoming.time.allowedStartTime} WIB.`
    : 'Tidak ada presensi KBM yang sedang terbuka atau jurnal KBM yang perlu diisi saat ini.';

  const handleExamClockIn = async (session: ExamSession, proctor: ExamProctor) => {
    if (session.date !== getWibClock().date) return;
    setIsClockingInExam(true);
    try {
      let coords: { latitude: number; longitude: number } | undefined = undefined;
      if (navigator.geolocation) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, enableHighAccuracy: true });
          });
          coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        } catch (geoErr) {
          console.warn('Geolocation warning, proceeding:', geoErr);
        }
      }
      if (session.date !== getWibClock().date) {
        toast.warning('Tanggal tugas pengawasan sudah berganti (WIB).');
        return;
      }
      await clockInExamProctor(session.id, proctor.id, coords);
    } catch (err: any) {
      toast.error('Gagal Presensi Pengawas', { description: err.message });
    } finally {
      setIsClockingInExam(false);
    }
  };

  // Open the journal only after the server has returned the actual saved presensi.
  const handleClockInSuccess = (schedule: ClassSchedule, attendance: AttendanceRecord) => {
    setActiveClockInSchedule(null);
    if (!belongsToTeacher(attendance, currentUser.id) || attendance.scheduleId !== schedule.id ||
        attendance.date !== getWibClock().date || !attendance.clockInTime) return;
    setActiveJournalData({ attendance, schedule });
  };

  // Pre-check GPS and Time Window verification step when clicking "Absen"
  const handleInitiateClockIn = async (schedule: ClassSchedule) => {
    // Allow clock in per schedule (validation per schedule time window)

    const timeValidation = validateScheduleTimeWindow(schedule);
    if (!timeValidation.canClockIn) {
      toast.warning(timeValidation.message);
      return;
    }

    setIsPreCheckingGps(true);
    try {
      const checkResult = await preCheckDeviceGps();
      setIsPreCheckingGps(false);

      if (checkResult.state === 'PERMISSION_BLOCKED' || checkResult.state === 'LOCATION_DISABLED') {
        setGpsPromptSchedule(schedule);
        setGpsPromptState(checkResult.state);
      } else {
        // Ready or prompt supported - cache coordinates so ClockInModal doesn't re-lock
        if (checkResult.coords) {
          setCachedGpsCoords({
            latitude: checkResult.coords.latitude,
            longitude: checkResult.coords.longitude,
            accuracy: checkResult.coords.accuracy,
          });
        }
        setActiveClockInSchedule(schedule);
      }
    } catch {
      setIsPreCheckingGps(false);
      setActiveClockInSchedule(schedule);
    }
  };

  return (
    <div className="space-y-5">
      {/* Clean Teacher Header (Minimalist & Modern, No Money Figures) */}
      <div className="bqa-card p-6 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* Interactive Profile Avatar with Camera Badge */}
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="relative group shrink-0 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600"
              aria-label="Ubah foto profil"
            >
              <TeacherAvatar teacher={currentUser} size="xl" />
              <div className="absolute -bottom-1 -right-1 p-1 bg-[#163832] group-hover:bg-[#0B2B26] text-white rounded-full shadow-xs border-2 border-white transition-transform group-hover:scale-110">
                <Camera className="w-3 h-3" />
              </div>
            </button>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-display font-bold text-[#051F20] dark:text-[#DAF1DE]">
                  {currentUser?.name || 'Asatidz'}
                </h1>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-[8px] bg-[#DAF1DE] text-[#163832] border border-[#8EB69B]/30 uppercase tracking-wider">
                  Unit {currentUser?.unit || 'Pesantren'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-[#8EB69B] font-medium mt-0.5">
                {currentUser?.position || 'Pengajar'} • NIP: {currentUser?.nip || '-'}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] text-xs font-bold bg-slate-50 hover:bg-slate-100 text-[#051F20] transition-colors border border-slate-200 cursor-pointer shadow-xs uppercase tracking-wider"
            >
              <Camera className="w-3.5 h-3.5 text-[#163832]" />
              <span>Foto Profil</span>
            </button>

            <button
              onClick={() => {
                setLeaveTargetSchedule(null);
                setShowLeaveModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 transition-colors border border-amber-200 cursor-pointer shadow-xs uppercase tracking-wider"
            >
              <CalendarOff className="w-3.5 h-3.5 text-amber-600" />
              <span>Ajukan Izin</span>
            </button>
          </div>
        </div>
      </div>

      {dashboardDataError ? (
        <div role="alert" className="bqa-card border-l-4 border-l-amber-600 p-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-[#DAF1DE]">Data dashboard belum bisa dimuat</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#8EB69B]">Segarkan untuk memuat jadwal, presensi, dan jurnal dari server.</p>
          <button type="button" onClick={() => void refreshData()} className="mt-3 rounded-lg bg-[#163832] px-3 py-2 text-sm font-semibold text-white">Coba lagi</button>
        </div>
      ) : <>
      <section aria-labelledby="guru-today" className="bqa-card p-5 sm:p-6 border-l-4 border-l-emerald-600">
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-emerald-300">{formatIndonesianDate(todayStr)} · WIB</p>
            <h2 id="guru-today" className="mt-1 text-lg font-bold text-slate-900 dark:text-[#DAF1DE]">Agenda hari ini</h2>
            <p className="mt-1 text-sm text-slate-700 dark:text-[#DAF1DE]">{nextAction}</p>
          </div>
          <a href="#jadwal-kbm-guru" onClick={() => setPreviewDay(null)}
            className="shrink-0 rounded-lg bg-[#163832] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0B2B26] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
            Lihat jadwal KBM
          </a>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Jadwal KBM hari ini', value: todaySchedules.length },
            { label: 'Presensi KBM terbuka', value: openAttendance.length },
            { label: 'Jurnal KBM perlu diisi', value: pendingJournals.length },
            { label: 'Tugas pengawasan ujian', value: myExamTasksToday.length },
          ].map(metric => (
            <div key={metric.label} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#163832] dark:bg-[#0B2B26]">
              <dt className="text-xs font-medium text-slate-600 dark:text-[#8EB69B]">{metric.label}</dt>
              <dd className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-[#DAF1DE]">{metric.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Tugas Pengawasan Ujian Hari Ini (UTS / UAS) */}
      {myExamTasksToday.length > 0 && (
        <div className="bqa-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-[#163832] pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  Tugas Pengawasan Ujian Hari Ini
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold font-mono">
                    {myExamTasksToday.length} Sesi
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-emerald-400/70">
                  Presensi kehadiran di lokasi ruang ujian dan isi Berita Acara (BAP).
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myExamTasksToday.map(({ session: sess, proctor: myProctor, attendance: att, report: rep }) => {
              const isBadal = myProctor.replacementTeacherId === currentUser.id;
              const isCompleted = !!rep;
              const isClockedIn = !!att?.clockInTime;

              return (
                <div
                  key={myProctor.id}
                  className={`rounded-2xl border p-4.5 transition-all flex flex-col justify-between space-y-3 shadow-xs ${
                    isCompleted
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800'
                      : isClockedIn
                      ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-300 dark:border-blue-800'
                      : 'bg-white dark:bg-[#0B2B26] border-slate-200 dark:border-[#163832]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                          {sess.sessionName}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#163832] text-slate-600 dark:text-emerald-300 font-semibold">
                          {sess.durationMinutes} Menit
                        </span>
                        {isBadal && (
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1">
                            <UserCheck className="w-3 h-3" /> Badal
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                        {sess.subject}
                      </h4>
                      <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-emerald-400/80 mt-1">
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">Kelas: {sess.targetClass}</span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-rose-500" /> {sess.roomName}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-slate-800 dark:text-emerald-200 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{sess.startTime} - {sess.endTime}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-0.5">WIB</span>
                    </div>
                  </div>

                  {/* Attendance & BAP Actions */}
                  <div className="pt-3 border-t border-slate-100 dark:border-[#163832]/80 flex items-center justify-between gap-2">
                    {isCompleted ? (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-bold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Pengawasan Selesai & BAP Terisi (Hadir: {rep?.presentCount ?? '-'} santri)</span>
                      </div>
                    ) : isClockedIn && att ? (
                      <div className="flex items-center justify-between w-full gap-2">
                        <div className="text-xs">
                          <div className="font-bold text-blue-700 dark:text-blue-300">
                            ✓ Hadir Jam {att.clockInTime}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-emerald-400/70">
                            {att.lateCategory === 'TEPAT_WAKTU' ? (
                              <span className="text-emerald-600 font-semibold">Tepat Waktu (≤5 mnt)</span>
                            ) : (
                              <span className="text-rose-600 font-semibold">Terlambat {att.lateMinutes} mnt</span>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() => setActiveExamReportData({
                            session: sess,
                            proctor: myProctor,
                            attendance: att
                          })}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Isi Berita Acara (BAP)</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between w-full gap-2">
                        <div className="text-[11px] text-slate-500 dark:text-emerald-400/70">
                          Toleransi: ≤5 mnt tanpa potongan
                        </div>
                        <button
                          disabled={isClockingInExam}
                          onClick={() => handleExamClockIn(sess, myProctor)}
                          className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-amber-900/20 cursor-pointer flex items-center gap-1.5"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{isClockingInExam ? 'Memverifikasi...' : 'Presensi Pengawas Ujian'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sesi KBM Hari Ini & Jadwal */}
      <section id="jadwal-kbm-guru" aria-labelledby="guru-kbm-heading" className="bqa-card scroll-mt-20 p-4 sm:p-6 space-y-4 transition-colors">
        {/* Day Selector Bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#163832]">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="guru-kbm-heading" className="text-lg font-display font-bold text-[#051F20] dark:text-[#DAF1DE]">
                Jadwal & Presensi KBM
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-[8px] bg-slate-100 dark:bg-[#163832] text-[#051F20] dark:text-[#DAF1DE] uppercase tracking-wider">
                {viewingToday ? 'Hari ini' : `Pratinjau ${selectedDay}`}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-[#8EB69B]">
              {viewingToday ? 'Presensi dan jurnal di bawah ini untuk tanggal hari ini (WIB).'
                : 'Jadwal mingguan. Presensi, jurnal, dan tugas Badal per tanggal tidak ditampilkan di pratinjau.'}
            </p>
          </div>

          <div className="flex flex-wrap bg-slate-50 dark:bg-[#0B2B26] p-1.5 rounded-[12px] border border-slate-200 dark:border-[#163832] max-w-full gap-1">
            {daysOfWeek.map((day) => {
              const isToday = day === realTodayName;
              return (
                <button
                  key={day}
                  onClick={() => setPreviewDay(isToday ? null : day)}
                  aria-pressed={selectedDay === day}
                  aria-current={isToday ? 'date' : undefined}
                  className={`px-3 py-1.5 rounded-[8px] text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 uppercase tracking-wider ${
                    selectedDay === day
                      ? 'bg-[#163832] dark:bg-[#8EB69B] text-[#DAF1DE] dark:text-[#051F20] shadow-xs'
                      : 'text-[#8EB69B] hover:text-[#051F20] dark:hover:text-[#DAF1DE]'
                  }`}
                >
                  <span>{day}</span>
                  {isToday && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#DAF1DE] dark:bg-[#051F20] shrink-0" title="Hari Ini" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Academic Exam Mode Active Banner (if user's unit is in UTS / UAS) */}
        {currentUser?.unit && (
          (currentUser.unit === 'PESANTREN' && (academicSettings?.pesantrenMode || 'REGULER') !== 'REGULER') ||
          (currentUser.unit === 'SMP' && (academicSettings?.smpMode || 'REGULER') !== 'REGULER') ||
          (currentUser.unit === 'MA' && (academicSettings?.maMode || 'REGULER') !== 'REGULER') ||
          (currentUser.unit === 'UMUM' && ((academicSettings?.pesantrenMode || 'REGULER') !== 'REGULER' || (academicSettings?.smpMode || 'REGULER') !== 'REGULER' || (academicSettings?.maMode || 'REGULER') !== 'REGULER'))
        ) && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <div>
              <span className="font-bold">Mode Ujian Aktif: </span>
              <span>Jadwal reguler unit yang memasuki mode ujian tidak ditampilkan. Lihat tugas pengawasan yang ditugaskan untuk hari ini di atas.</span>
            </div>
          </div>
        )}

        {/* Schedule Cards */}
        {daySchedules.length === 0 ? (
          <div className="text-center py-8 px-4 bg-slate-50 dark:bg-[#0f1a15]/60 dark:bg-[#0e1713] rounded-xl border border-dashed border-slate-200 dark:border-emerald-900/40">
            <p className="text-xs text-slate-600 dark:text-emerald-300">
              Tidak ada jadwal mengajar pada hari <strong>{selectedDay}</strong>.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {daySchedules.map(({ schedule, record: att, journal, badal: badalInfo, redirected: isSubstituted,
              external, blockedByOtherRecord, time: timeValidation, needsJournal: isClockedInNoJournal, canPresensi }) => {
              const isBadalForMe = badalInfo?.badalTeacherId === currentUser.id;
              const isCompleted = !!journal;
              const isIzin = att?.status === 'IZIN';
              const isSakit = att?.status === 'SAKIT';
              const isAlpa = att?.status === 'ALPA';
              const isClosed = blockedByOtherRecord || (att?.status === 'SELESAI' && !isCompleted && !isClockedInNoJournal);
              const isNotPresent = !att || (!att.clockInTime && ['BELUM_HADIR', 'GURU_BADAL'].includes(att.status));
              const ownAttendance = att && { ...att, journal, ...(isClockedInNoJournal ? { status: 'HADIR_JURNAL_KOSONG' as const } : {}) };

              return (
                <div
                  key={schedule.id}
                  className={`rounded-2xl border p-4 transition-all flex flex-col justify-between ${
                    isCompleted
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/40'
                      : isClockedInNoJournal
                      ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/40'
                      : isSakit
                      ? 'bg-amber-50/50 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800/50'
                      : isIzin
                      ? 'bg-sky-50/50 dark:bg-sky-950/25 border-sky-300 dark:border-sky-800/50'
                      : isSubstituted
                      ? 'bg-slate-50 dark:bg-[#0B2B26] border-slate-200 dark:border-[#163832] opacity-75'
                      : canPresensi
                      ? 'bg-white dark:bg-[#163832] border-emerald-300 dark:border-[#8EB69B] shadow-xs'
                      : 'bg-white dark:bg-[#0B2B26] border-slate-200/90 dark:border-[#163832]'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Header line of card */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1a2d24] text-slate-700 dark:text-emerald-200 border border-slate-200/60 dark:border-emerald-800/40">
                          {schedule.className}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#1a2d24] text-slate-600 dark:text-emerald-300/80 border border-slate-200/60 dark:border-emerald-800/40">
                          {schedule.hours} JP
                        </span>
                        {isBadalForMe && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/40">
                            Tugas Badal
                          </span>
                        )}
                        {schedule.scheduleType === 'UTS' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800/40">
                            Pengawas UTS
                          </span>
                        )}
                        {schedule.scheduleType === 'UAS' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-800/40">
                            Pengawas UAS
                          </span>
                        )}
                      </div>

                      {/* Status Tag */}
                      {external ? (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Presensi di Tahfidz</span>
                      ) : isCompleted ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Selesai & Terkunci
                        </span>
                      ) : isClockedInNoJournal ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          <AlertCircle className="w-3.5 h-3.5" /> Jurnal Belum Diisi
                        </span>
                      ) : isSakit ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          <AlertCircle className="w-3.5 h-3.5" /> Sakit (Terkunci)
                        </span>
                      ) : isIzin ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                          <CalendarOff className="w-3.5 h-3.5" /> Izin (Terkunci)
                        </span>
                      ) : isSubstituted ? (
                        <span className="text-[11px] text-slate-500 dark:text-emerald-400/60">
                          Dialihkan ke Badal
                        </span>
                      ) : isAlpa || isClosed ? (
                        <span className="text-xs font-semibold text-slate-700 dark:text-[#DAF1DE]">{isAlpa ? 'Alpa (tercatat)' : 'Presensi terkunci'}</span>
                      ) : canPresensi ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Waktu Absen Aktif
                        </span>
                      ) : timeValidation.status === 'TOO_EARLY' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          <Lock className="w-3.5 h-3.5" /> Buka {timeValidation.allowedStartTime}
                        </span>
                      ) : timeValidation.status === 'EXPIRED' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 dark:text-rose-400">
                          <AlertCircle className="w-3.5 h-3.5" /> Waktu Berakhir
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-500 dark:text-emerald-400/60">
                          Jadwal {schedule.dayOfWeek}
                        </span>
                      )}
                    </div>

                    {/* Subject title */}
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-[#DAF1DE]">
                        {schedule.subject}
                      </h3>
                      <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-[#8EB69B] mt-1">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {schedule.startTime} - {schedule.endTime} WIB
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" /> {schedule.room}
                        </span>
                      </div>
                    </div>

                    {/* Clock-in / Leave info if exists */}
                    {att && (
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B2B26] text-xs text-slate-600 dark:text-[#DAF1DE] flex flex-col gap-1 border border-slate-100 dark:border-[#163832]">
                        {att.clockInTime && (
                          <div className="flex items-center justify-between">
                            <span>Waktu Absen: <strong>{att.clockInTime} WIB</strong></span>
                            {journal?.topic && (
                              <span className="truncate max-w-[140px] text-slate-500 dark:text-[#8EB69B]">
                                {journal.topic}
                              </span>
                            )}
                          </div>
                        )}
                        {att.notes && (
                          <p className="text-[11px] text-slate-600 dark:text-[#8EB69B] italic">
                            Catatan: {att.notes}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#163832]">
                    {external ? (
                      <div>
                        <button
                          disabled
                          className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-emerald-50 dark:bg-[#163832] text-emerald-600 dark:text-[#8EB69B] border border-emerald-200 dark:border-[#0B2B26] flex items-center justify-center gap-1.5 cursor-not-allowed opacity-90"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Terintegrasi Aplikasi Tahfidz</span>
                        </button>
                        <p className="text-[10px] text-center text-slate-400 dark:text-[#8EB69B] mt-1">
                          Lakukan presensi melalui aplikasi Tahfidz, bukan di jadwal HRIS.
                        </p>
                      </div>
                    ) : (
                      <>
                        {isNotPresent && !isCompleted && !isSubstituted && !isClosed && (
                          <div>
                            {canPresensi ? (
                              <button
                                onClick={() => handleInitiateClockIn(schedule)}
                                disabled={isPreCheckingGps}
                                className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-[#163832] hover:bg-[#0B2B26] dark:bg-[#8EB69B] dark:hover:bg-[#DAF1DE] text-white dark:text-[#051F20] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-75"
                              >
                                <Clock className="w-3.5 h-3.5" />
                                <span>{isPreCheckingGps ? 'Memeriksa GPS...' : 'Absen Sekarang'}</span>
                              </button>
                            ) : timeValidation.status === 'TOO_EARLY' ? (
                              <div>
                                <button
                                  disabled
                                  className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[#163832] text-slate-500 dark:text-[#8EB69B] border border-slate-200 dark:border-[#0B2B26] flex items-center justify-center gap-1.5 cursor-not-allowed opacity-80"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>Belum Waktunya (Buka {timeValidation.allowedStartTime})</span>
                                </button>
                                <p className="text-[10px] text-center text-slate-400 dark:text-[#8EB69B] mt-1">
                                  Dibuka 15 mnt sebelum sesi ({timeValidation.allowedStartTime} - {schedule.endTime} WIB)
                                </p>
                              </div>
                            ) : timeValidation.status === 'EXPIRED' ? (
                              <div>
                                <button
                                  disabled
                                  className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-rose-50/70 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40 flex items-center justify-center gap-1.5 cursor-not-allowed opacity-85"
                                >
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  <span>Waktu Absen Telah Berakhir</span>
                                </button>
                                <p className="text-[10px] text-center text-rose-500/80 dark:text-rose-400/80 mt-1">
                                  Sesi KBM telah selesai (Pukul {schedule.endTime} WIB)
                                </p>
                              </div>
                            ) : (
                              <button
                                disabled
                                className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[#163832] text-slate-400 dark:text-[#8EB69B] border border-slate-200 dark:border-[#0B2B26] flex items-center justify-center gap-1.5 cursor-not-allowed"
                              >
                                <Clock className="w-3.5 h-3.5" />
                                <span>Hanya Aktif di Hari {schedule.dayOfWeek}</span>
                              </button>
                            )}
                          </div>
                        )}

                        {isClockedInNoJournal && ownAttendance && (
                          <button
                            onClick={() => setActiveJournalData({ attendance: ownAttendance, schedule })}
                            className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Isi Jurnal Mengajar Sekarang</span>
                          </button>
                        )}

                        {isCompleted && ownAttendance && (
                          <button
                            onClick={() => setActiveJournalData({ attendance: ownAttendance, schedule })}
                            className="w-full py-1.5 px-3 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#163832] hover:bg-slate-200 dark:hover:bg-[#0B2B26] text-slate-700 dark:text-[#DAF1DE] transition-colors flex items-center justify-center gap-1.5 border border-slate-200 dark:border-[#0B2B26] cursor-pointer shadow-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#8EB69B]" />
                            <span>Presensi Selesai - Lihat Jurnal</span>
                          </button>
                        )}
                      </>
                    )}

                    {(isIzin || isSakit) && (
                      <div className="text-center py-1 bg-slate-50 dark:bg-[#0B2B26] rounded-xl border border-slate-100 dark:border-[#163832]">
                        <span className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                          Status {isSakit ? 'Sakit' : 'Izin'} tercatat
                        </span>
                      </div>
                    )}

                    {isSubstituted && (
                      <p className="text-xs text-slate-400 dark:text-[#8EB69B] italic text-center py-1">
                        Sesi dialihkan ke Guru Badal ({badalInfo?.reason})
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <TeacherHistory history={history} period={selectedPeriod} today={todayStr}
        onJournal={(attendance, schedule) => setActiveJournalData({ attendance, schedule })} />
      </>}

      {/* GPS Permission Prompt Modal (Polite & Non-intrusive) */}
      <GpsPermissionPromptModal
        isOpen={!!gpsPromptSchedule}
        schedule={gpsPromptSchedule}
        initialState={gpsPromptState}
        onClose={() => setGpsPromptSchedule(null)}
        onGpsGranted={(sched, coords) => {
          setGpsPromptSchedule(null);
          if (coords) {
            setCachedGpsCoords({
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy: coords.accuracy,
            });
          }
          setActiveClockInSchedule(sched);
        }}
      />

      {/* Clock In Modal */}
      {activeClockInSchedule && (
        <ClockInModal
          schedule={activeClockInSchedule}
          teacher={currentUser}
          initialCoordinates={cachedGpsCoords}
          onClose={() => setActiveClockInSchedule(null)}
          onSuccess={handleClockInSuccess}
        />
      )}

      {/* Journal Modal */}
      {activeJournalData && (
        <JournalModal
          attendance={activeJournalData.attendance}
          schedule={activeJournalData.schedule}
          teacher={currentUser}
          onClose={() => setActiveJournalData(null)}
          onSuccess={() => setActiveJournalData(null)}
        />
      )}

      {/* Teacher Leave / Izin Modal */}
      <TeacherLeaveModal
        isOpen={showLeaveModal}
        onClose={() => {
          setShowLeaveModal(false);
          setLeaveTargetSchedule(null);
        }}
        initialSchedule={leaveTargetSchedule}
        selectedDateInitial={todayStr}
      />

      {/* Exam Report Modal (Berita Acara Pengawasan) */}
      {activeExamReportData && (
        <ExamReportModal
          isOpen={!!activeExamReportData}
          onClose={() => setActiveExamReportData(null)}
          session={activeExamReportData.session}
          proctor={activeExamReportData.proctor}
          attendance={activeExamReportData.attendance}
        />
      )}

      {/* User Profile Modal */}
      <UserProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
      />
    </div>
  );
};


function TeacherHistory({ history, period, today, onJournal }: {
  history: ReturnType<typeof buildTeacherHistory>;
  period: string;
  today: string;
  onJournal: (attendance: AttendanceRecord, schedule: ClassSchedule) => void;
}) {
  const [limit, setLimit] = useState(10);
  useEffect(() => setLimit(10), [period]);
  const max = Math.max(1, ...history.ranges.flatMap(row => [row.presence, row.journals]));
  const hasActivity = history.presence > 0 || history.journals > 0;
  const presensiWithoutJournal = history.rows.filter(row => row.present && !row.journal).length;
  const describeHistoryRecord = (record: AttendanceRecord, present: boolean) => {
    if (present) return 'Hadir';
    if (record.status === 'IZIN') return 'Izin';
    if (record.status === 'SAKIT') return 'Sakit';
    if (record.status === 'ALPA') return 'Alpa';
    return 'Presensi tidak tercatat';
  };

  return (
    <section aria-labelledby="guru-history-heading" className="bqa-card overflow-hidden">
      <div className="p-4 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">{period}</p>
        <h2 id="guru-history-heading" className="mt-1 text-lg font-bold text-slate-900 dark:text-[#DAF1DE]">Riwayat presensi dan jurnal saya</h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-[#8EB69B]">
          Catatan KBM reguler pada periode yang dipilih. Pengawasan ujian tidak termasuk.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            { name: 'Sesi presensi tercatat', value: history.presence },
            { name: 'Jurnal terisi', value: history.journals },
            { name: 'Hari hadir', value: history.presentDays },
          ].map(stat => (
            <div className="flex flex-col rounded-xl border border-slate-200 px-3 py-2.5 dark:border-[#163832]" key={stat.name}>
              <strong className="text-xl tabular-nums text-slate-900 dark:text-[#DAF1DE]">{stat.value}</strong>
              <span className="text-xs text-slate-600 dark:text-[#8EB69B]">{stat.name}</span>
            </div>
          ))}
        </div>
        {history.presence > 0 && (
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-[#DAF1DE]">
            {presensiWithoutJournal ? `${presensiWithoutJournal} dari ${history.presence} sesi dengan presensi belum memiliki jurnal.`
              : 'Semua sesi dengan presensi tercatat sudah memiliki jurnal.'}
          </p>
        )}
        {hasActivity && (
          <figure aria-labelledby="guru-activity-chart" className="mt-5 rounded-xl border border-slate-200 p-3 sm:p-4 dark:border-[#163832]">
            <figcaption id="guru-activity-chart" className="font-semibold text-sm text-slate-900 dark:text-[#DAF1DE]">
              Aktivitas menurut rentang tanggal
            </figcaption>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-[#8EB69B]">Jumlah sesi tercatat, bukan jumlah jadwal atau persentase keterisian.</p>
            <div className="mt-3 space-y-2.5">
              {history.ranges.map(row => (
                <dl key={row.from} className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-2 text-xs sm:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-4">
                  <dt className="row-span-2 text-slate-700 tabular-nums font-semibold dark:text-[#DAF1DE] sm:row-span-1">{row.from === row.to ? row.from : `${row.from}–${row.to}`}</dt>
                  {[
                    { label: 'Presensi', value: row.presence, color: 'bg-emerald-700 dark:bg-emerald-400' },
                    { label: 'Jurnal', value: row.journals, color: 'bg-blue-700 dark:bg-blue-400' },
                  ].map(series => (
                    <dd className="grid grid-cols-[3.25rem_minmax(0,1fr)_2.25rem] items-center gap-1.5 text-slate-700 dark:text-[#DAF1DE]" key={series.label}>
                      <span>{series.label}</span>
                      <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-[#163832]">
                        <span className={`block h-full rounded-full ${series.color}`} style={{ width: `${100 * series.value / max}%` }} />
                      </span>
                      <span className="text-right font-semibold tabular-nums">{series.value}</span>
                    </dd>
                  ))}
                </dl>
              ))}
            </div>
          </figure>
        )}
      </div>

      {history.rows.length === 0 ? (
        <p className="border-t border-slate-200 px-4 py-5 text-sm text-slate-600 dark:border-[#163832] dark:text-[#8EB69B]">
          Belum ada catatan presensi atau jurnal untuk periode ini.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-emerald-600" tabIndex={0}
            role="region" aria-label="Tabel riwayat KBM saya">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-600 dark:bg-[#0B2B26] dark:text-[#8EB69B]">
                <tr>
                  {['Tanggal', 'Mata pelajaran dan kelas', 'Presensi', 'Jurnal', 'Tindakan'].map(title =>
                    <th key={title} scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">{title}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#163832]">
                {history.rows.slice(0, limit).map(({ record, schedule, journal, present }) => {
                  const canComplete = !!schedule && present && !!record.clockInTime && record.date === today && !journal;
                  const attendance = { ...record, journal, ...(canComplete ? { status: 'HADIR_JURNAL_KOSONG' as const } : {}) };
                  return (
                    <tr key={record.id} className="text-slate-700 dark:text-[#DAF1DE]">
                      <td className="px-4 py-3 font-medium whitespace-nowrap"><time dateTime={record.date}>{formatShortDate(record.date)}</time></td>
                      <td className="min-w-36 px-4 py-3">
                        <strong className="block">{schedule?.subject || 'Jadwal tidak tersedia'}</strong>
                        {schedule && <span className="text-slate-600 dark:text-[#8EB69B]">{schedule.className} · {schedule.unit}</span>}
                        {record.isBadal && <span className="ml-1 text-purple-700 dark:text-purple-300">Badal</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium">{describeHistoryRecord(record, present)}</span>
                        {present && record.clockInTime && <p className="whitespace-nowrap text-slate-600 dark:text-[#8EB69B]">{record.clockInTime} WIB</p>}
                      </td>
                      <td className="min-w-36 px-4 py-3">{journal
                        ? <><span className="font-semibold text-emerald-700 dark:text-emerald-300">Terisi</span><p className="mt-0.5 line-clamp-2">{journal.topic}</p></>
                        : present ? <span className="text-amber-800 dark:text-amber-300">Belum diisi</span> : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {schedule && (journal || canComplete) && (
                          <button type="button" className="whitespace-nowrap font-semibold text-emerald-800 underline underline-offset-2 dark:text-emerald-300"
                            onClick={() => onJournal(attendance, schedule)}>
                            {journal ? 'Lihat jurnal' : 'Isi jurnal'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-[#163832] dark:text-[#8EB69B]">
            <span>Menampilkan {Math.min(limit, history.rows.length)} dari {history.rows.length} catatan</span>
            {history.rows.length > limit && (
              <button type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-emerald-800 dark:border-emerald-800 dark:text-emerald-300"
                onClick={() => setLimit(value => value + 10)}>
                Tampilkan 10 lagi
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
