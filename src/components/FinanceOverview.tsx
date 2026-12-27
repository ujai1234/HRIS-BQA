import { TableRegion } from './TableRegion';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { useHRIS } from '../context/HRISContext';
import { formatRupiah } from '../utils/formatters';
import { DashboardBanner } from './DashboardBanner';
import { DashboardMetricTile } from './DashboardVisuals';

export function FinanceOverview() {
  const { selectedPeriod, payrollSummary } = useHRIS();
  const [search, setSearch] = useState('');
  const report = payrollSummary?.period === selectedPeriod ? payrollSummary : null;
  const rows = report?.items.filter(({ teacher }) =>
    [teacher.name, teacher.unit].some(value => value.toLowerCase().includes(search.trim().toLowerCase()))) ?? [];
  return <div className="space-y-5">
    <DashboardBanner role="Bendahara" title="Rekap Kafa’ah">{selectedPeriod} · Seluruh unit</DashboardBanner>
    {!report ? <p role="status" className="bqa-card p-5">Rekap periode ini belum tersedia. Coba segarkan data.</p> : <>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardMetricTile label="Pegawai" value={report.totalTeachers} />
        <DashboardMetricTile label="Bruto" value={formatRupiah(report.totalGross)} tone="violet" />
        <DashboardMetricTile label="Potongan" value={formatRupiah(report.totalDeductions)} tone="amber" />
        <DashboardMetricTile label="Kafa’ah bersih" value={formatRupiah(report.totalNet)} tone="teal" />
      </dl>
      <section className="bqa-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <h2 className="font-bold">Rincian pegawai</h2>
          <label className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 dark:border-emerald-800">
            <Search size={16} /><input type="search" aria-label="Cari nama atau unit" placeholder="Cari nama atau unit" className="min-w-0 bg-transparent py-2 text-sm" value={search} onChange={e => setSearch(e.target.value)} />
          </label>
        </div>
        <TableRegion label="Rekap per pegawai">
          <table className="w-full whitespace-nowrap text-right text-sm">
            <thead><tr>{['Nama', 'Unit', 'Bruto', 'Potongan', 'Bersih'].map((label,i) =>
              <th key={label} scope="col" className={i < 2 ? 'p-4 text-left' : 'p-4'}>{label}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.teacher.id}>
              <th scope="row" className="p-4 text-left">{row.teacher.name}</th>
              <td className="p-4 text-left">{row.teacher.unit}</td>
              <td className="p-4">{formatRupiah(row.grossSalary)}</td>
              <td className="p-4">{formatRupiah(row.totalDeductions)}</td>
              <td className="p-4 font-bold">{formatRupiah(row.netSalary)}</td>
            </tr>)}</tbody>
          </table>
        </TableRegion>
        {!rows.length && <p role="status" className="p-5 text-sm">Tidak ada pegawai yang sesuai.</p>}
      </section>
    </>}
  </div>;
}
