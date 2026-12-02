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

  const [studentAttendance, setStudentAttendance] = useState<StudentAttendance>(
    existingJournal?.studentAttendance || {
      totalStudents: 0,
      presentCount: 0,
      sickCount: 0,
      permittedCount: 0,
      absentCount: 0,
    }
  );


  const [isSubmitting, setIsSubmitting] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [studentAttendancesList, setStudentAttendancesList] = useState<{ studentId: string, status: string, notes?: string, name?: string }[]>([]);

  useEffect(() => {
    if (isReadOnly) return;
    fetch('/api/students')
      .then(res => {
        if (!res.ok) throw new Error('Daftar santri gagal dimuat.');
        return res.json();
      })
      .then(data => {
        const rawList = Array.isArray(data) ? data : (data.data || []);
        const schedClass = (schedule.className || '').trim().toLowerCase();
        const filtered = rawList.filter((s: any) => {
          const cName = (s.className || '').trim().toLowerCase();
          const cPes = (s.classPesantren || '').trim().toLowerCase();
          if (schedule.unit === 'PESANTREN') {
            return cPes === schedClass || cName === schedClass;
          }
          return cName === schedClass || cPes === schedClass;
        });
        const finalStudents = filtered;
        setStudents(finalStudents);
        
        if (!existingJournal) {
          const initList = finalStudents.map((s: any) => ({
            studentId: s.id,
            name: s.name,
            status: 'HADIR'
          }));
          setStudentAttendancesList(initList);
          setStudentAttendance(prev => ({
            ...prev,
            totalStudents: finalStudents.length,
            presentCount: finalStudents.length,
            sickCount: 0, permittedCount: 0, absentCount: 0
          }));
        }
      }).catch(() => toast.error('Daftar santri gagal dimuat. Buka ulang jurnal untuk mencoba lagi.'));
  }, [schedule.className, schedule.id, schedule.unit, existingJournal, isReadOnly]);

  const handleDetailedStatusChange = (studentId: string, status: string) => {
    if (isReadOnly) return;
    setStudentAttendancesList(prev => {
      const updated = prev.map(s => s.studentId === studentId ? { ...s, status } : s);
      const counts = { total: updated.length, present: 0, sick: 0, permit: 0, absent: 0 };
      updated.forEach(s => {
        if (s.status === 'HADIR') counts.present++;
        else if (s.status === 'SAKIT') counts.sick++;
        else if (s.status === 'IZIN') counts.permit++;
        else counts.absent++;
      });
      setStudentAttendance({
        totalStudents: counts.total,
        presentCount: counts.present,
        sickCount: counts.sick,
        permittedCount: counts.permit,
        absentCount: counts.absent,
      });
      return updated;
    });
  };

  const handleStudentCountChange = (field: keyof StudentAttendance, value: number) => {
    if (isReadOnly) return;
    const val = Math.max(0, value);
    setStudentAttendance((prev) => {
      const updated = { ...prev, [field]: val };
      if (field !== 'totalStudents') {
        const sumOther = updated.presentCount + updated.sickCount + updated.permittedCount + updated.absentCount;
        if (sumOther > updated.totalStudents) {
          updated.totalStudents = sumOther;
        }
      }
      return updated;
    });
  };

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

          {/* Student Attendance Summary Grid */}
          <div className="space-y-2 pt-1">
            <label className="font-semibold text-slate-800 dark:text-emerald-100 block">
              Rekap Kehadiran Santri di Kelas
            </label>
            <div className="grid grid-cols-5 gap-2 text-center">
              <div className="bg-slate-50 dark:bg-[#0e1713] p-2 rounded-xl border border-slate-200/80 dark:border-emerald-900/40">
                <span className="text-[10px] text-slate-400 dark:text-emerald-400/60 block uppercase font-medium">Total</span>
                <input
                  type="number"
                  disabled={isReadOnly}
                  readOnly={isReadOnly}
                  value={studentAttendance.totalStudents}
                  onChange={(e) => handleStudentCountChange('totalStudents', parseInt(e.target.value) || 0)}
                  className={`w-full text-center font-bold text-xs bg-transparent border-none focus:outline-none text-slate-900 dark:text-emerald-50 mt-0.5 ${
                    isReadOnly ? 'cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-2 rounded-xl border border-emerald-200/80 dark:border-emerald-800/40">
                <span className="text-[10px] text-emerald-800 dark:text-emerald-400 font-bold block uppercase">Hadir</span>
                <input
                  type="number"
                  disabled={isReadOnly}
                  readOnly={isReadOnly}
                  value={studentAttendance.presentCount}
                  onChange={(e) => handleStudentCountChange('presentCount', parseInt(e.target.value) || 0)}
                  className={`w-full text-center font-bold text-xs bg-transparent border-none focus:outline-none text-emerald-800 dark:text-emerald-400 mt-0.5 ${
                    isReadOnly ? 'cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div className="bg-amber-50 dark:bg-amber-950/30 p-2 rounded-xl border border-amber-200/80 dark:border-amber-800/40">
                <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold block uppercase">Sakit</span>
                <input
                  type="number"
                  disabled={isReadOnly}
                  readOnly={isReadOnly}
                  value={studentAttendance.sickCount}
                  onChange={(e) => handleStudentCountChange('sickCount', parseInt(e.target.value) || 0)}
                  className={`w-full text-center font-bold text-xs bg-transparent border-none focus:outline-none text-amber-700 dark:text-amber-400 mt-0.5 ${
                    isReadOnly ? 'cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div className="bg-sky-50 dark:bg-sky-950/30 p-2 rounded-xl border border-sky-200/80 dark:border-sky-800/40">
                <span className="text-[10px] text-sky-700 dark:text-sky-400 font-bold block uppercase">Izin</span>
                <input
                  type="number"
                  disabled={isReadOnly}
                  readOnly={isReadOnly}
                  value={studentAttendance.permittedCount}
                  onChange={(e) => handleStudentCountChange('permittedCount', parseInt(e.target.value) || 0)}
                  className={`w-full text-center font-bold text-xs bg-transparent border-none focus:outline-none text-sky-700 dark:text-sky-400 mt-0.5 ${
                    isReadOnly ? 'cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div className="bg-rose-50 dark:bg-rose-950/30 p-2 rounded-xl border border-rose-200/80 dark:border-rose-800/40">
                <span className="text-[10px] text-rose-700 dark:text-rose-400 font-bold block uppercase">Alpa</span>
                <input
                  type="number"
                  disabled={true}
                  readOnly={true}
                  value={studentAttendance.absentCount}
                  className={`w-full text-center font-bold text-xs bg-transparent border-none focus:outline-none text-rose-700 dark:text-rose-400 mt-0.5 cursor-not-allowed`}
                />
              </div>
            </div>
          </div>

          {/* Detailed Student Checklist */}
          {!isReadOnly && studentAttendancesList.length > 0 && (
            <div className="space-y-2 pt-2">
              <label className="font-semibold text-slate-800 dark:text-emerald-100 block">
                Presensi Detail per Santri
              </label>
              <div className="border border-slate-200 dark:border-emerald-800/40 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-[#0e1713] border-b border-slate-200 dark:border-emerald-900/50 sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-3 text-[10px] font-bold text-slate-500 dark:text-emerald-400 uppercase">Nama Santri</th>
                      <th className="py-2 px-3 text-[10px] font-bold text-slate-500 dark:text-emerald-400 uppercase text-center w-20">Hadir</th>
                      <th className="py-2 px-3 text-[10px] font-bold text-slate-500 dark:text-emerald-400 uppercase text-center w-20">Sakit</th>
                      <th className="py-2 px-3 text-[10px] font-bold text-slate-500 dark:text-emerald-400 uppercase text-center w-20">Izin</th>
                      <th className="py-2 px-3 text-[10px] font-bold text-slate-500 dark:text-emerald-400 uppercase text-center w-20">Alpa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-emerald-900/30">
                    {studentAttendancesList.map((sa) => (
                      <tr key={sa.studentId} className="hover:bg-slate-50/50 dark:hover:bg-[#13221b] transition-colors">
                        <td className="py-2 px-3 text-xs text-slate-800 dark:text-emerald-100 font-medium">
                          {sa.name}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input type="radio" name={`att_${sa.studentId}`} checked={sa.status === 'HADIR'} onChange={() => handleDetailedStatusChange(sa.studentId, 'HADIR')} className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer" />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input type="radio" name={`att_${sa.studentId}`} checked={sa.status === 'SAKIT'} onChange={() => handleDetailedStatusChange(sa.studentId, 'SAKIT')} className="w-3.5 h-3.5 text-amber-500 focus:ring-amber-400 accent-amber-500 cursor-pointer" />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input type="radio" name={`att_${sa.studentId}`} checked={sa.status === 'IZIN'} onChange={() => handleDetailedStatusChange(sa.studentId, 'IZIN')} className="w-3.5 h-3.5 text-sky-500 focus:ring-sky-400 accent-sky-500 cursor-pointer" />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input type="radio" name={`att_${sa.studentId}`} checked={sa.status === 'ALPA'} onChange={() => handleDetailedStatusChange(sa.studentId, 'ALPA')} className="w-3.5 h-3.5 text-rose-500 focus:ring-rose-400 accent-rose-500 cursor-pointer" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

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
                disabled={isSubmitting}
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
