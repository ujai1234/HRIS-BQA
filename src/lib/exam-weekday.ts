const examWeekdays = ['AHAD', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'] as const;
export type ExamWeekday = (typeof examWeekdays)[number];

/** ISO date-only input has no local timezone. Preserve the API's uppercase weekday. */
export function examWeekday(value: string): ExamWeekday | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return;
  return examWeekdays[date.getUTCDay()];
}
