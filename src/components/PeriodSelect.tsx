import React from 'react';
import { currentWibPeriod, INDONESIAN_MONTHS, MAX_HRIS_YEAR, MIN_HRIS_YEAR, parseHrisPeriod, periodLabel } from '../lib/hris-period';

export function PeriodSelect({ value, onChange, context = 'Periode', compact = false }: {
  value: string;
  onChange: (period: string) => void;
  context?: string;
  compact?: boolean;
}) {
  const current = currentWibPeriod();
  const period = parseHrisPeriod(value) ?? current;
  const lastYear = Math.min(MAX_HRIS_YEAR, Math.max(current.year + 2, period.year));
  const years = Array.from({ length: lastYear - MIN_HRIS_YEAR + 1 }, (_, i) => lastYear - i);
  const field = 'hris-period-field min-w-0 rounded-lg border px-2 text-xs font-medium';
  return (
    <div role="group" aria-label={context} className="flex min-w-0 items-center gap-1 sm:gap-2">
      <select aria-label={`Bulan ${context}`} title={`Bulan ${context}`} value={period.month}
        onChange={event => onChange(periodLabel({ ...period, month: Number(event.target.value) }))}
        className={`${field} ${compact ? 'max-w-[76px] sm:max-w-none' : 'max-w-[116px]'}`}>
        {INDONESIAN_MONTHS.map((month, i) => <option key={month} value={i + 1}>{month}</option>)}
      </select>
      <select aria-label={`Tahun ${context}`} title={`Tahun ${context}`} value={period.year}
        onChange={event => onChange(periodLabel({ ...period, year: Number(event.target.value) }))}
        className={field}>
        {years.map(year => <option key={year} value={year}>{year}</option>)}
      </select>
    </div>
  );
}
