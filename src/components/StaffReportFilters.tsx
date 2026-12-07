import React, { useState } from 'react';
import { parsePeriodPrefix } from '../utils/formatters';
import type { StaffDivision, StaffReportFilter } from '../lib/staff-report-filter';

export function useStaffReportFilter(period: string) {
  const defaultMonth = parsePeriodPrefix(period);
  const [chosenMonth, setChosenMonth] = useState<string>();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [division, setDivision] = useState<StaffDivision>('ALL');
  const month = chosenMonth ?? defaultMonth;
  const changeMonth = (value: string) => { setChosenMonth(value); setDate(''); };
  const changeDate = (value: string) => { setDate(value); if (value) setChosenMonth(value.slice(0,7)); };
  const reset = () => { setChosenMonth(undefined); setDate(''); setName(''); setDivision('ALL'); };
  const filter: StaffReportFilter = { month,date,name,division };
  return {filter, changeMonth, changeDate, setName, setDivision, reset};
}
type Controls = ReturnType<typeof useStaffReportFilter>;
const field = 'rounded-lg border border-slate-300 bg-transparent px-2 py-1.5 text-sm dark:border-slate-600';
export function StaffReportFilters({ controls }: { controls: Controls }) {
  const { filter,changeMonth,changeDate,setName,setDivision,reset } = controls;
  return <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700" role="group" aria-label="Filter laporan operasional">
    <label className="grid gap-1 text-xs font-semibold">Cari nama staf<input type="search" value={filter.name} onChange={e=>setName(e.target.value)} placeholder="Ketik nama" className={field} /></label>
    <label className="grid gap-1 text-xs font-semibold">Bulan laporan<input type="month" value={filter.month} onChange={e=>changeMonth(e.target.value)} className={field} /></label>
    <label className="grid gap-1 text-xs font-semibold">Tanggal tertentu<input type="date" value={filter.date} onChange={e=>changeDate(e.target.value)} className={field} /></label>
    <label className="grid gap-1 text-xs font-semibold">Divisi<select value={filter.division} onChange={e=>setDivision(e.target.value as StaffDivision)} className={field}>
      <option value="ALL">Semua divisi</option><option value="SARPRAS">Sarpras</option><option value="DAPUR">Dapur</option>
    </select></label>
    <button type="button" onClick={reset} className="px-2 py-1.5 text-sm font-semibold underline">Reset filter</button>
    <p className="basis-full text-xs text-slate-600 dark:text-slate-300">Gunakan bulan untuk rekap. Isi tanggal jika ingin melihat satu hari (WIB).</p>
  </div>;
}
