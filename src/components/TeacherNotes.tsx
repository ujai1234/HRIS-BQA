import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Plus, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useHRIS } from '../context/HRISContext';

const categories = { KEDISIPLINAN: 'Kedisiplinan', PRESTASI: 'Prestasi', AKADEMIK: 'Akademik' } as const;
type Category = keyof typeof categories;
type Visibility = 'INTERNAL' | 'WALI';
type Student = { id: string; name: string; nis: string; className: string; classPesantren: string | null };
type Note = { id: string; studentId: string; studentName: string | null; type: Category; note: string; visibility: Visibility; createdAt: string | null };
type Snapshot = { key: string; students: Student[]; notes: Note[]; error?: string };
const emptyForm = { studentId: '', type: 'AKADEMIK' as Category, visibility: 'INTERNAL' as Visibility, note: '' };

const panel = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-[#163832] dark:bg-[#0B2B26]';
const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600 dark:border-[#315950] dark:bg-[#163832] dark:text-[#DAF1DE]';
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#163832] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B2B26] disabled:opacity-50 dark:bg-[#8EB69B] dark:text-[#051F20]';
const subtle = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-[#315950] dark:hover:bg-[#163832]';
const formatDate = (value: string | null) => {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.valueOf())
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(date) + ' WIB'
    : 'Tanggal tidak tercatat';
};

async function request<T>(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || 'Permintaan belum berhasil. Silakan coba lagi.');
  return payload as T;
}

export function TeacherNotes({ readOnly = false }: { readOnly?: boolean }) {
  const { currentUserId, currentRole } = useHRIS();
  // Reset the form and fetched content when the authenticated staff profile changes.
  return <div key={`${currentUserId}:${currentRole}`}><ContactBookStaff readOnly={readOnly} /></div>;
}

function ContactBookStaff({ readOnly }: { readOnly: boolean }) {
  const [version, refresh] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Visibility | ''>('');
  const [writing, setWriting] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState<string>();
  const key = `${version}:${readOnly}`;
  const current = snapshot?.key === key ? snapshot : undefined;

  useEffect(() => {
    const controller = new AbortController();
    const staffNotes = request<{ data: Note[] }>('/api/notes', { signal: controller.signal });
    const roster = readOnly ? Promise.resolve({ data: [] as Student[] })
      : request<{ data: Student[] }>('/api/notes/students', { signal: controller.signal });
    Promise.all([staffNotes, roster])
      .then(([notes, students]) => {
        if (!Array.isArray(notes?.data) || !Array.isArray(students?.data)) throw new Error('Data Buku Penghubung belum dapat dimuat.');
        if (!controller.signal.aborted) setSnapshot({ key, notes: notes.data, students: students.data });
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setSnapshot({ key, notes: [], students: [], error: reason instanceof Error ? reason.message : 'Buku Penghubung belum dapat dimuat.' });
      });
    return () => controller.abort();
  }, [key, readOnly]);

  const visibleNotes = current?.notes.filter(row => (!filter || row.visibility === filter) &&
    ((row.studentName || '').toLowerCase().includes(search.trim().toLowerCase()) || row.note.toLowerCase().includes(search.trim().toLowerCase()))) ?? [];
  const published = form.visibility === 'WALI';

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || readOnly) return;
    setError('');
    setBusy(true);
    try {
      await request('/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      toast.success(published ? 'Catatan diterbitkan di Portal Wali.' : 'Catatan internal disimpan.');
      setForm(emptyForm);
      setWriting(false);
      refresh(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Catatan belum dapat disimpan.');
    } finally {
      setBusy(false);
    }
  };

  const changeVisibility = async (item: Note) => {
    if (changing || readOnly) return;
    const publish = item.visibility !== 'WALI';
    if (!window.confirm(publish
      ? 'Terbitkan catatan ini? Semua akun wali yang sudah terhubung ke santri ini dapat membacanya.'
      : 'Tarik catatan dari Portal Wali? Catatan tetap tersimpan di HRIS.')) return;
    setChanging(item.id);
    try {
      await request(`/api/notes/${encodeURIComponent(item.id)}/visibility`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility: publish ? 'WALI' : 'INTERNAL' }),
      });
      toast.success(publish ? 'Catatan diterbitkan di Portal Wali.' : 'Catatan ditarik dari Portal Wali.');
      refresh(value => value + 1);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Tujuan catatan belum dapat diubah.');
    } finally {
      setChanging(undefined);
    }
  };

  return <section className="space-y-4 text-slate-800 dark:text-[#DAF1DE]">
    <header className={`${panel} flex flex-wrap items-start justify-between gap-4`}>
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700 dark:bg-[#163832] dark:text-[#8EB69B]"><BookOpen className="h-5 w-5" aria-hidden /></span>
        <div>
          <h2 className="text-xl font-bold">Buku Penghubung</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#8EB69B]">Simpan catatan internal atau terbitkan untuk wali santri.</p>
        </div>
      </div>
      {!readOnly && <button type="button" aria-expanded={writing} disabled={!current || !!current.error || !current.students.length}
        onClick={() => { setError(''); setWriting(value => !value); }} className={primary}>
        <Plus className="h-4 w-4" aria-hidden /> Tulis catatan
      </button>}
    </header>

    {writing && !readOnly && <form onSubmit={save} className={`${panel} space-y-4`}>
      <h3 className="font-bold">Tulis catatan santri</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-semibold">Santri
          <select required value={form.studentId} onChange={event => setForm({ ...form, studentId: event.target.value })} className={input}>
            <option value="">Pilih nama santri</option>
            {current?.students.map(student => <option key={student.id} value={student.id}>{student.name} · {student.className}{student.classPesantren ? ` / ${student.classPesantren}` : ''} · {student.nis}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-semibold">Kategori
          <select value={form.type} onChange={event => setForm({ ...form, type: event.target.value as Category })} className={input}>
            {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="rounded-xl border border-slate-200 p-3 text-sm dark:border-[#315950]">
        <legend className="px-1 font-semibold">Siapa yang boleh melihat?</legend>
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2"><input type="radio" name="note-visibility" checked={!published} onChange={() => setForm({ ...form, visibility: 'INTERNAL' })} /> Internal HRIS</label>
          <label className="flex items-center gap-2"><input type="radio" name="note-visibility" checked={published} onChange={() => setForm({ ...form, visibility: 'WALI' })} /> Wali santri</label>
        </div>
        <p className="mt-2 text-xs text-slate-600 dark:text-[#8EB69B]">{published
          ? 'Muncul di Portal untuk akun wali yang terhubung. Tidak dikirim lewat WhatsApp.'
          : 'Hanya akun HRIS yang berwenang. Tidak tampil di Portal Wali.'}</p>
      </fieldset>
      <label className="block space-y-1 text-sm font-semibold">Isi catatan
        <textarea required rows={4} maxLength={2000} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })}
          placeholder={published ? 'Tulis informasi yang boleh dibaca wali…' : 'Tulis catatan internal…'} className={input} />
      </label>
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-200">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" disabled={busy} onClick={() => setWriting(false)} className={subtle}>Batal</button>
        <button type="submit" disabled={busy || !form.note.trim()} className={primary}>{busy ? 'Menyimpan…' : published ? 'Terbitkan ke Portal Wali' : 'Simpan internal'}</button>
      </div>
    </form>}

    <div className={`${panel} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold">Riwayat catatan</h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-[#8EB69B]">Menampilkan hingga 200 catatan terbaru dalam akses Anda.</p></div>
        <button type="button" disabled={!current} onClick={() => refresh(value => value + 1)} className={subtle}><RefreshCw className="h-4 w-4" aria-hidden /> Perbarui</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="relative">
          <span className="sr-only">Cari nama santri atau isi catatan</span>
          <Search aria-hidden className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari nama atau isi catatan…" className={`${input} pl-9`} />
        </label>
        <label><span className="sr-only">Saring tujuan catatan</span>
          <select className={input} value={filter} onChange={event => setFilter(event.target.value as Visibility | '')}>
            <option value="">Semua tujuan</option><option value="INTERNAL">Internal HRIS</option><option value="WALI">Tampil di Portal Wali</option>
          </select>
        </label>
      </div>
      {!current ? <p role="status" className="text-sm">Memuat Buku Penghubung…</p> :
        current.error ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-200">{current.error}</p> :
        !visibleNotes.length ? <div className="space-y-1 rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-600 dark:border-[#315950] dark:text-[#8EB69B]">
          <p>{search || filter ? 'Tidak ada catatan yang cocok.' : 'Belum ada catatan yang tercatat.'}</p>
          {!readOnly && !current.students.length && <p>Tidak ada santri aktif dalam cakupan kelas akun ini.</p>}
        </div> : <ul className="space-y-3">
          {visibleNotes.map(item => <li key={item.id} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#315950] dark:bg-[#163832]/60">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 break-words">
                <h4 className="text-sm font-bold">{item.studentName || 'Santri tidak tersedia'}</h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#8EB69B]">{categories[item.type] || 'Catatan'} · {formatDate(item.createdAt)}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${item.visibility === 'WALI' ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>
                {item.visibility === 'WALI' ? 'Tampil di Portal Wali' : 'Internal HRIS'}
              </span>
            </div>
            <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">{item.note}</p>
            {!readOnly && <button type="button" disabled={!!changing} onClick={() => void changeVisibility(item)} className={subtle}>
              {changing === item.id ? 'Memproses…' : item.visibility === 'WALI' ? 'Tarik dari Portal' : 'Terbitkan ke Portal'}
            </button>}
          </li>)}
        </ul>}
    </div>
  </section>;
}
