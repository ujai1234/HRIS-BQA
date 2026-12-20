import { periodFromPrefix } from './hris-period';

type PayrollSchedule = {
  dayOfWeek?: string;
  activeFrom?: string | null;
  activeUntil?: string | null;
  scheduleType?: string | null;
  customRate?: number | null;
  hours?: number | null;
};

const weekdays = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

// New dated schedules count actual weekdays. Preserve the existing four-week
// convention for fully covered legacy months so a cutover cannot reprice them.
export function scheduledPayrollPlan(rows: ReadonlyArray<PayrollSchedule>, month: string) {
  let baseMonthlyScheduledHours = 0;
  let baseMonthlyCustomHonorarium = 0;
  const period = periodFromPrefix(month);
  if (!period) return { baseMonthlyScheduledHours, baseMonthlyCustomHonorarium };
  const start = new Date(Date.UTC(period.year, period.month - 1, 1));
  const end = new Date(Date.UTC(period.year, period.month, 1));
  const firstDate = start.toISOString().slice(0, 10);
  const nextMonth = end.toISOString().slice(0, 10);
  for (const row of rows) {
    if (row.scheduleType && row.scheduleType !== 'REGULER') continue;
    if ((row.activeFrom && row.activeFrom >= nextMonth) ||
        (row.activeUntil && row.activeUntil <= firstDate)) continue;
    let occurrences = 4;
    if (row.activeFrom || (row.activeUntil && row.activeUntil < nextMonth)) {
      occurrences = 0;
      for (const day = new Date(start); day < end; day.setUTCDate(day.getUTCDate() + 1)) {
        const date = day.toISOString().slice(0, 10);
        if (weekdays[day.getUTCDay()] === row.dayOfWeek &&
          (!row.activeFrom || row.activeFrom <= date) && (!row.activeUntil || date < row.activeUntil)) occurrences++;
      }
    }
    if (Number(row.customRate) > 0) baseMonthlyCustomHonorarium += Number(row.customRate) * occurrences;
    else baseMonthlyScheduledHours += Number(row.hours || 0) * occurrences;
  }
  return { baseMonthlyScheduledHours, baseMonthlyCustomHonorarium };
}
