import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { KepsekUnit } from '../lib/kepsek-dashboard';

export const kepsekPanel = 'min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-[#163832] dark:bg-[#0B2B26]';
export const kepsekMuted = 'text-sm text-slate-600 dark:text-emerald-100/75';
export const kepsekControl = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium bg-white dark:bg-[#051F20] dark:border-[#325149] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500';
export const kepsekAction = 'inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 px-3 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500';

export function KepsekRefresh({ refresh, loading }: { refresh: () => void; loading: boolean }) {
  return <button type="button" className={kepsekControl + ' inline-flex items-center gap-2'} onClick={refresh} disabled={loading}>
    <RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')} aria-hidden="true" />
    Muat ulang
  </button>;
}

export function KepsekUnitSelect({ unit, change }: { unit: KepsekUnit; change: (unit: KepsekUnit) => void }) {
  return <label className="flex items-center gap-2 text-sm">
    Unit
    <select className={kepsekControl} value={unit} onChange={e => change(e.target.value as KepsekUnit)}>
      <option value="ALL">Semua unit</option>
      <option value="SMP">SMP</option>
      <option value="MA">MA</option>
      <option value="PESANTREN">Pesantren</option>
      <option value="UMUM">Umum</option>
    </select>
  </label>;
}

export function KepsekMetric({ label, value, detail, attention }: { label: string; value: number | string; detail: string; attention?: boolean }) {
  return <div className={kepsekPanel + ' p-4 sm:p-5'}>
    <div className={kepsekMuted + ' font-semibold'}>{label}</div>
    <div className={'mt-2 text-3xl font-bold tabular-nums ' + (attention ? 'text-amber-800 dark:text-amber-300' : '')}>{value}</div>
    <p className={kepsekMuted + ' mt-1 text-xs'}>{detail}</p>
  </div>;
}

export function KepsekDataNotice({ loading, failed }: { loading: boolean; failed: boolean }) {
  return <p role={failed ? 'alert' : 'status'} className={kepsekPanel + ' p-5 ' + kepsekMuted}>
    {loading ? 'Memuat data HRIS…' : failed ? 'Data HRIS gagal dimuat. Pilih Muat ulang untuk mencoba lagi.' : 'Tidak ada data pada pilihan ini.'}
  </p>;
}

export function KepsekSeries({
  title, description, values, legend, empty,
}: {
  title: string;
  description: string;
  values: { label: string; date: string; first: number; second: number }[];
  legend: [string, string];
  empty: string;
}) {
  const max = Math.max(0, ...values.map(point => point.first + point.second));
  return <figure className={kepsekPanel + ' p-4 sm:p-5'}>
    <figcaption><h2 className="text-base font-bold">{title}</h2><p className={kepsekMuted + ' mt-1'}>{description}</p></figcaption>
    {!max ? <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600 dark:bg-[#051F20] dark:text-emerald-100/75">{empty}</p> : <>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs">
        <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-600 dark:bg-emerald-400" />{legend[0]}</span>
        <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-amber-600 dark:bg-amber-400" />{legend[1]}</span>
      </div>
      <ol className="mt-4 space-y-2.5">
        {values.map(point => <li key={point.date} className="grid grid-cols-[4.25rem_minmax(0,1fr)_1.75rem] items-center gap-2 text-xs">
          <span>{point.label}</span>
          <div className="flex h-3.5 overflow-hidden rounded-md bg-slate-100 dark:bg-[#051F20]" aria-hidden="true">
            <span style={{ width: `${100 * point.first / max}%` }} className="bg-emerald-600 dark:bg-emerald-400" />
            <span style={{ width: `${100 * point.second / max}%` }} className="bg-amber-600 dark:bg-amber-400" />
          </div>
          <span className="sr-only">{point.first} {legend[0]}, {point.second} {legend[1]}</span>
          <span className="text-right font-semibold tabular-nums" aria-hidden="true" title={`${legend[0]}: ${point.first} · ${legend[1]}: ${point.second}`}>{point.first + point.second}</span>
        </li>)}
      </ol>
    </>}
  </figure>;
}

export function KepsekTable({ headers, empty, children, caption }: { headers: string[]; empty?: string; children: React.ReactNode; caption: string }) {
  return <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
    <table className="w-full text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead className="bg-slate-50 text-slate-700 dark:bg-[#051F20] dark:text-emerald-100/80">
        <tr>{headers.map(h => <th key={h} className="px-4 py-3 whitespace-nowrap font-semibold" scope="col">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-100 dark:divide-[#163832]">
        {empty ? <tr><td colSpan={headers.length} className="px-4 py-7 text-sm text-slate-600 dark:text-emerald-100/75">{empty}</td></tr> : children}
      </tbody>
    </table>
  </div>;
}

export function KepsekCell({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-3 align-top">{children}</td>;
}
