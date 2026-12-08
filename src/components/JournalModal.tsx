import React, { useState, useEffect } from 'react';
import { 
  X, 
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  BookOpen,
  UserCheck,
  Lock
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { AttendanceRecord, ClassSchedule, Teacher, StudentAttendance } from '../types';
import { useHRIS } from '../context/HRISContext';
import { formatIndonesianDate } from '../utils/formatters';
import { toast } from 'sonner';
import { isStudentAttendanceStatus, STUDENT_ATTENDANCE_STATUSES, summarizeStudentAttendance, type StudentAttendanceStatus } from '../lib/student-journal-attendance';

const attendanceLabels: Record<StudentAttendanceStatus, string> = { HADIR: 'Hadir', SAKIT: 'Sakit', IZIN: 'Izin', ALPA: 'Alpa' };
type RosterRow = { id: string; name: string; status?: string };
type RosterResult = { attendanceId: string; rows?: RosterRow[]; recorded?: boolean; error?: string };

interface JournalModalProps {
  attendance?: AttendanceRecord | null;
  schedule: ClassSchedule;
  teacher?: Teacher | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const JournalModal: React.FC<JournalModalProps> = ({
  attendance,
  schedule,
  teacher,
  onClose,
  onSuccess,
}) => {
  const { attendances, currentUser, submitJournal, teachers, badalAssignments } = useHRIS();

  const resolvedAttendance = attendance || attendances.find(
    (a) => a.scheduleId === schedule.id && a.date === new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date())
  );

  const todayStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const isPastShift = resolvedAttendance?.date ? resolvedAttendance.date < todayStr : false;
  const existingJournal = resolvedAttendance?.journal;
  const isAlreadyFinished = resolvedAttendance?.status === 'SELESAI' || !!existingJournal;
  const isReadOnly = isAlreadyFinished || isPastShift;
  const isExpired = isPastShift;
  const isExpiredUnfilled = isExpired && !existingJournal;

  const activeBadal = badalAssignments.find(
    (b) => b.scheduleId === schedule.id && (b.date === todayStr || !b.date) && (b.status === 'APPROVED' || b.status === 'COMPLETED')
  );
  const isBadalForMe = (activeBadal && activeBadal.badalTeacherId === (teacher?.id || currentUser?.id)) || (resolvedAttendance?.isBadal && resolvedAttendance.actualTeacherId === (teacher?.id || currentUser?.id));
  const originalTeacher = activeBadal ? teachers.find((t) => t.id === activeBadal.originalTeacherId) : (schedule.teacherId !== (teacher?.id || currentUser?.id) ? teachers.find((t) => t.id === schedule.teacherId) : null);

  const [topic, setTopic] = useState(existingJournal?.topic || '');
  const [learningObjectives, setLearningObjectives] = useState(
    existingJournal?.learningObjectives || ''
  );
  const [classNotes, setClassNotes] = useState(existingJournal?.classNotes || '');
  const [assignmentGiven, setAssignmentGiven] = useState(
    existingJournal?.assignmentGiven || ''
  );

  const [manualAttendance, setManualAttendance] = useState<StudentAttendance>({
    totalStudents: 0, presentCount: 0, sickCount: 0, permittedCount: 0, absentCount: 0,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<RosterResult>();
  const [retryRoster, setRetryRoster] = useState(0);
  const [statuses, setStatuses] = useState<Record<string, StudentAttendanceStatus>>({});
  const attendanceId = resolvedAttendance?.id;
  const shouldLoadRoster = Boolean(attendanceId && (existingJournal || !isReadOnly));

  useEffect(() => {
    if (!attendanceId || !shouldLoadRoster) return;
    const controller = new AbortController();
    fetch(`/api/journals/student-roster/${encodeURIComponent(attendanceId)}`, { signal: controller.signal })
      .then(async res => {
        const payload = await res.json();
        if (!res.ok || !Array.isArray(payload.data)) throw new Error(payload.error || 'Daftar santri gagal dimuat.');
        if (controller.signal.aborted) return;
        setStatuses({});
        setResult({ attendanceId, rows: payload.data, recorded: payload.recorded === true });
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ attendanceId, error: error instanceof Error ? error.message : 'Daftar santri gagal dimuat.' });
      });
    return () => controller.abort();
  }, [attendanceId, retryRoster, shouldLoadRoster]);

  const roster = result?.attendanceId === attendanceId && shouldLoadRoster ? result : undefined;
  const rows = roster?.rows ?? [];
  const detailedAttendance = rows.map(row => ({
    studentId: row.id,
    name: row.name,
    status: isReadOnly ? row.status : statuses[row.id],
  }));
  const studentAttendancesList = detailedAttendance.flatMap(row =>
    isStudentAttendanceStatus(row.status) ? [{ studentId: row.studentId, status: row.status }] : []);
  const studentAttendance = isReadOnly
    ? existingJournal?.studentAttendance ?? manualAttendance
    : rows.length ? summarizeStudentAttendance(studentAttendancesList, rows.length) : manualAttendance;
  const unfilled = rows.length - studentAttendancesList.length;
  const manualAllowed = !isReadOnly && Boolean(roster?.rows && rows.length === 0);
  const summaryFields = [
    { key: 'totalStudents', title: 'Total', color: 'bg-slate-50 text-slate-800 dark:bg-slate-800 dark:text-slate-100' },
    { key: 'presentCount', title: 'Hadir', color: 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' },
    { key: 'sickCount', title: 'Sakit', color: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
    { key: 'permittedCount', title: 'Izin', color: 'bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200' },
    { key: 'absentCount', title: 'Alpa', color: 'bg-rose-50 text-rose-900 dark:bg-rose-950 dark:text-rose-200' },
  ] as const;

  const handleFillSample = () => {
    if (isReadOnly || !schedule) return;
    const subj = schedule.subject || '';
    if (subj.toLowerCase().includes('nahwu') || subj.toLowerCase().includes('sharaf') || subj.toLowerCase().includes('kitab')) {
      setTopic('Pembahasan Bab I’rab & Pembagian I’rab (Kitab Jurumiyyah)');
      setLearningObjectives('Santri dapat menyebutkan 4 macam i’rab dan tanda-tanda aslinya secara tepat.');
      setClassNotes('Santri menyimak dengan khidmat, mampu melafalkan nadhom kaidah dengan baik.');
      setAssignmentGiven('Hafalan bait kaidah i’rab halaman 14-16 disetor pada pertemuan berikutnya.');
    } else if (subj.toLowerCase().includes('tahfidz') || subj.toLowerCase().includes('tajwid') || subj.toLowerCase().includes('qur')) {
      setTopic('Setoran Hafalan Baru Surah Al-Mulk ayat 1-15 & Kaidah Ghunnah');
      setLearningObjectives('Penyempurnaan makharijul huruf ‘Ain, Ha, dan konsistensi mad thabi’i 2 harakat.');
      setClassNotes('Alhamdulillah mayoritas mutqin, 3 santri perlu bimbingan khusus ayat 10-12.');
      setAssignmentGiven('Muraja’ah mandiri bakda Maghrib.');
    } else {
      setTopic(`Penyampaian Materi: ${subj} Bab 3`);
      setLearningObjectives('Santri mampu memahami konsep dasar dan mempraktikkannya.');
      setClassNotes('KBM berjalan tertib, santri aktif bertanya.');
      setAssignmentGiven('Mengerjakan latihan soal halaman 45.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) {
      onClose();
      return;
    }
    if (!topic.trim()) {
      toast.error('Mohon isi pokok materi KBM terlebih dahulu.');
      return;
    }

    if (!roster?.rows) {
      toast.error('Tunggu daftar santri berhasil dimuat sebelum menyimpan jurnal.');
      return;
    }
    if (unfilled) {
      toast.error(`Masih ada ${unfilled} santri yang belum dipilih statusnya.`);
      return;
    }
    if (manualAllowed && studentAttendance.presentCount + studentAttendance.sickCount +
      studentAttendance.permittedCount + studentAttendance.absentCount > studentAttendance.totalStudents) {
      toast.error('Jumlah status kehadiran tidak boleh melebihi jumlah santri.');
      return;
    }

    setIsSubmitting(true);
    try {
      const targetAttId = resolvedAttendance?.id;
      if (!targetAttId || !resolvedAttendance?.clockInTime) {
        toast.error('Lakukan presensi GPS pada jadwal ini sebelum menyimpan jurnal.');
        setIsSubmitting(false);
        return;
      }

      const success = await submitJournal(targetAttId, {
        scheduleId: schedule.id,
        date: resolvedAttendance?.date || todayStr,
        teacherId: teacher?.id || currentUser?.id || schedule.teacherId,
        topic: topic.trim(),
        learningObjectives: learningObjectives.trim() || undefined,
        classNotes: classNotes.trim() || undefined,
        assignmentGiven: assignmentGiven.trim() || undefined,
        studentAttendance,
        studentAttendancesList,
        studentAttendanceReviewed: studentAttendancesList.length > 0,
      });

      if (success) {
        try {
          confetti({
            particleCount: 50,
            spread: 60,
            origin: { y: 0.6 },
            colors: ['#1B4332', '#2D6A4F', '#52B788', '#B08968'],
          });
        } catch (err) {
          console.error(err);
        }

        setTimeout(() => {
          setIsSubmitting(false);
          onSuccess();
          onClose();
        }, 200);
      } else {
        setIsSubmitting(false);
      }
    } catch (err) {
      console.error(err);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white dark:bg-[#121f1a] rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200/90 dark:border-emerald-900/40 my-auto">
        {/* Header */}
        <div className="bg-[#09130f] text-white px-5 py-4 flex items-center justify-between border-b border-emerald-950">
          <div>
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-400" strokeWidth={1.5} />
              <h2 className="font-bold text-sm text-emerald-50">
                {isAlreadyFinished ? 'Jurnal Pembelajaran KBM (Terkunci)' : 'Jurnal Pembelajaran KBM'}
              </h2>
              {isAlreadyFinished && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-900/80 text-emerald-300 border border-emerald-700/60 px-2 py-0.5 rounded">
                  <Lock className="w-2.5 h-2.5" /> TERKUNCI
                </span>
              )}
              {isBadalForMe && (
                <span className="text-[10px] font-bold bg-emerald-600/90 text-white px-2 py-0.5 rounded font-mono">
                  GURU BADAL
                </span>
              )}
            </div>
            <p className="text-xs text-emerald-300/70 mt-0.5">
              Kelas {schedule.className} • {schedule.subject} ({schedule.hours} JP)
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-emerald-400 hover:text-white p-1 rounded-lg hover:bg-emerald-900/40 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Badal Banner */}
        {isBadalForMe && originalTeacher && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900/40 p-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-300">
            <UserCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.5} />
            <div>
              <p className="font-bold">Pengisian Jurnal Guru Badal (Disetujui Kepsek)</p>
              <p className="text-[11px] text-emerald-800 dark:text-emerald-400 mt-0.5">
                Anda mengisi jurnal santri menggantikan <strong>Ustadz {originalTeacher.name}</strong>. Jurnal dan data presensi KBM akan tercatat resmi atas nama Anda.
              </p>
            </div>
          </div>
        )}

        {/* Already Finished & Locked Banner */}
        {isAlreadyFinished && (
          <div className="bg-emerald-50/90 dark:bg-emerald-950/40 border-b border-emerald-200/80 dark:border-emerald-900/50 p-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Jurnal KBM Telah Terisi & Selesai (Dikunci)</p>
              <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                Sesi ini telah diselesaikan dan disimpan secara permanen. Pengisian ulang atau perubahan telah dinonaktifkan (di-terminate) demi integritas data akademik.
              </p>
            </div>
          </div>
        )}

        {/* Expired Unfilled Alert */}
        {isExpiredUnfilled && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/40 p-3 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.5} />
            <div>
              <p className="font-bold">Batas Waktu Pengisian Telah Berakhir</p>
              <p className="text-[11px] text-rose-700 dark:text-rose-400 mt-0.5">
                Jurnal ini tercatat dari sesi tanggal {formatIndonesianDate(resolvedAttendance?.date || '')}. Kebijakan pesantren mengunci pengisian pada hari yang sama.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
            {/* Quick Template Fill Button */}
          {!isReadOnly && (
            <div className="flex items-center justify-between bg-slate-50 dark:bg-[#0e1713] p-2.5 rounded-xl border border-slate-200/80 dark:border-emerald-900/40">
              <span className="text-slate-600 dark:text-emerald-300/80 text-[11px]">
                Gunakan template cepat sesuai mata pelajaran:
              </span>
              <button
                type="button"
                onClick={handleFillSample}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Isi Contoh Materi</span>
              </button>
            </div>
          )}

          {/* Topic / Materi Pokok */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-800 dark:text-emerald-100 block flex items-center justify-between">
              <span>Pokok Bahasan / Materi Pembelajaran {!isReadOnly && <span className="text-rose-500">*</span>}</span>
              {isReadOnly && (
                <span className="text-[10px] text-slate-400 font-normal flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Terkunci
                </span>
              )}
            </label>
            <input
              type="text"
              required
              disabled={isReadOnly}
              readOnly={isReadOnly}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Contoh: Bab 4 I'rab Fi'il Mudhari'..."
              className={`w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-800/40 bg-white dark:bg-[#0e1713] text-slate-900 dark:text-emerald-50 focus:outline-none focus:border-emerald-600 ${
                isReadOnly ? 'bg-slate-50/80 dark:bg-[#0c1612] text-slate-700 dark:text-emerald-200 cursor-not-allowed border-dashed' : ''
              }`}
            />
          </div>

          {/* Learning Objectives */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-800 dark:text-emerald-100 block">
              Target Capaian & Tujuan Pembelajaran
            </label>
            <textarea
              rows={2}
              disabled={isReadOnly}
              readOnly={isReadOnly}
              value={learningObjectives}
              onChange={(e) => setLearningObjectives(e.target.value)}
              placeholder="Contoh: Santri mampu mengidentifikasi huruf jazm dan mempraktikkannya dalam ayat..."
              className={`w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-800/40 bg-white dark:bg-[#0e1713] text-slate-900 dark:text-emerald-50 focus:outline-none focus:border-emerald-600 ${
                isReadOnly ? 'bg-slate-50/80 dark:bg-[#0c1612] text-slate-700 dark:text-emerald-200 cursor-not-allowed border-dashed' : ''
              }`}
            />
          </div>

          <section aria-label="Kehadiran santri" className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-emerald-900/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-emerald-100">Kehadiran Santri</h3>
                <p className="text-xs text-slate-600 dark:text-emerald-200/70">
                  {isReadOnly ? 'Status yang tersimpan untuk sesi ini.' : 'Pilih status tiap santri. Portal Wali menampilkan catatan per santri dari jurnal ini.'}
                </p>
              </div>
              {!isReadOnly && rows.length > 0 && unfilled > 0 && <button type="button"
                onClick={() => setStatuses(prev => Object.fromEntries(rows.map(row => [row.id, prev[row.id] || 'HADIR'])))}
                className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                Tandai yang belum diisi hadir
              </button>}
            </div>
            {shouldLoadRoster && !roster && <p role="status" className="text-xs text-slate-600 dark:text-emerald-200">Memuat daftar santri…</p>}
            {roster?.error && <div role="alert" className="space-y-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              <p>{roster.error}</p>
              <button type="button" onClick={() => { setResult(undefined); setRetryRoster(value => value + 1); }} className="font-semibold underline">Coba lagi</button>
            </div>}
            {manualAllowed && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              Tidak ada santri aktif yang cocok di Master Santri. Periksa kelas dan unit. Jika hanya mengisi rekap manual, status per santri tidak tampil di Portal Wali.
            </p>}
            {isReadOnly && roster?.recorded && rows.length === 0 && <p className="text-xs text-slate-600 dark:text-emerald-200">
              Jurnal ini tidak memiliki kehadiran per santri. Angka rekap kelas tidak diterbitkan sebagai kehadiran individu.
            </p>}
            {(isReadOnly || roster?.rows) && <div className="grid grid-cols-5 gap-1.5 text-center" aria-label="Rekap kelas">
              {summaryFields.map(({ key, title, color }) => <label key={key} className={`rounded-lg p-1.5 ${color}`}>
                <span className="block text-[10px] font-semibold">{title}</span>
                {manualAllowed ? <input type="number" min="0" step="1" value={studentAttendance[key]}
                  onChange={event => {
                    const value = Math.max(0, Number.parseInt(event.target.value, 10) || 0);
                    setManualAttendance(prev => ({ ...prev, [key]: value }));
                  }}
                  className="mt-1 w-full rounded border border-current/15 bg-transparent px-1 py-1 text-center text-xs font-bold" />
                  : <span className="block text-sm font-bold">{studentAttendance[key]}</span>}
              </label>)}
            </div>}
            {detailedAttendance.length > 0 && <>
              {!isReadOnly && <p className="text-xs text-slate-600 dark:text-emerald-200">
                Periksa setiap status sebelum menyimpan. Kehadiran per santri dapat dilihat oleh wali yang terhubung.
              </p>}
              {!isReadOnly && <p role="status" className="text-xs font-medium text-slate-600 dark:text-emerald-200">
                {studentAttendancesList.length} dari {rows.length} status diisi{unfilled ? ` · ${unfilled} belum diisi` : ''}
              </p>}
              <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 px-2 dark:divide-emerald-900/40 dark:border-emerald-900/50">
                {detailedAttendance.map(row => <li key={row.studentId} className="flex items-center justify-between gap-2 py-2">
                  <label htmlFor={`att-${row.studentId}`} className="min-w-0 break-words text-xs font-semibold text-slate-800 dark:text-emerald-100">{row.name}</label>
                  {isReadOnly ? <span id={`att-${row.studentId}`} className="text-xs text-slate-700 dark:text-emerald-200">
                    {isStudentAttendanceStatus(row.status) ? attendanceLabels[row.status] : 'Perlu konfirmasi'}
                  </span> : <select id={`att-${row.studentId}`} value={row.status || ''}
                    onChange={event => {
                      const value = event.target.value;
                      if (isStudentAttendanceStatus(value)) setStatuses(prev => ({ ...prev, [row.studentId]: value }));
                      else setStatuses(prev => {
                        const next = { ...prev }; delete next[row.studentId]; return next;
                      });
                    }}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 dark:border-emerald-900 dark:bg-[#0e1713] dark:text-emerald-100">
                    <option value="">Pilih status</option>
                    {STUDENT_ATTENDANCE_STATUSES.map(status => <option key={status} value={status}>{attendanceLabels[status]}</option>)}
                  </select>}
                </li>)}
              </ul>
            </>}
          </section>

          {/* Notes & Assignments */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label className="font-semibold text-slate-800 dark:text-emerald-100 block">
                Catatan Evaluasi / Kedisiplinan
              </label>
              <textarea
                rows={2}
                disabled={isReadOnly}
                readOnly={isReadOnly}
                value={classNotes}
                onChange={(e) => setClassNotes(e.target.value)}
                placeholder="Catatan keaktifan santri..."
                className={`w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-800/40 bg-white dark:bg-[#0e1713] text-slate-900 dark:text-emerald-50 focus:outline-none focus:border-emerald-600 ${
                  isReadOnly ? 'bg-slate-50/80 dark:bg-[#0c1612] text-slate-700 dark:text-emerald-200 cursor-not-allowed border-dashed' : ''
                }`}
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-800 dark:text-emerald-100 block">
                Tugas / Pekerjaan Rumah (PR)
              </label>
              <textarea
                rows={2}
                disabled={isReadOnly}
                readOnly={isReadOnly}
                value={assignmentGiven}
                onChange={(e) => setAssignmentGiven(e.target.value)}
                placeholder="Tugas mandiri atau hafalan..."
                className={`w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-emerald-800/40 bg-white dark:bg-[#0e1713] text-slate-900 dark:text-emerald-50 focus:outline-none focus:border-emerald-600 ${
                  isReadOnly ? 'bg-slate-50/80 dark:bg-[#0c1612] text-slate-700 dark:text-emerald-200 cursor-not-allowed border-dashed' : ''
                }`}
              />
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-emerald-900/30 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#182a23] hover:bg-slate-200 dark:hover:bg-[#1f362c] text-slate-700 dark:text-emerald-200 transition-colors cursor-pointer"
            >
              {isReadOnly ? 'Tutup' : 'Batal'}
            </button>
            {!isReadOnly && (
              <button
                type="submit"
                disabled={isSubmitting || !roster?.rows || unfilled > 0}
                className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold px-4 py-2 rounded-xl transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Jurnal KBM'}</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
