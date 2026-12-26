import React, { useEffect, useId, useRef, useState } from 'react';
import { dashboardChartPlot, type DashboardChartModel } from '../lib/dashboard-chart-print';

export const kbmTrendSeries = [
  { key: 'presence', label: 'Presensi hadir', color: '#149581' },
  { key: 'journals', label: 'Jurnal terisi', color: '#d89428' },
];

export function KbmTrendChart({ chart, dateHeading = 'Tanggal' }: { chart: DashboardChartModel; dateHeading?: string }) {
  const id=useId();
  const holder=useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [width,setWidth]=useState(440);
  useEffect(()=>{
    if (!holder.current || typeof ResizeObserver === 'undefined') return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(240,Math.round(entry.contentRect.width))));
    observer.observe(holder.current);
    return ()=>observer.disconnect();
  },[]);
  const { rows, tallest, top, ticks } = dashboardChartPlot({ ...chart, kind: 'line' });
  const left = 36, right = width - 15, baseline = 144, height = 125;
  const step = Math.max(1, Math.ceil(rows.length / Math.max(3, Math.floor((right - left) / 65))));
  const x = (i: number) => left + (right - left) * (i + 0.5) / rows.length;
  const y = (value: number) => baseline - height * value / top;
  if (!tallest) return <p className="mt-4 rounded-lg bg-slate-100 p-4 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-200">Belum ada catatan.</p>;
  return <div ref={holder} className="bqa-trend mt-3 min-w-0 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
      <span className="font-semibold text-slate-600 dark:text-slate-300">Sesi</span>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {chart.series.map((entry, s) => <li key={entry.key} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="w-5 border-t-[2.5px]" style={{ borderColor: entry.color, borderTopStyle: s === 1 ? 'dashed' : 'solid' }} />{entry.label}
        </li>)}
      </ul>
    </div>
    <svg onPointerMove={event => {
      const box = event.currentTarget.getBoundingClientRect();
      const ratio = ((event.clientX - box.left) * width / box.width - left) / (right-left);
      setSelected(Math.max(0, Math.min(rows.length-1, Math.floor(ratio * rows.length))));
    }} onPointerLeave={() => setSelected(null)} aria-hidden="true" data-chart-style="hris-area-line" viewBox={`0 0 ${width} 190`} className="block h-auto w-full">
      <defs>{chart.series.map((entry,s)=><linearGradient key={entry.key} id={`${id}-${s}`} x1="0" y1="0" x2="0" y2="100%">
        <stop stopColor={entry.color} stopOpacity=".25"/><stop offset="100%" stopColor={entry.color} stopOpacity=".025"/>
      </linearGradient>)}</defs>
      {ticks.map(tick => <g key={tick}>
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'stroke-slate-300 dark:stroke-slate-600' : 'stroke-slate-200 dark:stroke-slate-700'} />
        <text x={left - 5} y={y(tick) + 4} textAnchor="end" className="fill-slate-600 text-[12px] dark:fill-slate-300">{tick}</text>
      </g>)}
      {chart.series.map((entry,s)=> rows.length > 1 && <path key={entry.key} d={`M ${x(0)} ${baseline} L ${rows.map((row,i)=>x(i)+' '+y(row.values[s])).join(' L ')} L ${x(rows.length-1)} ${baseline} Z`} fill={`url(#${id}-${s})`}/>)}
      {chart.series.map((entry, s) => <g key={entry.key}>
        <polyline points={rows.map((row, i) => x(i) + ',' + y(row.values[s])).join(' ')} stroke={entry.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={s === 1 ? '5 4' : undefined} fill="none" vectorEffect="non-scaling-stroke" />
        {rows.length <= 10 && rows.map((row, i) => s === 1 ?
          <rect key={i} x={x(i) - 3} y={y(row.values[s]) - 3} width={6} height={6} rx="1" fill={entry.color} /> :
          <circle key={i} cx={x(i)} cy={y(row.values[s])} r={3.5} fill={entry.color} />)}
      </g>)}
      {rows.map((row, i) => (i % step === 0 && i < rows.length - step / 2 || i === rows.length - 1) &&
        <g key={i}><text x={x(i)} y="161" textAnchor="middle" className="fill-slate-600 text-[12px] dark:fill-slate-300">{row.label}</text>
          <rect x={x(i)-11} y="14" width="22" height="130" fill="transparent"><title>{row.label} · {chart.series.map((s,index)=>`${s.label}: ${row.values[index]}`).join(' · ')}</title></rect>
        </g>)}
      <text x={(left+right)/2} y="183" textAnchor="middle" className="fill-slate-600 text-[12px] dark:fill-slate-300">{dateHeading} (WIB)</text>
      {selected !== null && rows[selected] && <line x1={x(selected)} x2={x(selected)} y1="10" y2={baseline} stroke="currentColor" strokeDasharray="3 3" opacity=".45" />}
    </svg>
    <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-xs tabular-nums dark:bg-slate-800">
      <strong>{rows[selected ?? -1]?.label ?? rows.at(-1)?.label}</strong>
      {chart.series.map((entry, i) => <span key={entry.key}>{entry.label} <b>{(rows[selected ?? -1] ?? rows.at(-1))?.values[i].toLocaleString('id-ID')}</b></span>)}
    </div>
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold text-sky-800 underline underline-offset-4 dark:text-sky-300">Lihat angka tren</summary>
      <div className="mt-2 overflow-x-auto"><table className="w-full text-left tabular-nums">
        <caption className="sr-only">{chart.title}</caption>
        <thead><tr><th className="p-2" scope="col">{dateHeading}</th>{chart.series.map(entry => <th key={entry.key} className="p-2" scope="col">{entry.label}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr className="border-t border-slate-200 dark:border-slate-700" key={i}><th scope="row" className="p-2">{row.label}</th>{row.values.map((value, s) => <td className="p-2" key={s}>{value.toLocaleString('id-ID')}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  </div>;
}

/** Beveled faces are clipped to the true bar bounds, so the measured height never changes. */
export function DepthBar({ x, y, width, height, fill }: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  if (x == null || y == null || !width || !height || height < 0) return null;
  const d = Math.min(width / 5, height / 3, 5);
  return <g data-chart-style="depth-bar">
    <rect x={x} y={y} width={width} height={height} fill={fill} />
    <path d={`M${x},${y} H${x + width} L${x + width - d},${y + d} H${x + d} Z`} fill="#fff" fillOpacity=".27" />
    <path d={`M${x + width},${y} V${y + height} H${x + width - d} V${y + d} Z`} fill="#000" fillOpacity=".22" />
  </g>;
}
