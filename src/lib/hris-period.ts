export const INDONESIAN_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
] as const;

export type HrisPeriod = { year: number; month: number };
export const MIN_HRIS_YEAR = 2000;
export const MAX_HRIS_YEAR = 2099;

export function currentWibPeriod(now = new Date()): HrisPeriod {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: 'numeric',
  }).formatToParts(now);
  return {
    year: Number(parts.find(part => part.type === 'year')?.value),
    month: Number(parts.find(part => part.type === 'month')?.value),
  };
}

export function periodLabel({ month, year }: HrisPeriod): string {
  return `${INDONESIAN_MONTHS[month - 1]} ${year}`;
}

export function parseHrisPeriod(label: unknown): HrisPeriod | null {
  if (typeof label !== 'string') return null;
  const match = /^([a-z]+) [0-9]{4}$/i.exec(label.trim());
  if (!match) return null;
  const month = INDONESIAN_MONTHS.findIndex(m => m.toLowerCase() === match[1].toLowerCase()) + 1;
  const year = Number(match[0].slice(-4));
  return month && year >= MIN_HRIS_YEAR && year <= MAX_HRIS_YEAR ? { month, year } : null;
}

export function monthPrefix({ month, year }: HrisPeriod) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function periodFromPrefix(prefix: string): HrisPeriod | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(prefix);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= MIN_HRIS_YEAR && year <= MAX_HRIS_YEAR ? { year, month: Number(match[2]) } : null;
}
