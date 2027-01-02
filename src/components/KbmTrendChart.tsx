import { useChartReveal } from './useChartReveal';
import React, { useEffect, useId, useState } from 'react';
import { dashboardChartPlot, type DashboardChartModel } from '../lib/dashboard-chart-print';

export const kbmTrendSeries = [
  { key: 'presence', label: 'Hadir', color: '#149581' },
  { key: 'journals', label: 'Jurnal terisi', color: '#d89428' },
];

export function KbmTrendChart({ chart, dateHeading = 'Tanggal' }: { chart: DashboardChartModel; dateHeading?: string }) {
  const id=useId();

  const [selected, setSelected] = useState<number | null>(null);
  const [width,setWidth]=useState(440);
  const { rows, tallest, top, ticks } = dashboardChartPlot({ ...chart, kind: 'line' });
  const hasData = tallest > 0;
  const holder = useChartReveal<HTMLDivElement>(hasData);
  useEffect(()=>{
    if (!holder.current || typeof ResizeObserver === 'undefined') return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(240,Math.round(entry.contentRect.width))));
    observer.observe(holder.current);
    return ()=>observer.disconnect();
  },[hasData]);
  const left = 36, right = width - 29, baseline = 144, height = 125;
  const step = Math.max(1, Math.ceil(rows.length / Math.max(3, Math.floor((right - left) / 65))));
  const x = (i: number) => left + (right - left) * (i + 0.5) / rows.length;
  const y = (value: number) => baseline - height * value / top;
  if (!tallest) return <p className="mt-4 rounded-lg bg-slate-100 p-4 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-200">Belum ada catatan.</p>;
  const active = Math.min(selected ?? rows.length - 1, rows.length - 1);
  const paths = chart.series.map((_, series) => rows.map((row, i) => {
    const point = `${x(i)} ${y(row.values[series])}`;
    if (!i) return `M ${point}`;
    const mid = (x(i - 1) + x(i)) / 2;
    return `C ${mid} ${y(rows[i - 1].values[series])} ${mid} ${y(row.values[series])} ${point}`;
  }).join(' '));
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
    }} aria-hidden="true" data-chart-style="hris-area-line" viewBox={`0 0 ${width} 190`} className="block h-auto w-full">
      <defs>{chart.series.map((entry,s)=><linearGradient key={entry.key} id={`${id}-${s}`} x1="0" y1="0" x2="0" y2="100%">
        <stop stopColor={entry.color} stopOpacity=".13"/><stop offset="100%" stopColor={entry.color} stopOpacity=".025"/>
      </linearGradient>)}</defs>
      {ticks.map(tick => <g key={tick}>
        <line strokeDasharray={tick ? "3 5" : undefined} x1={left} x2={right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'stroke-slate-300 dark:stroke-slate-600' : 'stroke-slate-200 dark:stroke-slate-700'} />
        <text x={left - 5} y={y(tick) + 4} textAnchor="end" className="fill-slate-600 text-[12px] dark:fill-slate-300">{tick}</text>
      </g>)}
      <g key={JSON.stringify(rows)} className="trend-plot">
        {chart.series.map((entry,s)=> rows.length > 1 && <path key={entry.key} d={`${paths[s]} L ${x(rows.length-1)} ${baseline} Z`} fill={`url(#${id}-${s})`}/>)}
        {chart.series.map((entry, s) => <g key={entry.key}>
          <path data-series={entry.key} d={paths[s]} stroke={entry.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={s === 1 ? '5 4' : undefined} fill="none" vectorEffect="non-scaling-stroke" />
          {rows.map((row, i) => rows.length > 10 && i !== active ? null : s === 1 ?
            <rect key={i} x={x(i) - 3} y={y(row.values[s]) - 3} width={6} height={6} rx="1" fill={entry.color} /> :
            <circle key={i} cx={x(i)} cy={y(row.values[s])} r={i === active ? 5 : 3.5} stroke="white" strokeWidth="1.5" fill={entry.color} />)}
        </g>)}
      </g>
      {rows.map((row, i) => (i % step === 0 && i <= rows.length - 1 - step || i === rows.length - 1) &&
        <g key={i}><text x={x(i)} y="161" textAnchor="middle" className="fill-slate-600 text-[12px] dark:fill-slate-300">{row.label}</text>
        </g>)}
      <text x={(left+right)/2} y="183" textAnchor="middle" className="fill-slate-600 text-[12px] dark:fill-slate-300">{dateHeading} (WIB)</text>
      {<line x1={x(active)} x2={x(active)} y1="10" y2={baseline} stroke="currentColor" strokeDasharray="3 3" opacity=".45" />}
    </svg>
    {rows.length > 1 && <input type="range" min={0} max={rows.length - 1} value={active}
      aria-label="Pilih periode tren" aria-valuetext={rows[active].label}
      onChange={event => setSelected(event.currentTarget.valueAsNumber)}
      className="block w-full accent-teal-700" />}
    <div aria-live="polite" aria-atomic="true" className="trend-values">
      <strong>{rows[active].label}</strong>
      {chart.series.map((entry, i) => <span key={entry.key}>
        <i aria-hidden="true" style={{ borderColor: entry.color, borderTopStyle: i === 1 ? 'dashed' : 'solid' }} />
        {entry.label} <b>{rows[active].values[i].toLocaleString('id-ID')}</b></span>)}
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

export function DepthBar({ x, y, width, height, fill }: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  if (x == null || y == null || !width || !height || height < 0) return null;
  return <rect x={x} y={y} width={width} height={height} rx={Math.min(4, height / 4)} fill={fill} />;
}
