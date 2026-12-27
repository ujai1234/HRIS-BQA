import React from 'react';
import { dashboardCompositionTotal, type DashboardComposition } from '../lib/dashboard-chart-print';

type Tone = 'sky' | 'teal' | 'amber' | 'violet' | 'slate' | 'rose';
export function DashboardMetricTile({ label, value, detail, tone }: { label:string; value:string | number; detail?:string; tone?:Tone }) {
  const severity = tone === 'amber' || tone === 'rose' ? tone : undefined;
  return <div data-severity={severity} className="hris-stat min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
    <dt className="hris-stat-label text-sm font-medium">{label}</dt>
    <dd className="mt-1 break-words text-2xl font-semibold tabular-nums tracking-tight text-slate-900 sm:text-[1.85rem] dark:text-slate-100">{typeof value === 'number' ? value.toLocaleString('id-ID') : value}</dd>
    {detail && <dd className="mt-1 text-xs leading-snug text-slate-600 dark:text-slate-300">{detail}</dd>}
  </div>;
}

const pct = new Intl.NumberFormat('id-ID',{style:'percent',maximumFractionDigits:1});
const num = new Intl.NumberFormat('id-ID');
export function DashboardRecordDonut({ composition }: { composition: DashboardComposition }) {
  const total=dashboardCompositionTotal(composition);
  const share=total ? composition.primary.count / total : 0;
  const point=(part:number,r:number)=>[140 + r*Math.sin(2*Math.PI*part), 85 - r*Math.cos(2*Math.PI*part)];
  const [endX,endY]=point(share,64);
  const colors=['#298461','#829899'];
  return <figure data-chart-style="hris-record-donut" className="h-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-700 dark:bg-slate-900">
    <figcaption><h2 className="font-bold">{composition.title}</h2><p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{composition.basis}</p></figcaption>
    {total ? <>
      <svg aria-hidden="true" viewBox="0 0 280 166" className="mx-auto block w-full max-w-[17.5rem]">
        <circle cx="140" cy="85" r="64" fill={share === 1 ? colors[0] : colors[1]}/>
        {share > 0 && share < 1 && <path d={`M140 85 L140 21 A64 64 0 ${share>0.5?1:0} 1 ${endX} ${endY} Z`} fill={colors[0]} className="stroke-white dark:stroke-slate-900" strokeWidth="1.5"/>}
        <circle cx="140" cy="85" r="37" className="fill-white dark:fill-slate-900"/>
        <text x="140" y="85" textAnchor="middle" className="fill-slate-900 text-[20px] font-semibold dark:fill-slate-100">{num.format(total)}</text>
        <text x="140" y="100" textAnchor="middle" className="fill-slate-600 text-[11px] dark:fill-slate-300">Sesi tercatat</text>
        {share>0 && share<1 && [share,1-share].map((value,i)=>{
          const mid=i===0?share/2:share+value/2;
          const [x,y]=point(mid,64),[kx,ky]=point(mid,75);
          const tx=i===0?231:49;
          return <g key={i}><polyline points={`${x},${y} ${kx},${ky} ${tx},${ky}`} fill="none" stroke={colors[i]} strokeWidth="1"/>
            <text x={tx+(i===0?4:-4)} y={ky+4} textAnchor={i===0?'start':'end'} className="fill-slate-900 text-[13px] font-bold dark:fill-slate-100">{pct.format(value)}</text>
          </g>;
        })}
      </svg>
      <ul className="mx-auto max-w-[17.5rem] space-y-2 text-xs">
        {[composition.primary,composition.remainder].map((part,i)=><li key={part.label} className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{backgroundColor:colors[i]}}/>{part.label}</span>
          <strong className="shrink-0 tabular-nums">{num.format(part.count)} <span className="font-normal text-slate-600 dark:text-slate-300">· {pct.format(part.count/total)}</span></strong>
        </li>)}
      </ul>
    </> : <p className="mt-5 text-sm text-slate-600 dark:text-slate-300">Belum ada catatan.</p>}
  </figure>;
}
