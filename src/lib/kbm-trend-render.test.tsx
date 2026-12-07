import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardRecordDonut } from '../components/DashboardVisuals';
import { DepthBar, KbmTrendChart, kbmTrendSeries } from '../components/KbmTrendChart';

test('trend renders two independent series and exposes exact numbers in a table', () => {
  const chart = { title:'Tren KBM', takeaway:'', note:'', series:kbmTrendSeries,
    rows:[{ label:'1–7', presence:7, journals:3 }, {label:'8–14', presence:0, journals:2}] };
  const html = renderToStaticMarkup(<KbmTrendChart chart={chart} />);
  assert.equal(html.match(/<polyline/g)?.length,2);
  assert.match(html,/stroke-dasharray="5 4"/);
  assert.match(html,/Lihat angka tren/);
  assert.match(html,/Tanggal \(WIB\)/);
  assert.equal(html.match(/<linearGradient/g)?.length,2);
  assert.match(html,/>7<\/td>/);
  assert.match(html,/>0<\/td>/);
  assert.doesNotMatch(renderToStaticMarkup(<KbmTrendChart chart={{...chart,rows:[]}} />),/<svg/);
});

test('decorative bar bevel preserves front face geometry; zero is never drawn', () => {
  const render = (height: number) => renderToStaticMarkup(<svg><DepthBar x={10} y={20} width={25} height={height} fill="#0d9488" /></svg>);
  assert.match(render(30),/<rect x="10" y="20" width="25" height="30"/);
  assert.match(render(30),/M35,20 V50 H30 V25 Z/);
  assert.doesNotMatch(render(0),/<rect|<path/);
});

test('donut reports volume and composition without inventing a percent from zero rows',()=>{
 const composition={title:'Catatan',basis:'Presensi',primary:{label:'Tepat waktu',count:3},remainder:{label:'Terlambat',count:1}};
 const html=renderToStaticMarkup(<DashboardRecordDonut composition={composition}/>);
 assert.match(html,/75%/);
 assert.match(html,/25%/);
 assert.equal(html.match(/<polyline/g)?.length,2);
 const empty=renderToStaticMarkup(<DashboardRecordDonut composition={{...composition,primary:{...composition.primary,count:0},remainder:{...composition.remainder,count:0}}}/>);
 assert.match(empty,/Belum ada catatan/);
 assert.doesNotMatch(empty,/<svg|0%/);
});
