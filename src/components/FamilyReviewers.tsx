import { useState } from 'react';
import { toast } from 'sonner';
import { useConfirm } from '../context/ConfirmContext';

type Reviewer = { id: string; name: string; unit: string; self: number; enabled: number };
const url = '/api/admin/family-reviewers';

export function FamilyReviewers() {
  const { confirm } = useConfirm();
  const [rows, setRows] = useState<Reviewer[]>([]);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      setRows(await response.json());
    } catch {
      setRows([]);
      toast.error('Daftar izin belum dapat dimuat.');
    } finally {
      setBusy(false);
    }
  }

  async function change(row: Reviewer) {
    const action = row.enabled ? 'Cabut izin' : 'Beri izin';
    if (!await confirm({
      title: action + ' TU',
      message: action + ' untuk ' + row.name + ' agar dapat melihat dokumen dan mengubah data seluruh keluarga?',
      confirmText: action, cancelText: 'Batal', variant: 'warning',
    })) return;
    setBusy(true);
    try {
      const response = await fetch(url + '/' + encodeURIComponent(row.id), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !row.enabled }),
      });
      if (response.status === 428) return toast.error('Masuk kembali untuk mengubah izin TU.');
      if (!response.ok) throw new Error();
      toast.success('Izin TU diperbarui.');
      await load();
    } catch {
      toast.error('Izin belum dapat diperbarui.');
    } finally {
      setBusy(false);
    }
  }

  return <details className="bqa-card p-4 text-sm" onToggle={e => { if (e.currentTarget.open) void load(); }}>
    <summary className="cursor-pointer font-bold">Izin TU untuk profil keluarga</summary>
    <p className="my-3">Petugas dapat membaca dokumen dan mengubah teks seluruh keluarga. Minta admin lain untuk memberikan izin kepada Anda.</p>
    {busy && <p role="status">Memproses…</p>}
    {rows.map(row => <div key={row.id} className="flex items-center justify-between gap-3 border-t py-2">
      <span>{row.name} · {row.unit}{row.self ? ' (Anda)' : ''}</span>
      <button type="button" className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-60"
        disabled={busy || (!!row.self && !row.enabled)} onClick={() => change(row)}>
        {row.enabled ? 'Cabut izin' : row.self ? 'Tanpa izin' : 'Beri izin'}
      </button>
    </div>)}
  </details>;
}
