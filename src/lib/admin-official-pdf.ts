import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { schoolName, signatoryRoles, type OfficialReport } from './admin-official-report';
import { foundationPercent } from './foundation-report';
import { dashboardChartPlot, dashboardCompositionTotal, type DashboardChartSnapshot } from './dashboard-chart-print';

export type PrintOptions = { number: string; issuedOn: string; signatures: boolean; dashboardCharts?: DashboardChartSnapshot };
const ink: [number, number, number] = [15, 34, 33];
const accent: [number, number, number] = [19, 84, 65];
const muted: [number, number, number] = [70, 85, 92];

function pdfText(value: string) {
  return value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');
}

export function createOfficialPdf(report: OfficialReport, options: PrintOptions) {
  const doc = new jsPDF({ orientation: report.tables.some(t => t.wide) ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setProperties({ title: pdfText(report.title), author: pdfText(schoolName), subject: report.rangeLabel });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = w - margin * 2;
  const bottom = h - 16;
  const paragraph = (value: string, y: number, size: number, bold: boolean, color = ink) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines: string[] = doc.splitTextToSize(pdfText(value), contentWidth);
    const lineHeight = size * 0.42;
    for (const line of lines) {
      if (y > bottom) { doc.addPage(); y = 20; }
      doc.text(line, margin, y);
      y += lineHeight;
    }
    return y;
  };

  doc.setFillColor(...accent);
  doc.rect(margin, 12, 12, 2, 'F');
  let y = paragraph(schoolName, 22, 15, true, accent);
  y = paragraph('Sistem Informasi SDM dan Kegiatan Belajar Mengajar', y + 2, 9, false, muted);
  y = paragraph(report.title, y + 7, 16, true);
  y = paragraph(`Periode: ${report.rangeLabel} | Unit: ${report.unit}`, y + 3, 9.5, false);
  if (report.detail) y = paragraph(report.detail, y + 1, 9, false, muted);
  if (options.number.trim()) y = paragraph(`Nomor dokumen: ${options.number.trim()}`, y + 1, 9.5, false);
  y += 7;

  if (report.chart) {
    const chart = report.chart;
    y = paragraph(chart.title, y, 11, true, accent) + 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...ink);
    let legendX = margin;
    for (const series of chart.series) {
      doc.setFillColor(...series.color);
      doc.rect(legendX, y - 2.5, 3, 2.5, 'F');
      doc.text(series.label, legendX + 5, y);
      legendX += doc.getTextWidth(series.label) + 12;
    }
    y += 7;
    const start = margin + 28;
    const width = contentWidth - 49;
    if (chart.rows.some(row => row.rates.some(rate => rate !== null))) {
      doc.setTextColor(...muted);
      doc.text('0%', start, y - 1.2);
      doc.text('100%', start + width, y - 1.2, { align: 'right' });
    }
    for (const row of chart.rows) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...ink);
      doc.text(pdfText(row.label), margin, y + 4.5);
      doc.setFont('helvetica', 'normal');
      if (row.reason) {
        doc.setTextColor(...muted);
        doc.text(pdfText(row.reason), start, y + 4.5);
      } else {
        row.rates.forEach((rate, index) => {
          if (rate === null || !chart.series[index]) return;
          const lineY = y + index * 4.4;
          doc.setFillColor(236, 241, 243);
          doc.rect(start, lineY, width, 3.3, 'F');
          doc.setFillColor(...chart.series[index].color);
          if (rate > 0) doc.rect(start, lineY, width * rate, 3.3, 'F');
          doc.text(foundationPercent(rate), w - margin, lineY + 2.6, { align: 'right' });
        });
      }
      y += 11.5;
    }
    y += 2;
  }

  for (const table of report.tables) {
    if (y > bottom - 24) { doc.addPage(); y = 20; }
    const columnStyles = Object.fromEntries((table.numeric || []).map(i => [i, { halign: 'right' as const }]));
    const merged = { content: table.title, colSpan: table.head.length,
      styles: { fillColor: [234, 244, 240] as [number, number, number], textColor: accent, fontSize: 10 } };
    autoTable(doc, {
      startY: y, margin: { top: 16, left: margin, right: margin, bottom: 16 },
      head: [[merged], table.head.map(pdfText)],
      body: table.rows.length ? table.rows.map(r => r.map(pdfText)) :
        [[{ content: 'Tidak ada data untuk pilihan ini.', colSpan: table.head.length }]],
      showHead: 'everyPage', theme: 'striped',
      headStyles: { fillColor: accent, textColor: 255, fontSize: 9 },
      styles: { font: 'helvetica', cellPadding: report.compact ? 1.7 : 2.5, fontSize: 9, overflow: 'linebreak', textColor: ink, valign: 'top' },
      alternateRowStyles: { fillColor: [245, 249, 248] }, columnStyles, rowPageBreak: 'avoid',
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + (report.compact ? 4.5 : 7);
  }

  if (report.notes.length) {
    if (y > bottom - 13) { doc.addPage(); y = 20; }
    y = paragraph('Catatan pembacaan', y, 10, true, accent) + 1.5;
    for (const note of report.notes) y = paragraph(note, y, report.compact ? 8 : 9, false, muted) + (report.compact ? 1.5 : 2.5);
  }

  if (options.signatures) {
    y += 8;
    if (y > bottom - 42) { doc.addPage(); y = 20; }
    y = paragraph(`Jakarta, ${options.issuedOn}`, y, 9.5, false) + 5;
    const slot = contentWidth / signatoryRoles.length;
    signatoryRoles.forEach((role, i) => {
      const left = margin + i * slot;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...ink);
      doc.text(role, left + slot / 2, y, { align: 'center', maxWidth: slot - 6 });
      doc.setDrawColor(...muted);
      doc.setLineWidth(0.2);
      doc.line(left + 4, y + 23, left + slot - 4, y + 23);
    });
  }
  if (options.dashboardCharts?.charts.length) {
    const snapshot = options.dashboardCharts;
    doc.addPage();
    y = paragraph('Grafik dari Dashboard Admin', 22, 16, true, accent);
    y = paragraph(snapshot.scopeLabel + ' | ' + (snapshot.grouping === 'day' ? 'Harian' : 'Pekanan') + ' | WIB', y + 2, 10, false, muted);
    y = paragraph('Angka grafik adalah catatan yang tersimpan. Tabel ringkasan menilai catatan terhadap jadwal wajib.', y + 2, 9, false, muted) + 7;
    const compactPlot = snapshot.charts.length === 3;
    for (const chart of snapshot.charts) {
      if (y > bottom - (compactPlot ? 65 : 86)) { doc.addPage(); y = 22; }
      y = paragraph(chart.title, y, 13, true, accent);
      y = paragraph(chart.takeaway, y + 0.8, 10, true);
      const { rows, tallest, top, ticks } = dashboardChartPlot(chart);
      if (!tallest) {
        y = paragraph('Belum ada catatan untuk pilihan ini.', y + 3, 9, false, muted);
      } else {
        let lx = margin;
        y += 3;
        doc.setFontSize(8.5);
        for (const [seriesIndex, entry] of chart.series.entries()) {
          const width = doc.getTextWidth(pdfText(entry.label)) + 10;
          if (lx + width > w - margin) { y += 5; lx = margin; }
          doc.setFillColor(entry.color);
          if (chart.kind === 'line') {
            doc.setDrawColor(entry.color);
            doc.setLineWidth(0.65);
            doc.setLineDashPattern(seriesIndex === 1 ? [1.2, 0.9] : [], 0);
            doc.line(lx, y - 1, lx + 3, y - 1);
            doc.setLineDashPattern([], 0);
          } else doc.rect(lx, y - 2.5, 3, 2.5, 'F');
          doc.setTextColor(...ink);
          doc.text(pdfText(entry.label), lx + 4.5, y);
          lx += width;
        }
        const composition = chart.kind === 'line' ? snapshot.composition : undefined;
        const compositionTotal = composition ? dashboardCompositionTotal(composition) : 0;
        const left = margin + 12, right = w - margin - (compositionTotal ? 59 : 0), hPlot = compactPlot ? 36 : 44;
        const base = y + hPlot + 5, width = right - left, gap = width / rows.length;
        const axisY = (value: number) => base - (value / top) * hPlot;
        doc.setFontSize(8);
        doc.setLineWidth(0.18);
        for (const tick of ticks) {
          doc.setDrawColor(...(tick === 0 ? [151, 165, 175] : [222, 229, 234]) as [number, number, number]);
          doc.line(left, axisY(tick), right, axisY(tick));
          doc.setTextColor(...muted);
          doc.text(tick.toLocaleString('id-ID'), left - 2, axisY(tick) + 0.8, { align: 'right' });
        }
        const barWidth = Math.min(10, gap * 0.68);
        const x = (index: number) => left + (index + 0.5) * gap;
        if (chart.kind === 'line') {
          chart.series.forEach((series, si) => {
            doc.setDrawColor(series.color);
            doc.setFillColor(series.color);
            doc.setLineWidth(0.62);
            doc.setLineDashPattern(si === 1 ? [1.5, 1.2] : [], 0);
            rows.forEach((row, index) => {
              if (index) doc.line(x(index - 1), axisY(rows[index - 1].values[si]), x(index), axisY(row.values[si]));
            });
            doc.setLineDashPattern([], 0);
            if (rows.length <= 10) rows.forEach((row,index) => {
              if (si === 1) doc.rect(x(index) - 0.75, axisY(row.values[si]) - 0.75, 1.5, 1.5, 'F');
              else doc.circle(x(index), axisY(row.values[si]), 0.9, 'F');
            });
          });
        }
        rows.forEach((row, index) => {
          const center = x(index);
          let accumulated = 0;
          if (chart.kind !== 'line') row.values.forEach((value, seriesIndex) => {
            if (value <= 0) return;
            doc.setFillColor(chart.series[seriesIndex].color);
            doc.rect(center - barWidth / 2, axisY(accumulated + value), barWidth, hPlot * value / top, 'F');
            accumulated += value;
          });
          if (rows.length <= 8 && accumulated > 0) {
            doc.setTextColor(...ink);
            doc.text(accumulated.toLocaleString('id-ID'), center, axisY(accumulated) - 1.1, {align:'center'});
          }
          const showLabel = rows.length <= 12 || index % 4 === 0 || index === rows.length - 1;
          if (showLabel) {
            doc.setTextColor(...muted);
            doc.text(pdfText(row.label), center, base + 4.5, {align:'center'});
          }
        });
        if (composition && compositionTotal) {
          const ratio = composition.primary.count / compositionTotal;
          const cx = right + 31, cy = y + 22, radius = 12.5;
          doc.setTextColor(...ink);
          doc.setFontSize(9);
          doc.text(pdfText(composition.title), cx, y + 0.5, {align:'center'});
          doc.setFontSize(7);
          doc.setTextColor(...muted);
          doc.text(pdfText(composition.basis), cx, y + 5, {align:'center', maxWidth:53});
          doc.setFillColor(ratio === 1 ? '#0d9488' : '#818cf8');
          doc.circle(cx, cy, radius, 'F');
          if (ratio > 0 && ratio < 1) {
            const points: [number,number][] = [[cx, cy]];
            const segments = Math.max(3, Math.ceil(90 * ratio));
            for (let i = 0; i <= segments; i++) {
              const a = 2 * Math.PI * ratio * i / segments;
              points.push([cx + radius * Math.sin(a), cy - radius * Math.cos(a)]);
            }
            doc.setFillColor('#0d9488');
            doc.lines(points.slice(1).map((p,i) => [p[0]-points[i][0],p[1]-points[i][1]]), cx, cy, [1,1], 'F', true);
          }
          doc.setFillColor(255,255,255);
          doc.circle(cx,cy,7.4,'F');
          doc.setTextColor(...ink);
          doc.text(compositionTotal.toLocaleString('id-ID'),cx,cy+1,{align:'center'});
          for (const [i, part] of [composition.primary, composition.remainder].entries()) {
            doc.setFillColor(i === 0 ? '#0d9488' : '#818cf8');
            doc.rect(right+8,y+37+i*4-2,2,2,'F');
            doc.text(pdfText(`${part.label}: ${part.count.toLocaleString('id-ID')} (${new Intl.NumberFormat('id-ID',{style:'percent',maximumFractionDigits:1}).format(part.count/compositionTotal)})`),right+11,y+37+i*4);
          }
        }
        y = base + 9;
      }
      y = paragraph(chart.note, y + 2, 8.5, false, muted) + 8;
    }
  }
  const total = doc.getNumberOfPages();
  for (let page = 1; page <= total; page++) {
    doc.setPage(page);
    doc.setDrawColor(210, 222, 216);
    doc.setLineWidth(0.2);
    doc.line(margin, h - 12, w - margin, h - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text('HRIS Baitul Qur’an Al-Ikhwan'.replace('’', "'"), margin, h - 7.5);
    doc.text(`Halaman ${page} dari ${total}`, w - margin, h - 7.5, { align: 'right' });
  }
  return doc;
}
