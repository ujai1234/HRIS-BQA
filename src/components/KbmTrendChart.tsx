import React from 'react';
import { dashboardChartPlot, type DashboardChartModel } from '../lib/dashboard-chart-print';

export const kbmTrendSeries = [
  { key: 'presence', label: 'Presensi hadir', color: '#0d9488' },
  { key: 'journals', label: 'Jurnal terisi', color: '#6366f1' },
];

export function KbmTrendChart({ chart, dateHeading = 'Tanggal' }: { chart: DashboardChartModel; dateHeading?: string }) {
  const { rows, tallest, top, ticks } = dashboardChartPlot({ ...chart, kind: 'line' });
  const left = 40, right = 607, baseline = 122, height = 100;
  const x = (i: number) => left + (right - left) * (i + 0.5) / rows.length;
  const y = (value: number) => baseline - height * value / top;
  const step = Math.max(1, Math.ceil(rows.length / 7));
  if (!tallest) return <p className="mt-4 rounded-lg bg-slate-100 p-4 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-200">Belum ada catatan untuk pilihan ini.</p>;
  return <div className="mt-4 space-y-3">
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {chart.series.map((entry, s) => <li key={entry.key} className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="w-6 border-t-[3px]" style={{ borderColor: entry.color, borderTopStyle: s === 1 ? 'dashed' : 'solid' }} />{entry.label}
      </li>)}
    </ul>
    <svg aria-hidden="true" viewBox="0 0 620 156" className="block w-full drop-shadow-[0_2px_2px_rgba(15,23,42,0.10)]">
      {ticks.map(tick => <g key={tick}>
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'stroke-slate-400 dark:stroke-slate-500' : 'stroke-slate-200 dark:stroke-slate-700'} />
        <text x={left - 5} y={y(tick) + 4} textAnchor="end" className="text-[20px] sm:text-[13px] fill-slate-600 dark:fill-slate-300">{tick}</text>
      </g>)}
      {chart.series.map((entry, s) => <g key={entry.key}>
        <polyline points={rows.map((row, i) => x(i) + ',' + y(row.values[s])).join(' ')} stroke={entry.color} strokeWidth={3} strokeDasharray={s === 1 ? '5 4' : undefined} fill="none" vectorEffect="non-scaling-stroke" />
        {rows.length <= 10 && rows.map((row, i) => s === 1 ?
          <rect key={i} x={x(i) - 3} y={y(row.values[s]) - 3} width={6} height={6} stroke={entry.color} strokeWidth={2} className="fill-white dark:fill-slate-900" /> :
          <circle key={i} cx={x(i)} cy={y(row.values[s])} r={4} fill={entry.color} />)}
      </g>)}
      {rows.map((row, i) => (i % step === 0 && i < rows.length - step / 2 || i === rows.length - 1) &&
        <text key={i} x={x(i)} y="149" textAnchor="middle" className="text-[20px] sm:text-[15px] fill-slate-600 dark:fill-slate-300">{row.label}</text>)}
    </svg>
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold text-emerald-800 dark:text-emerald-300">Lihat angka tren</summary>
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
