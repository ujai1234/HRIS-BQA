import React, { useEffect, useState } from 'react';
import { BookOpen, PlusCircle, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useHRIS } from '../context/HRISContext';
import { isAcademicSchedule } from '../utils/teachingActivity';
import { getRoleUnit } from '../types';

type Assignment = { id: string; title: string; deadline: string };
type Student = { id: string; name: string; nis: string };
type Grade = { studentId: string; score: number; feedback: string | null };
type GradeDraft = { score: string; feedback: string };
type GradeState = { assignmentId: string; students: Student[]; stored: Record<string, GradeDraft>; drafts: Record<string, GradeDraft> };
const emptyGrade = { score: '', feedback: '' };
const field = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:border-[#235347] dark:bg-[#0B2B26] dark:text-[#DAF1DE]';
const formatDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('/') : date;

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...options });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || 'Data belum dapat dimuat. Coba lagi.');
  if (!payload) throw new Error('Data belum dapat dimuat. Coba lagi.');
  return payload as T;
}

export const TeacherAcademics: React.FC = () => {
  const { currentRole, currentUser, schedules } = useHRIS();
  const [scheduleId, setScheduleId] = useState('');
  const [assignmentChoice, setAssignmentChoice] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [deadline, setDeadline] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date()));
  const [assignments, setAssignments] = useState<{ key: string; data?: Assignment[]; error?: string }>();
  const [gradeState, setGradeState] = useState<GradeState>();
  const [gradeError, setGradeError] = useState<{ key: string; message: string }>();
  const [assignmentVersion, setAssignmentVersion] = useState(0);
  const [gradeVersion, setGradeVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);

  const unit = getRoleUnit(currentRole, currentUser?.unit);
  const mySchedules = schedules.filter(s => isAcademicSchedule(s) && (
    currentRole === 'ADMIN' || currentRole === 'GURU' && s.teacherId === currentUser?.id ||
    currentRole.startsWith('KEPALA_') && s.unit === unit
  ));
  const selectedSchedule = mySchedules.find(s => s.id === scheduleId);
  const canEdit = Boolean(selectedSchedule && (currentRole === 'ADMIN' || selectedSchedule.teacherId === currentUser?.id));
  const assignmentId = selectedSchedule ? assignmentChoice : '';
  const scopedScheduleId = selectedSchedule?.id;
  const assignmentList = assignments?.key === scheduleId ? assignments : undefined;
  const selectedGrades = gradeState?.assignmentId === assignmentId ? gradeState : undefined;
  const currentGradeError = gradeError?.key === assignmentId ? gradeError.message : undefined;

  useEffect(() => {
    if (!scopedScheduleId) return;
    const controller = new AbortController();
    request<{ data: Assignment[] }>(`/api/academics/assignments?scheduleId=${encodeURIComponent(scopedScheduleId)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setAssignments({ key: scopedScheduleId, data: result.data }); })
      .catch(error => { if (!controller.signal.aborted) setAssignments({ key: scopedScheduleId, error: error.message }); });
    return () => controller.abort();
  }, [scopedScheduleId, assignmentVersion]);

  useEffect(() => {
    if (!assignmentId) return;
    const controller = new AbortController();
    request<{ data: Grade[]; students: Student[] }>(`/api/academics/grades/${encodeURIComponent(assignmentId)}`, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        const stored = Object.fromEntries(result.data.map(row => [row.studentId, { score: String(row.score), feedback: row.feedback ?? '' }]));
        setGradeState({ assignmentId, students: result.students, stored, drafts: {} });
        setGradeError(undefined);
      })
      .catch(error => { if (!controller.signal.aborted) setGradeError({ key: assignmentId, message: error.message }); });
    return () => controller.abort();
  }, [assignmentId, gradeVersion]);

  const changeSchedule = (next: string) => {
    setScheduleId(next);
    setAssignmentChoice('');
    setAssignments(undefined);
    setGradeState(undefined);
    setGradeError(undefined);
    setNewTitle('');
  };
  const chooseAssignment = (next: string) => {
    setAssignmentChoice(next);
    setGradeState(undefined);
    setGradeError(undefined);
  };
  const createAssignment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit || !scopedScheduleId || creating || !newTitle.trim() || !deadline) return;
    setCreating(true);
    try {
      const result = await request<{ data: Assignment }>('/api/academics/assignments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheduleId: scopedScheduleId, title: newTitle.trim(), deadline }),
      });
      setNewTitle('');
      setAssignments(prev => prev?.key === scopedScheduleId
        ? { key: scopedScheduleId, data: [result.data, ...(prev.data ?? [])] } : prev);
      chooseAssignment(result.data.id);
      setAssignmentVersion(v => v + 1);
      toast.success('Penilaian berhasil dibuat.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Penilaian belum tersimpan.');
    } finally { setCreating(false); }
  };
  const changeGrade = (studentId: string, key: keyof GradeDraft, value: string) => {
    setGradeState(prev => {
      if (!prev || prev.assignmentId !== assignmentId) return prev;
      const original = prev.stored[studentId] ?? emptyGrade;
      const next = { ...(prev.drafts[studentId] ?? original), [key]: value };
      const drafts = { ...prev.drafts };
      if (next.score === original.score && next.feedback === original.feedback) delete drafts[studentId];
      else drafts[studentId] = next;
      return { ...prev, drafts };
    });
  };
  const changes = Object.entries<GradeDraft>(selectedGrades?.drafts ?? {}).filter(([id, row]) =>
    row.score !== '' || row.feedback.trim() !== '' || Boolean(selectedGrades?.stored[id]));
  const invalid = changes.some(([, grade]) => !/^\d{1,3}$/.test(grade.score) || Number(grade.score) > 100);

  const save = async () => {
    if (!canEdit || !assignmentId || !selectedGrades || !changes.length || invalid || saving || creating) return;
    setSaving(true);
    try {
      const result = await request<{ saved: number }>('/api/academics/grades/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignmentId, grades: changes.map(([studentId, row]) => ({
          studentId, score: Number(row.score), feedback: row.feedback,
        })) }),
      });
      setGradeState(prev => {
        if (!prev || prev.assignmentId !== assignmentId) return prev;
        const stored = { ...prev.stored };
        changes.forEach(([studentId, row]) => { stored[studentId] = { score: String(Number(row.score)), feedback: row.feedback.trim() }; });
        return { ...prev, stored, drafts: {} };
      });
      toast.success(`${result.saved} nilai tersimpan dan tersedia di Portal Wali.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Nilai belum tersimpan.');
    } finally { setSaving(false); }
  };

  return (
    <section aria-labelledby="mini-report-heading" className="space-y-5">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-[#8EB69B]">Akademik Santri</p>
        <h2 id="mini-report-heading" className="mt-1 flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-[#DAF1DE]">
          <BookOpen className="h-6 w-6 text-emerald-600" aria-hidden /> Rapor Mini
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-[#8EB69B]">Nilai dan umpan balik yang tersimpan tampil untuk wali yang terhubung.</p>
      </header>
      <div className="bqa-card space-y-5 p-4 sm:p-6">
        <label className="block text-sm font-semibold">
          1. Jadwal dan kelas
          <select className={`mt-2 ${field}`} value={scheduleId} onChange={e => changeSchedule(e.target.value)} disabled={creating || saving}>
            <option value="">Pilih jadwal mengajar</option>
            {mySchedules.map(s => <option key={s.id} value={s.id}>{s.unit} · {s.className} · {s.subject} ({s.dayOfWeek} {s.startTime})</option>)}
          </select>
        </label>
        {!mySchedules.length && <p role="status" className="text-sm text-slate-600 dark:text-[#8EB69B]">Belum ada jadwal akademik yang dapat dibuka.</p>}

        {selectedSchedule && <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-[#235347]">
          <label className="block text-sm font-semibold">
            2. Penilaian
            <select className={`mt-2 ${field}`} value={assignmentId} onChange={e => chooseAssignment(e.target.value)} disabled={creating || saving || !assignmentList?.data?.length}>
              <option value="">{!assignmentList ? 'Memuat penilaian…' : !assignmentList.data?.length ? 'Belum ada penilaian' : 'Pilih tugas atau evaluasi'}</option>
              {assignmentList?.data?.map(a => <option key={a.id} value={a.id}>{a.title} · {formatDate(a.deadline)}</option>)}
            </select>
          </label>
          {assignmentList?.error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-200">
            {assignmentList.error} <button type="button" className="underline" onClick={() => { setAssignments(undefined); setAssignmentVersion(v => v + 1); }}>Coba lagi</button>
          </p>}
          {canEdit && <form onSubmit={createAssignment} className="grid gap-3 rounded-xl bg-slate-50 p-3 dark:bg-[#0B2B26] sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto] sm:items-end">
            <label className="block min-w-0 text-sm font-semibold">Nama penilaian baru
              <input className={`mt-1 ${field}`} value={newTitle} onChange={e => setNewTitle(e.target.value)} maxLength={150} required placeholder="Contoh: Kuis Bab 1" disabled={creating || saving} />
            </label>
            <label className="block min-w-0 text-sm font-semibold">Tanggal penilaian
              <input className={`mt-1 ${field}`} type="date" value={deadline} onChange={e => setDeadline(e.target.value)} required disabled={creating || saving} />
            </label>
            <button type="submit" className="bqa-btn-emerald inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50" disabled={creating || saving || !newTitle.trim()}>
              <PlusCircle className="h-4 w-4" aria-hidden /> {creating ? 'Membuat…' : 'Buat penilaian'}
            </button>
          </form>}
        </div>}

        {assignmentId && <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-[#235347]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">3. Nilai santri</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-[#8EB69B]">{canEdit
                ? 'Skor bulat 0–100. Biarkan kosong jika belum dinilai, tulis 0 jika memang nilainya nol.'
                : 'Hanya lihat. Nilai dikelola guru pengampu atau admin.'}</p>
            </div>
            {canEdit && <button type="button" onClick={save} disabled={saving || creating || !changes.length || invalid}
              className="bqa-btn-emerald inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
              <Save className="h-4 w-4" aria-hidden /> {saving ? 'Menyimpan…' : `Simpan${changes.length ? ` ${changes.length}` : ''} nilai`}
            </button>}
          </div>
          {invalid && <p role="alert" className="text-sm text-rose-700 dark:text-rose-200">Isi skor bulat 0–100 untuk setiap perubahan. Mengosongkan nilai tersimpan tidak menghapusnya.</p>}
          {currentGradeError ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-200">{currentGradeError}{' '}
            <button type="button" className="underline" onClick={() => { setGradeError(undefined); setGradeVersion(v => v + 1); }}>Coba lagi</button></p>
            : !selectedGrades ? <p role="status" className="text-sm">Memuat daftar santri dan nilai…</p>
            : !selectedGrades.students.length ? <p role="status" className="text-sm text-slate-600 dark:text-[#8EB69B]">Belum ada santri aktif di kelas ini.</p>
            : <ul className="space-y-2" aria-label="Daftar nilai santri">{selectedGrades.students.map(student => {
              const row = selectedGrades.drafts[student.id] ?? selectedGrades.stored[student.id] ?? emptyGrade;
              return <li key={student.id} className="grid gap-3 rounded-xl border border-slate-200 p-3 dark:border-[#235347] sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,2fr)] sm:items-center">
                <div className="min-w-0"><p className="break-words text-sm font-semibold">{student.name}</p><p className="text-xs text-slate-600 dark:text-[#8EB69B]">NIS {student.nis}</p></div>
                <input aria-label={`Skor ${student.name}`} className={field} type="number" min="0" max="100" step="1" placeholder="—"
                  value={row.score} onChange={e => changeGrade(student.id, 'score', e.target.value)} readOnly={!canEdit} disabled={saving || creating} />
                <input aria-label={`Umpan balik ${student.name}`} className={field} placeholder="Umpan balik (opsional)" maxLength={1000}
                  value={row.feedback} onChange={e => changeGrade(student.id, 'feedback', e.target.value)} readOnly={!canEdit} disabled={saving || creating} />
              </li>;
            })}</ul>}
        </div>}
      </div>
    </section>
  );
};
