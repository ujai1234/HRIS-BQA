export type EffectiveSchedule = { activeFrom?: string | null; activeUntil?: string | null };

export function validScheduleDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function wibScheduleDate(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(now);
}

export function isScheduleEffective(row: EffectiveSchedule, date: string): boolean {
  return (!row.activeFrom || row.activeFrom <= date) && (!row.activeUntil || date < row.activeUntil);
}

export function scheduleIntersectsPeriod(row: EffectiveSchedule, from: string, until: string): boolean {
  return (!row.activeFrom || row.activeFrom < until) && (!row.activeUntil || from < row.activeUntil);
}

export function selectedMonthBounds(month: string): [string, string] | null {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const first = month + '-01';
  const next = new Date(first + 'T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth() + 1);
  return [first, next.toISOString().slice(0, 10)];
}
