import { selectedMonthBounds, scheduleIntersectsPeriod, validScheduleDate, wibScheduleDate } from '../lib/schedule-effective';
import { addLessonHour, validateSchedule } from '../lib/schedule-input';
import React, { useState } from 'react';
import { 
  Search, 
  Plus, 
  Edit3, 
  Archive,
  UploadCloud, 
  MapPin, 
  Clock, 
  BookOpen, 
  Info,
  Calendar,
  Users,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Download
} from 'lucide-react';
import { useHRIS } from '../context/HRISContext';
import { ClassSchedule, ExamSession, ExamProctor } from '../types';
import { BulkScheduleUploadModal } from './BulkScheduleUploadModal';
import { BulkExamUploadModal } from './BulkExamUploadModal';
import { AddExamSessionModal } from './AddExamSessionModal';
import { AssignExamBadalModal } from './AssignExamBadalModal';
import { AdminExamView } from './AdminExamView';
import { ACADEMIC_UNITS, isAcademicSchedule } from '../utils/teachingActivity';

export const MasterSchedules: React.FC = () => {
  const { 
    schedules, 
    teachers, 
    addSchedule, 
    updateSchedule, 
    retireSchedule,
    academicSettings,
    updateAcademicSettings,
    examEvents,
    examSessions,
    deleteExamSession
  } = useHRIS();
  const academicSchedules = schedules.filter(isAcademicSchedule);
  const academicTeachers = teachers.filter(t => t.role !== 'STAFF');

  const isAnyUnitInExam = academicSettings?.pesantrenMode !== 'REGULER' || academicSettings?.smpMode !== 'REGULER' || academicSettings?.maMode !== 'REGULER';
  const [activeTab, setActiveTab] = useState<'REGULER' | 'UJIAN'>(isAnyUnitInExam ? 'UJIAN' : 'REGULER');

  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('ALL');
  const [selectedUnitFilter, setSelectedUnitFilter] = useState<string>('ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('REGULER');
  const [searchQuery, setSearchQuery] = useState('');
  const [period, setPeriod] = useState(wibScheduleDate().slice(0, 7));
  const [effectiveDate, setEffectiveDate] = useState('');
  const [retiring, setRetiring] = useState<ClassSchedule | null>(null);
  const bounds = selectedMonthBounds(period);
  const today = wibScheduleDate();

  // Exam Schedule Filters & State
  const [selectedExamEventId, setSelectedExamEventId] = useState<string>('ALL');
  const [selectedExamDateFilter, setSelectedExamDateFilter] = useState<string>('ALL');
  const [selectedExamUnitFilter, setSelectedExamUnitFilter] = useState<string>('ALL');
  const [isBulkExamUploadOpen, setIsBulkExamUploadOpen] = useState(false);
  const [isAddExamSessionOpen, setIsAddExamSessionOpen] = useState(false);
  const [badalTarget, setBadalTarget] = useState<{ session: ExamSession; proctor: ExamProctor } | null>(null);

  const [editingSchedule, setEditingSchedule] = useState<ClassSchedule | null>(null);
  const [isAddingSchedule, setIsAddingSchedule] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);

  const [formData, setFormData] = useState<Omit<ClassSchedule, 'id'>>({
    teacherId: '',
    subject: '',
    className: '',
    unit: 'SMP',
    dayOfWeek: 'Senin',
    startTime: '07:30',
    endTime: '08:30',
    hours: 1,
    room: '',
    customRate: null,
    scheduleType: 'REGULER',
  });

  const filteredSchedules = academicSchedules.filter((s) => {
    const teacher = teachers.find((t) => t.id === s.teacherId);
    const matchesSearch =
      s.subject.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.className.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.room.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (teacher && teacher.name.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesDay = selectedDayFilter === 'ALL' || s.dayOfWeek === selectedDayFilter;
    const matchesUnit = selectedUnitFilter === 'ALL' || s.unit === selectedUnitFilter;
    const schedType = s.scheduleType || 'REGULER';
    const matchesType = selectedTypeFilter === 'ALL' || schedType === selectedTypeFilter;

    return matchesSearch && matchesDay && matchesUnit && matchesType && (!bounds || scheduleIntersectsPeriod(s, ...bounds));
  });

  const handleOpenEdit = (sched: ClassSchedule) => {
    setSaveError('');
    setEditingSchedule(sched);
    setEffectiveDate('');
    setFormData({
      teacherId: sched.teacherId,
      subject: sched.subject,
      className: sched.className,
      unit: sched.unit,
      dayOfWeek: sched.dayOfWeek,
      startTime: sched.startTime,
      endTime: sched.endTime,
      hours: sched.hours,
      room: sched.room,
      customRate: sched.customRate ?? null,
      scheduleType: sched.scheduleType || 'REGULER',
    });
  };

  const handleOpenAdd = () => {
    setSaveError('');
    setIsAddingSchedule(true);
    setEffectiveDate(today);
    setEditingSchedule(null);
    setFormData({
      teacherId: '',
      subject: '',
      className: '',
      unit: 'SMP',
      dayOfWeek: 'Senin',
      startTime: '07:30',
      endTime: '08:30',
      hours: 1,
      room: '',
      customRate: null,
      scheduleType: 'REGULER',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const { data, errors } = validateSchedule(formData);
    if (errors.length) {
      setSaveError(errors.join('; '));
      return;
    }
    setSaveError('');
    setSaving(true);
    try {
      if (!validScheduleDate(effectiveDate)) throw new Error('Tanggal mulai berlaku wajib diisi.');
      if (editingSchedule) await updateSchedule(editingSchedule.id, { ...data, effectiveDate });
      else await addSchedule({ ...data, effectiveDate });
      setPeriod(effectiveDate.slice(0, 7));
      setEditingSchedule(null);
      setIsAddingSchedule(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Jadwal belum berhasil disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const daysList = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Ahad'];

  // Helper function to get unit badge color
  const getUnitStyles = (unit: string) => {
    switch (unit) {
      case 'SMP':
        return 'bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950/20 dark:text-emerald-400 dark:border-emerald-900/30';
      case 'MA':
        return 'bg-indigo-50 text-indigo-700 border-indigo-100 dark:bg-indigo-950/20 dark:text-indigo-400 dark:border-indigo-900/30';
      case 'PESANTREN':
        return 'bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-950/20 dark:text-amber-400 dark:border-amber-900/30';
      default:
        return 'bg-slate-50 dark:bg-[#0f1a15] text-slate-700 border-slate-100 dark:bg-[#0f1a15] dark:text-stone-350 dark:border-emerald-900/40';
    }
  };

  return (
    <div className="space-y-5">
      
      {/* 1. Header Minimalis & Status Unit */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200/80 dark:border-[#163832]">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-emerald-50 tracking-tight">
            Manajemen Jadwal
          </h2>
          <p className="text-xs text-slate-500 dark:text-emerald-400/70 mt-0.5">
            Jadwal KBM dan ujian. Presensi staf Umum dikelola terpisah di Laporan Staf.
          </p>
        </div>

        {/* Status Mode Unit (Clean & Compact) */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-emerald-400/80 uppercase tracking-wider">
            Status Unit:
          </span>
          {(['PESANTREN', 'SMP', 'MA'] as const).map(unit => {
            const currentMode = unit === 'PESANTREN' 
              ? (academicSettings?.pesantrenMode || 'REGULER')
              : unit === 'SMP'
              ? (academicSettings?.smpMode || 'REGULER')
              : (academicSettings?.maMode || 'REGULER');

            return (
              <div 
                key={unit} 
                className="inline-flex items-center bg-slate-100 dark:bg-[#0B2B26] border border-slate-200/80 dark:border-[#163832] rounded-lg p-0.5 text-xs shadow-2xs"
              >
                <span className="px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-emerald-300 uppercase tracking-wider">
                  {unit}
                </span>
                <select
                  value={currentMode}
                  onChange={(e) => {
                    const val = e.target.value as any;
                    if (unit === 'PESANTREN') updateAcademicSettings({ pesantrenMode: val });
                    else if (unit === 'SMP') updateAcademicSettings({ smpMode: val });
                    else updateAcademicSettings({ maMode: val });
                  }}
                  className={`rounded-md px-2 py-1 text-[11px] font-bold border-0 outline-none cursor-pointer transition-colors ${
                    currentMode === 'UTS' 
                      ? 'bg-amber-600 text-white shadow-xs' 
                      : currentMode === 'UAS' 
                      ? 'bg-purple-600 text-white shadow-xs' 
                      : 'bg-white dark:bg-[#163832] text-slate-900 dark:text-white shadow-xs'
                  }`}
                >
                  <option value="REGULER">Reguler</option>
                  <option value="UTS">UTS</option>
                  <option value="UAS">UAS</option>
                </select>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Navigation Tabs (Clean Segmented Control) */}
      <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0B2B26] p-1 rounded-xl border border-slate-200/80 dark:border-[#163832] w-fit">
        <button
          onClick={() => setActiveTab('REGULER')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'REGULER'
              ? 'bg-white dark:bg-[#163832] text-slate-900 dark:text-white shadow-xs font-bold'
              : 'text-slate-600 dark:text-emerald-400/80 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>Jadwal KBM Reguler</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-200/70 dark:bg-emerald-950/70 text-slate-700 dark:text-emerald-300 font-mono font-bold">
            {academicSchedules.filter(s => (s.scheduleType || 'REGULER') === 'REGULER').length} slot
          </span>
        </button>

        <button
          onClick={() => setActiveTab('UJIAN')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'UJIAN'
              ? 'bg-white dark:bg-[#163832] text-slate-900 dark:text-white shadow-xs font-bold'
              : 'text-slate-600 dark:text-emerald-400/80 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>Jadwal Ujian (UTS / UAS)</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
            examSessions.length > 0
              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
              : 'bg-slate-200/70 dark:bg-emerald-950/70 text-slate-700 dark:text-emerald-300'
          }`}>
            {examSessions.length} Sesi
          </span>
        </button>
      </div>

      {activeTab === 'UJIAN' ? (
        <AdminExamView />
      ) : (
        <>
      {/* 2. Advanced Search & Modern Filter Suite */}
      <div className="bqa-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          
          {/* Top Row Left: Clear, prominent search input */}
          <div className="relative w-full lg:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari asatidz, mata pelajaran, kelas..."
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-[12px] text-sm focus:ring-2 focus:ring-[#163832] outline-none"
            />
          </div>

          {/* Top Row Right: Unit filter & Main operation buttons */}
          <div className="flex items-center gap-2.5 flex-wrap justify-end">
            {/* Unit Filter */}
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 p-1.5 rounded-[12px]">
              {['ALL', ...ACADEMIC_UNITS].map((unit) => (
                <button
                  key={unit}
                  onClick={() => setSelectedUnitFilter(unit)}
                  className={`px-3 py-1.5 rounded-[8px] text-[10px] font-bold transition-colors cursor-pointer uppercase tracking-wider ${
                    selectedUnitFilter === unit
                      ? 'bg-white text-[#051F20] shadow-xs border border-slate-200'
                      : 'text-[#8EB69B] hover:text-[#051F20]'
                  }`}
                >
                  {unit === 'ALL' ? 'Semua Unit' : unit}
                </button>
              ))}
            </div>

            {/* Schedule Type Filter */}
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 p-1.5 rounded-[12px]">
              {['ALL', 'REGULER', 'UTS', 'UAS'].map((type) => (
                <button
                  key={type}
                  onClick={() => setSelectedTypeFilter(type)}
                  className={`px-2.5 py-1.5 rounded-[8px] text-[10px] font-bold transition-colors cursor-pointer uppercase tracking-wider ${
                    selectedTypeFilter === type
                      ? 'bg-[#163832] text-[#DAF1DE] shadow-xs'
                      : 'text-[#8EB69B] hover:text-[#051F20]'
                  }`}
                >
                  {type === 'ALL' ? 'Semua Tipe' : type}
                </button>
              ))}
            </div>

            <div className="h-6 w-[1px] bg-slate-200 hidden sm:block" />

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold">Bulan dan tahun
                <input type="month" className="ml-2 rounded border px-2 py-1"
                  value={period} onChange={e => setPeriod(e.target.value)} />
              </label>

              <button
                onClick={() => setIsBulkUploadOpen(true)}
                className="inline-flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 text-[#051F20] text-xs font-bold px-3 py-2 rounded-[10px] border border-slate-200 transition-all cursor-pointer uppercase tracking-wider"
              >
                <UploadCloud className="w-3.5 h-3.5 text-[#051F20]" />
                <span>Impor Excel / CSV</span>
              </button>
              
              <button
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 bg-[#163832] hover:bg-[#0B2B26] text-[#DAF1DE] text-xs font-bold px-4 py-2 rounded-[10px] transition-all cursor-pointer uppercase tracking-wider"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Jadwal</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Row: Elongated Day Selection Badges stretching beautifully below */}
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-1">
            <Info className="w-3 h-3 text-[#8EB69B]" />
            <label className="text-[10px] font-bold text-[#8EB69B] uppercase tracking-wider">
              Pilih Hari Pembelajaran
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2 p-1 border-b border-slate-100 w-full">
            <button
              onClick={() => setSelectedDayFilter('ALL')}
              className={`py-2 rounded-[10px] text-[11px] font-bold transition-all cursor-pointer text-center uppercase tracking-wider ${
                selectedDayFilter === 'ALL'
                  ? 'bg-[#163832] text-[#DAF1DE] shadow-xs'
                  : 'text-[#8EB69B] hover:text-[#051F20] hover:bg-slate-50'
              }`}
            >
              Semua Hari
            </button>
            {daysList.map((day) => (
              <button
                key={day}
                onClick={() => setSelectedDayFilter(day)}
                className={`py-2 rounded-[10px] text-[11px] font-bold transition-all cursor-pointer text-center uppercase tracking-wider ${
                  selectedDayFilter === day
                    ? 'bg-[#163832] text-[#DAF1DE] shadow-xs'
                    : 'text-[#8EB69B] hover:text-[#051F20] hover:bg-slate-50'
                }`}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        {/* Subtle dynamic summary of loaded data */}
        <div className="text-[11px] text-slate-500 dark:text-emerald-400/80 font-medium pl-1 pt-2">
          <span>Ditemukan {filteredSchedules.length} slot mingguan dalam periode dan filter ini</span>
        </div>
      </div>

      {/* 3. Clean Spacious List Table View */}
      <div className="bqa-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-[#8EB69B] font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                <th className="py-3 px-4 text-center w-24">Hari</th>
                <th className="py-3 px-4">Waktu Pelajaran</th>
                <th className="py-3 px-4">Beban KBM</th>
                <th className="py-3 px-4">Mata Pelajaran</th>
                <th className="py-3 px-4">Unit & Kelas</th>
                <th className="py-3 px-4">Asatidz Pengampu</th>
                <th className="py-3 px-4">Ruang Kelas</th>
                <th className="py-3 px-4 text-center w-24">Aksi Kontrol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[#051F20]">
              {filteredSchedules.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <BookOpen className="w-8 h-8 mx-auto opacity-30 text-slate-400 mb-2" />
                    <p className="text-xs font-bold uppercase tracking-wider text-[#8EB69B]">Tidak ada jadwal KBM yang cocok dengan kriteria pencarian.</p>
                  </td>
                </tr>
              ) : (
                filteredSchedules.map((s) => {
                  const teacher = teachers.find((t) => t.id === s.teacherId);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-block px-3 py-1 rounded-[8px] text-[10px] font-bold bg-slate-100 text-[#051F20] border border-slate-200 uppercase tracking-wider">
                          {s.dayOfWeek}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 font-mono font-bold text-[#051F20]">
                          <Clock className="w-3.5 h-3.5 text-[#163832]" />
                          <span>{s.startTime} - {s.endTime}
                        {(s.activeFrom || s.activeUntil) && (
                          <div className="text-[10px] text-slate-500">{s.activeFrom ? `Mulai ${s.activeFrom}` : 'Jadwal lama'}{s.activeUntil ? ` · Nonaktif mulai ${s.activeUntil}` : ''}</div>
                        )}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-[8px] font-bold text-[10px] font-mono bg-[#DAF1DE] text-[#163832] uppercase tracking-wider">
                          {s.hours} JP
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#051F20]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{s.subject}</span>
                          {s.scheduleType === 'UTS' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300 dark:border-amber-800 uppercase">
                              UTS
                            </span>
                          )}
                          {s.scheduleType === 'UAS' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-bold bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300 border border-purple-300 dark:border-purple-800 uppercase">
                              UAS
                            </span>
                          )}
                          {s.customRate && s.customRate > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                              ⚡ Rp {Number(s.customRate).toLocaleString('id-ID')} / Sesi
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-[8px] uppercase tracking-wider text-[#163832] bg-[#DAF1DE]`}>
                          {s.unit} • {s.className}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-100 text-[#8EB69B] border border-slate-200 flex items-center justify-center font-bold text-[10px]">
                            {teacher?.name ? teacher.name[0] : 'G'}
                          </div>
                          <div>
                            <p className="font-bold text-[#051F20]">{teacher?.name || 'Guru'}</p>
                            <p className="text-[10px] text-[#8EB69B] font-semibold">{teacher?.position || '-'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#8EB69B] font-semibold">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#8EB69B]" />
                          <span>{s.room}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenEdit(s)}
                            className="p-1.5 text-[#8EB69B] hover:text-[#051F20] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title="Sunting Jadwal"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { setRetiring(s); setEffectiveDate(''); setSaveError(''); }}
                            className="p-1.5 text-[#8EB69B] hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Akhiri Jadwal"
                            aria-label="Akhiri Jadwal"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {retiring && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
          <form className="w-full max-w-md space-y-3 rounded-xl bg-white p-5 text-slate-900"
            onSubmit={async e => {
              e.preventDefault();
              if (saving) return;
              setSaving(true); setSaveError('');
              try { await retireSchedule(retiring.id, effectiveDate); setRetiring(null); }
              catch (error) { setSaveError(error instanceof Error ? error.message : 'Jadwal belum dapat diakhiri.'); }
              finally { setSaving(false); }
            }}>
            <h3 className="font-bold">Akhiri Jadwal: {retiring.subject}</h3>
            <p className="text-sm">Jadwal berhenti berlaku mulai tanggal ini. Presensi dan jurnal sebelumnya tetap disimpan.</p>
            <label className="block text-sm">Tanggal mulai tidak berlaku
              <input type="date" min={today} required className="ml-2 rounded border p-2" value={effectiveDate}
                onChange={e => setEffectiveDate(e.target.value)} />
            </label>
            {saveError && <p role="alert" className="text-rose-700">{saveError}</p>}
            <div className="flex justify-end gap-3">
              <button type="button" disabled={saving} onClick={() => setRetiring(null)}>Batal</button>
              <button type="submit" disabled={saving} className="rounded bg-emerald-800 px-3 py-2 text-white">Simpan tanggal</button>
            </div>
          </form>
        </div>
      )}

      {/* 4. Refined Minimalist Dialog / Form Modal */}
      {(editingSchedule || isAddingSchedule) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-[#0a120f]/70 backdrop-blur-xs transition-opacity">
          <div className="bg-white dark:bg-[#121815] rounded-2xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200 dark:border-emerald-900/40 dark:border-emerald-900/40 relative animate-in fade-in zoom-in-95 duration-150">
            
            {/* Top decorative gradient bar */}
            <div className="h-1.5 bg-gradient-to-r from-[#1B4332] via-[#B08968] to-[#1B4332]" />

            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-emerald-900/40 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#B08968]" />
                <h3 className="font-serif font-bold text-sm text-slate-900 dark:text-emerald-50">
                  {editingSchedule ? 'Buat Versi Jadwal Baru' : 'Tambah Jadwal KBM Baru'}
                </h3>
              </div>
              <button
                disabled={saving}
                onClick={() => {
                  setEditingSchedule(null);
                  setIsAddingSchedule(false);
                }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 w-6 h-6 flex items-center justify-center rounded-lg hover:bg-slate-50 dark:bg-[#0f1a15] dark:hover:bg-slate-900 text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs max-h-[76vh] overflow-y-auto">
              <label className="block font-bold">Mulai berlaku (WIB)
                <input type="date" min={today} required className="ml-2 rounded border p-2" value={effectiveDate}
                  onChange={e => setEffectiveDate(e.target.value)} />
              </label>
              {editingSchedule && <p className="text-slate-500">Pilih tanggal setelah hari ini. Perubahan membuat versi baru tanpa mengubah riwayat lama.</p>}
              
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Asatidz Pengampu</label>
                <select
                  required
                  value={formData.teacherId}
                  onChange={(e) => setFormData({ ...formData, teacherId: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none focus:border-[#1B4332] text-slate-900 dark:text-emerald-50 focus:bg-white font-medium"
                >
                  <option value="">Pilih asatidz</option>
                  {academicTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.position} - {t.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Mata Pelajaran</label>
                <input
                  type="text"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  placeholder="Contoh: Fiqih Ibadah, Tahfidzul Qur'an"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none focus:border-[#1B4332] text-slate-900 dark:text-emerald-50 focus:bg-white font-medium"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Nama Kelas</label>
                  <input
                    type="text"
                    required
                    value={formData.className}
                    onChange={(e) => setFormData({ ...formData, className: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none focus:border-[#1B4332] text-slate-900 dark:text-emerald-50 focus:bg-white font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Unit Pendidikan</label>
                  <select
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value as any })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none focus:border-[#1B4332] text-slate-900 dark:text-emerald-50 focus:bg-white font-medium"
                  >
                    <option value="SMP">SMP</option>
                    <option value="MA">MA</option>
                    <option value="PESANTREN">Pesantren</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Tipe Jadwal</label>
                  <select
                    value={formData.scheduleType || 'REGULER'}
                    onChange={(e) => {
                      const scheduleType = e.target.value as ClassSchedule['scheduleType'];
                      setFormData({ ...formData, scheduleType, ...(scheduleType === 'REGULER' ? {
                        endTime: addLessonHour(formData.startTime), hours: 1
                      } : {}) });
                    }}
                    className="w-full px-2 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none focus:border-[#1B4332] text-slate-900 dark:text-emerald-50 focus:bg-white font-medium"
                  >
                    <option value="REGULER">Reguler (KBM)</option>
                    <option value="UTS">UTS (Ujian)</option>
                    <option value="UAS">UAS (Ujian)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Hari KBM</label>
                  <select
                    value={formData.dayOfWeek}
                    onChange={(e) => setFormData({ ...formData, dayOfWeek: e.target.value as any })}
                    className="w-full px-2 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none focus:border-[#1B4332] text-slate-900 dark:text-emerald-50 focus:bg-white font-medium"
                  >
                    {daysList.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Jam Mulai</label>
                  <input
                    type="time"
                    value={formData.startTime}
                    required
                    onChange={(e) => {
                      const startTime = e.target.value;
                      setFormData({ ...formData, startTime, ...((formData.scheduleType || 'REGULER') === 'REGULER' ? {
                        endTime: addLessonHour(startTime), hours: 1
                      } : {}) });
                    }}
                    className="w-full px-2 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none font-mono text-slate-900 dark:text-emerald-50 font-bold focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Jam Selesai</label>
                  <input
                    type="time"
                    readOnly={(formData.scheduleType || 'REGULER') === 'REGULER'}
                    required
                    value={formData.endTime}
                    onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                    className="w-full px-2 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none font-mono text-slate-900 dark:text-emerald-50 font-bold focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Beban Jam (JP)</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    readOnly={(formData.scheduleType || 'REGULER') === 'REGULER'}
                    value={formData.hours}
                    onChange={(e) => setFormData({ ...formData, hours: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none font-mono text-slate-900 dark:text-emerald-50 font-bold focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Ruang Belajar</label>
                  <input
                    type="text"
                    value={formData.room}
                    onChange={(e) => setFormData({ ...formData, room: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#121f1a] rounded-xl border border-slate-200 dark:border-emerald-900/40 focus:outline-none focus:border-[#1B4332] text-slate-900 dark:text-emerald-50 focus:bg-white font-medium"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-[10px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    Honor Per Sesi / Ekskul (Rp)
                  </label>
                  <span className="text-[10px] text-amber-700 dark:text-amber-400 font-medium">Opsional (Khusus Ekskul / Flat)</span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Kosongkan jika mengikuti tarif JP reguler asatidz"
                  value={formData.customRate !== null && formData.customRate !== undefined ? formData.customRate : ''}
                  onChange={(e) => setFormData({ 
                    ...formData, 
                    customRate: e.target.value === '' ? null : parseInt(e.target.value) || 0 
                  })}
                  className="w-full px-3 py-2 bg-white dark:bg-[#121f1a] rounded-lg border border-amber-300 dark:border-amber-800 focus:outline-none focus:border-amber-600 text-slate-900 dark:text-emerald-50 font-mono font-bold"
                />
                <p className="text-[10px] text-amber-800/80 dark:text-amber-400/80 leading-relaxed">
                  💡 Contoh: <strong>Rp 100.000</strong> untuk Ekskul Pencak Silat. Jika diisi, guru akan menerima honor flat per kehadiran pertemuan ini, bukan per JP reguler.
                </p>
              </div>

              {saveError && <p role="alert" className="text-sm text-rose-700">{saveError}</p>}
              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100 dark:border-emerald-900/40">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditingSchedule(null);
                    setIsAddingSchedule(false);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-emerald-900/40 text-slate-600 dark:text-emerald-400/70 font-bold hover:bg-slate-50 dark:bg-[#0f1a15] dark:hover:bg-slate-900 cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#143326] dark:bg-emerald-800 dark:hover:bg-emerald-700 text-[#F5EBE0] hover:text-white font-bold shadow-2xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  {saving ? 'Menyimpan…' : 'Simpan Jadwal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Bulk Upload Modal Connection */}
      {isBulkUploadOpen && (
        <BulkScheduleUploadModal 
          isOpen={isBulkUploadOpen} 
          onClose={() => setIsBulkUploadOpen(false)} 
        />
      )}
    </div>
  );
};
