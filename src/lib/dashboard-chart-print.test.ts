import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dashboardChartPlot, canIncludeDashboardCharts, type DashboardChartSnapshot } from './dashboard-chart-print';
import { createOfficialPdf } from './admin-official-pdf';
import type { OfficialReport } from './admin-official-report';

const report: OfficialReport = {
 title: 'Contoh Ringkasan Pimpinan Yayasan', filename: 'contoh.pdf', rangeLabel: 'November 2026', unit: 'SMP', compact: true,
 detail: 'SIMULASI. Seluruh angka fiktif, bukan laporan resmi.',
 notes: ['Jadwal belum lengkap: angka persentase tidak ditampilkan.'],
 tables: [{title:'Rincian sesi KBM',head:['Unit','Sesi terhitung','Presensi','Jurnal'],rows:[['SMP','26','18','15']],numeric:[1,2,3]}],
};
const chart: DashboardChartSnapshot = {
 month: '2026-11',unit:'SMP',scopeLabel:'November 2026 · SMP',grouping:'week',composition:{title:'Cakupan jurnal kelas',basis:'Dari sesi dengan presensi atau jurnal',primary:{label:'Jurnal terisi',count:15},remainder:{label:'Presensi tanpa jurnal',count:3}},charts:[
  {kind:'line',title:'Tren Aktivitas KBM',takeaway:'Presensi hadir dan jurnal terisi',note:'Jumlah yang tercatat, bukan jumlah jadwal wajib.',
   rows:[{label:'1–7',hadir:4,jurnal:3},{label:'8–14',hadir:6,jurnal:5},{label:'15–21',hadir:5,jurnal:4},{label:'22–28',hadir:3,jurnal:3},{label:'29–30',hadir:0,jurnal:0}],
   series:[{label:'Presensi hadir',key:'hadir',color:'#0d9488'},{label:'Jurnal terisi',key:'jurnal',color:'#6366f1'}]},
  {title:'Presensi KBM',takeaway:'18 sesi hadir tercatat',note:'Jumlah catatan presensi, bukan persentase dari jadwal.',
   rows:[{label:'1–7',hadir:4,izin:2},{label:'8–14',hadir:6,izin:0},{label:'15–21',hadir:5,izin:1},{label:'22–28',hadir:3,izin:0},{label:'29–30',hadir:0,izin:0}],
   series:[{label:'Tepat waktu',key:'hadir',color:'#0d9488'},{label:'Izin / sakit',key:'izin',color:'#64748b'}]},
  {title:'Jurnal Kelas',takeaway:'15 jurnal terisi',note:'Diambil dari jurnal KBM yang tersimpan.',
   rows:[{label:'1–7',jurnal:3,kurang:1},{label:'8–14',jurnal:5,kurang:1},{label:'15–21',jurnal:4,kurang:1},{label:'22–28',jurnal:3,kurang:0},{label:'29–30',jurnal:0,kurang:0}],
   series:[{label:'Jurnal terisi',key:'jurnal',color:'#0d9488'},{label:'Presensi ada, jurnal kosong',key:'kurang',color:'#d97706'}]},
 ],
};

test('PDF attachment requires the same month, unit, and source view as the dashboard',()=>{
 assert.equal(canIncludeDashboardCharts(chart,'2026-11','SMP',false),true);
 assert.equal(canIncludeDashboardCharts(chart,'2026-11','MA',false),false);
 assert.equal(canIncludeDashboardCharts(chart,'2026-12','SMP',false),false);
 assert.equal(canIncludeDashboardCharts(chart,'2026-11','SMP',true),false);
 assert.equal(canIncludeDashboardCharts(undefined,'2026-11','SMP',false),false);
});
test('vector appendix uses current stacked values and keeps academic charts on one A4 page',()=>{
 const trend=dashboardChartPlot(chart.charts[0]);
 assert.equal(trend.tallest,6); // Independent lines do not stack to 11.
 assert.deepEqual(trend.rows[1].values,[6,5]);
 const plot=dashboardChartPlot(chart.charts[1]);
 assert.deepEqual(plot.rows.map(row => row.values),[[4,2],[6,0],[5,1],[3,0],[0,0]]);
 assert.equal(plot.tallest,6);
 const params={number:'CONTOH/KBM/11/2026',issuedOn:'7 Desember 2026',signatures:true};
 const pdf=createOfficialPdf(report,{...params,dashboardCharts:chart});
 assert.equal(pdf.getNumberOfPages(),2);
 const rendered=pdf.output();
 for(const word of ['Grafik dari Dashboard Admin','Pekanan','SMP','Tren Aktivitas KBM','Cakupan jurnal kelas','Presensi KBM','Jurnal Kelas','18 sesi','15 jurnal'])assert.ok(rendered.includes(word),word);
 assert.ok(!rendered.includes('Estimasi Kafa'));
 const daily={...chart,grouping:'day' as const,charts:chart.charts.map(plot=>({...plot,
   rows:Array.from({length:30},(_,i)=>({...plot.rows[i%plot.rows.length],label:String(i+1)}))
 }))};
 assert.equal(createOfficialPdf(report,{...params,dashboardCharts:daily}).getNumberOfPages(),2);
 assert.equal(createOfficialPdf(report,params).getNumberOfPages(),1);
 const empty={...chart,charts:chart.charts.map(plot=>({...plot,rows:[]}))};
 assert.match(createOfficialPdf(report,{...params,dashboardCharts:empty}).output(),/Belum ada catatan/);
 if (process.env.DASHBOARD_PDF_FIXTURE) writeFileSync(process.env.DASHBOARD_PDF_FIXTURE, Buffer.from(pdf.output('arraybuffer')));
});
