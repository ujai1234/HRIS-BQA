export type StaffDivision = 'ALL' | 'SARPRAS' | 'DAPUR';
export type StaffReportFilter = { month: string; date: string; name: string; division: StaffDivision };
const normalizeName = (value: string) => value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('id').trim();
export const matchesStaffName = (search: string, ...names: (string | null | undefined)[]) => {
  const words = normalizeName(search).split(/\s+/).filter(Boolean);
  return !words.length || names.some(name => name != null && words.every(word => normalizeName(name).includes(word)));
};
export const isStaffMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export function isStaffDay(value: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(value)) return false;
  const date = new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10) === value;
}
export const matchesStaffDate = (filter: Pick<StaffReportFilter,'date'|'month'>, date: string) =>
  isStaffDay(date) && (filter.date ? date === filter.date : !filter.month || date.startsWith(filter.month + '-'));
export const matchesStaffReport = (filter: StaffReportFilter, date: string, division: string, ...names: (string|undefined)[]) =>
  (filter.division === 'ALL' || filter.division === division) && matchesStaffDate(filter, date) && matchesStaffName(filter.name, ...names);
export const staffDivision = (position?: string) => (position || '').toLocaleLowerCase('id').includes('dapur') ? 'DAPUR' : 'SARPRAS';

export function operationalDivision(position?: string) {
  const label = (position || '').toLocaleLowerCase('id');
  if (label.includes('dapur')) return 'DAPUR';
  return label.includes('sarpras') || label.includes('inventaris') ? 'SARPRAS' : 'LAINNYA';
}
