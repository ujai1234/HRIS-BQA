export type DashboardChartSeries = { key: string; label: string; color: string };
export type DashboardChartRow = { label: string } & Record<string, string | number>;
export type DashboardChartModel = { kind?: 'line'; title: string; takeaway: string; note: string; rows: DashboardChartRow[]; series: DashboardChartSeries[] };
export type DashboardChartSnapshot = {
  month: string; unit: string; scopeLabel: string; grouping: "day" | "week"; charts: DashboardChartModel[]; composition?: DashboardComposition;
};
export function canIncludeDashboardCharts(snapshot: DashboardChartSnapshot | undefined, month: string, unit: string, verifiedOnly: boolean) {
  return !!snapshot?.charts.length && snapshot.month === month && snapshot.unit === unit && !verifiedOnly;
}
export function dashboardChartPlot(chart: DashboardChartModel) {
  const rows = chart.rows.map(row => ({
    label: row.label,
    values: chart.series.map(s => { const value = Number(row[s.key]); return Number.isFinite(value) && value > 0 ? value : 0; }),
  }));
  const tallest = Math.max(0, ...rows.map(row => chart.kind === 'line' ? Math.max(0, ...row.values) : row.values.reduce((a,b)=>a+b,0)));
  const step = tallest <= 4 ? 1 : Math.ceil(tallest / 4);
  const top = Math.max(step, Math.ceil(tallest / step) * step);
  return { rows, tallest, top, ticks: Array.from({ length: top / step + 1 }, (_,i) => step*i) };
}

export type DashboardComposition = {
  title: string;
  basis: string;
  primary: { label: string; count: number };
  remainder: { label: string; count: number };
};

export function dashboardCompositionTotal(composition: DashboardComposition) {
  const {primary, remainder} = composition;
  return [primary.count, remainder.count].every(n => Number.isSafeInteger(n) && n >= 0) ? primary.count + remainder.count : 0;
}
