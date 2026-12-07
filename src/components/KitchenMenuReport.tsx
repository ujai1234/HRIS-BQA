import React, { useEffect, useState } from 'react';
import { matchesStaffDate, matchesStaffName, type StaffReportFilter } from '../lib/staff-report-filter';
export type KitchenMenuRecord = { staffId:string; staffName:string; date:string; menuToday:string; menuTomorrow:string; updatedAt:string };
export function KitchenMenuReport({ filter }: { filter: StaffReportFilter }) {
  const [rows,setRows] = useState<KitchenMenuRecord[]|null>(null);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const query=new URLSearchParams({ month:filter.month, date:filter.date });
    setRows(null); setError('');
    fetch('/api/kitchen-menus?'+query, {signal:controller.signal,cache:'no-store'})
      .then(async res=>{
        const data=await res.json().catch(()=>null);
        if (!res.ok || !Array.isArray(data)) throw new Error(data?.error || 'Gagal memuat menu dapur.');
        if (!controller.signal.aborted) setRows(data);
      })
      .catch(err=>{ if (!controller.signal.aborted) setError(err instanceof Error?err.message:'Gagal memuat menu dapur.'); });
    return ()=>controller.abort();
  },[filter.month,filter.date,retry]);
  const visible=rows?.filter(row=>matchesStaffDate(filter,row.date) && matchesStaffName(filter.name,row.staffName));
  return <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700" aria-label="Laporan menu dapur">
    <div className="flex justify-between gap-2"><h3 className="font-semibold">Menu Dapur</h3><button type="button" onClick={()=>setRetry(n=>n+1)} className="text-xs font-semibold underline">Segarkan menu</button></div>
    {error ? <p role="alert" className="mt-2 text-sm text-amber-800 dark:text-amber-200">{error}</p>
      : !visible ? <p className="mt-2 text-sm">Memuat menu…</p>
      : !visible.length ? <p className="mt-2 text-sm">Tidak ada menu dapur untuk filter ini.</p>
      : <ul className="mt-3 grid gap-2 sm:grid-cols-2">{visible.map(r=><li key={r.staffId+':'+r.date} className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">
        <p className="font-semibold">{r.staffName} <time className="ml-1 text-xs" dateTime={r.date}>{r.date}</time></p>
        <p className="mt-1 whitespace-pre-wrap break-words">Menu: {r.menuToday||'—'}</p>
        <p className="mt-1 whitespace-pre-wrap break-words">Rencana: {r.menuTomorrow||'—'}</p>
      </li>)}</ul>}
  </section>;
}
