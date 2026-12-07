import type { AttendanceRecord, ClassSchedule, UnitType } from '../types';
import { HRIS_FIRST_MONTH, isOperationalTeachingRecord } from '../utils/teachingActivity';

export type DashboardUnit = UnitType | 'ALL';
export type DashboardGrouping = 'day' | 'week';
export const dashboardUnits: UnitType[] = ['SMP', 'MA', 'PESANTREN', 'UMUM'];

const wibDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' });
export const todayDashboardWib = (now = new Date()) => wibDate.format(now);
export const percent = (n: number, d: number) => d ? Math.round(n * 100 / d) : null;
const nonPresent = new Set(['IZIN', 'SAKIT', 'ALPA', 'BELUM_HADIR']);
export const hasDashboardPresence = (row: AttendanceRecord) => Boolean(row.clockInTime) && !nonPresent.has(row.status);
const emptyCounts = () => ({ onTime: 0, late: 0, substitute: 0, excused: 0, absent: 0, journals: 0, journalPending: 0 });
type Counts = ReturnType<typeof emptyCounts>;
const daysInMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
export const unitLabel = (unit: DashboardUnit) => unit === 'ALL' ? 'Semua unit' : unit === 'PESANTREN' ? 'Pesantren' : unit === 'UMUM' ? 'Umum' : unit;

export function buildAdminDashboard(records: AttendanceRecord[], schedules: ClassSchedule[], period: string, unit: DashboardUnit, grouping: DashboardGrouping, today = todayDashboardWib()) {
  const scheduleById = new Map(schedules.map(s => [s.id, s]));
  const validPeriod = /^\d{4}-(0[1-9]|1[0-2])$/.test(period) && period >= HRIS_FIRST_MONTH && period <= today.slice(0, 7);
  const days = validPeriod ? Math.min(daysInMonth(period), period === today.slice(0, 7) ? Number(today.slice(8)) : 31) : 0;
  const step = grouping === 'day' ? 1 : 7;
  const buckets = Array.from({ length: Math.ceil(days / step) }, (_, index) => {
    const from = index * step + 1;
    const to = Math.min(from + step - 1, days);
    return { label: from === to ? String(from) : from + '–' + to, ...emptyCounts() };
  });
  const monthRecords = records.filter(row => {
    if (!validPeriod || !isOperationalTeachingRecord(row) || !row.date.startsWith(period + '-') || row.date > today) return false;
    const day = Number(row.date.slice(8));
    const schedule = scheduleById.get(row.scheduleId);
    return day >= 1 && day <= days && (!schedule?.scheduleType || schedule.scheduleType === 'REGULER') &&
      (unit === 'ALL' || schedule?.unit === unit);
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.clockInTime ?? '').localeCompare(a.clockInTime ?? '') || a.id.localeCompare(b.id));
  const seenJournals = new Set<string>();
  const actions: AttendanceRecord[] = [];
  const journalRows: AttendanceRecord[] = [];
  const classes = new Map<string, { key: string; name: string; unit: string; journals: number; journalPending: number }>();
  for (const row of monthRecords) {
    const bucket = buckets[Math.floor((Number(row.date.slice(8)) - 1) / step)];
    const present = hasDashboardPresence(row);
    if (present) {
      if (row.isBadal) bucket.substitute++;
      else if (row.lateCategory ? row.lateCategory !== 'TEPAT_WAKTU' : row.lateMinutes > 5) bucket.late++;
      else bucket.onTime++;
    } else if (row.status === 'IZIN' || row.status === 'SAKIT') bucket.excused++;
    else if (row.status === 'ALPA') bucket.absent++;

    if (present || ['IZIN', 'SAKIT', 'ALPA'].includes(row.status)) actions.push(row);
    const journal = row.journal?.scheduleId === row.scheduleId && row.journal.date === row.date && row.journal.topic?.trim() ? row.journal : undefined;
    if (journal && seenJournals.has(journal.id)) continue;
    if (!journal && !present) continue;
    const schedule = scheduleById.get(row.scheduleId);
    const name = schedule?.className || 'Kelas tidak diketahui';
    const classUnit = schedule ? unitLabel(schedule.unit) : 'Unit tidak diketahui';
    const key = JSON.stringify([classUnit, name]);
    const group = classes.get(key) ?? { key, name, unit: classUnit, journals: 0, journalPending: 0 };
    if (journal) {
      seenJournals.add(journal.id);
      journalRows.push(row);
      group.journals++;
      bucket.journals++;
    } else {
      group.journalPending++;
      bucket.journalPending++;
    }
    classes.set(key, group);
  }
  const totals = buckets.reduce((totals, b) => {
    for (const key of Object.keys(totals) as Array<keyof Counts>) totals[key] += b[key];
    return totals;
  }, emptyCounts());
  return { buckets, totals, actions, journalRows, classes: [...classes.values()].sort((a, b) =>
    b.journalPending - a.journalPending || b.journals - a.journals || a.name.localeCompare(b.name, 'id')) };
}
