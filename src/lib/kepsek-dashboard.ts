import { isScheduleEffective } from './schedule-effective';
import { isAcademicSchedule } from '../utils/teachingActivity';
import type { AcademicSettings, AttendanceRecord, BadalAssignment, ClassSchedule, ExamEvent, ExamSession, UnitType } from '../types';

export type KepsekUnit = UnitType | 'ALL';
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const weekdays = ['ahad', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;

export const wibClock = (now = new Date()) => ({ date: dateFormat.format(now), time: timeFormat.format(now) });
export const describeWibDate = (date: string, options?: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', ...options, timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'));

export const offsetDay = (date: string, days: number) => {
  const shifted = new Date(date + 'T00:00:00Z');
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
};

export const academicMode = (unit: KepsekUnit, settings: AcademicSettings) =>
  unit === 'SMP' ? settings.smpMode :
  unit === 'MA' ? settings.maMode :
  unit === 'PESANTREN' ? settings.pesantrenMode :
  unit === 'ALL' ? 'CAMPURAN' : 'REGULER';

export const regularSchedules = (schedules: ClassSchedule[], unit: KepsekUnit) =>
  schedules.filter(s => isAcademicSchedule(s) && (unit === 'ALL' || s.unit === unit) && (s.scheduleType || 'REGULER') === 'REGULER');

const key = (id: string, date: string) => `${id}|${date}`;
const teacherIdFor = (record: AttendanceRecord) => record.actualTeacherId || record.teacherId;
const notPresent = new Set(['IZIN', 'SAKIT', 'ALPA', 'BELUM_HADIR']);
const isPresent = (r: AttendanceRecord) => Boolean(r.clockInTime) && !notPresent.has(r.status);
const isLate = (r: AttendanceRecord) => r.lateCategory ? r.lateCategory !== 'TEPAT_WAKTU' : r.lateMinutes > 5;
const isKbm = (r: AttendanceRecord) => r.attendanceType !== 'PENGAWAS_UJIAN' && !r.examSessionId && !r.examProctorId;

export interface KepsekSession {
  schedule: ClassSchedule;
  date: string;
  originalTeacherId: string;
  teacherId: string;
  journal: AttendanceRecord['journal'];
  presence: AttendanceRecord | undefined;
  exception: 'IZIN' | 'SAKIT' | 'ALPA' | undefined;
  late: boolean;
  finished: boolean;
  started: boolean;
  isBadal: boolean;
  assignment: BadalAssignment | undefined;
}

export interface KepsekSnapshot {
  schedules: ClassSchedule[];
  attendances: AttendanceRecord[];
  badalAssignments: BadalAssignment[];
}

/** Use schedules to determine the unit, never the teacher's home unit. */
export function buildKepsekSessions({
  schedules, attendances, badalAssignments, unit, clock, settings,
}: KepsekSnapshot & { unit: KepsekUnit; clock: ReturnType<typeof wibClock>; settings: AcademicSettings }) {
  const scheduleById = new Map(regularSchedules(schedules, unit).map(s => [s.id, s]));
  const groups = new Map<string, AttendanceRecord[]>();
  for (const r of attendances) {
    if (!scheduleById.has(r.scheduleId) || !isKbm(r) || !isoDate.test(r.date) || r.date > clock.date) continue;
    const id = key(r.scheduleId, r.date);
    const entries = groups.get(id);
    if (entries) entries.push(r);
    else groups.set(id, [r]);
  }

  const badalByKey = new Map<string, BadalAssignment>();
  const statusPriority = { PENDING: 0, APPROVED: 1, COMPLETED: 2 };
  for (const b of badalAssignments) {
    if (!scheduleById.has(b.scheduleId) || !isoDate.test(b.date) || b.date > clock.date) continue;
    const id = key(b.scheduleId, b.date);
    const prev = badalByKey.get(id);
    if (!prev || statusPriority[b.status] > statusPriority[prev.status] ||
        (b.status === prev.status && (b.createdAt || '').localeCompare(prev.createdAt || '') > 0)) badalByKey.set(id, b);
  }

  function makeSession(schedule: ClassSchedule, date: string, records: AttendanceRecord[]): KepsekSession {
    const assignment = badalByKey.get(key(schedule.id, date));
    const assignedBadalId = assignment?.status === 'APPROVED' || assignment?.status === 'COMPLETED' ? assignment.badalTeacherId : null;
    const anyPresence = [...records].sort((a, b) => String(a.clockInTime ?? '').localeCompare(String(b.clockInTime ?? '')))
      .filter(isPresent);
    const bestPresence = anyPresence.find(r => (assignedBadalId && teacherIdFor(r) === assignedBadalId) || (!assignedBadalId && r.isBadal))
      ?? anyPresence[0];
    // Journals may exist without check-in, but should never establish presence by themselves.
    const journals = records.flatMap(r => r.journal?.topic?.trim() && r.journal.scheduleId === schedule.id && r.journal.date === date ? [r.journal] : []);
    const journal = journals.find(j => j.teacherId === (bestPresence ? teacherIdFor(bestPresence) : assignedBadalId)) ?? journals[0];
    const teacherId = (bestPresence ? teacherIdFor(bestPresence) : null) || journal?.teacherId || assignedBadalId || records[0]?.teacherId || schedule.teacherId;
    const exception = records.find(r => (r.teacherId === teacherId || teacherIdFor(r) === teacherId) &&
      (r.status === 'IZIN' || r.status === 'SAKIT' || r.status === 'ALPA'))?.status as KepsekSession['exception'];
    return {
      schedule, date, teacherId, originalTeacherId: bestPresence?.teacherId || records[0]?.teacherId || schedule.teacherId,
      journal, presence: bestPresence, exception, late: bestPresence ? isLate(bestPresence) : false,
      finished: date < clock.date || validTime.test(schedule.endTime) && schedule.endTime <= clock.time,
      started: date < clock.date || validTime.test(schedule.startTime) && schedule.startTime <= clock.time,
      isBadal: Boolean(bestPresence?.isBadal || assignedBadalId || (bestPresence && teacherIdFor(bestPresence) !== bestPresence.teacherId)),
      assignment,
    };
  }

  const history = [...groups.values()].map(records => makeSession(scheduleById.get(records[0].scheduleId)!, records[0].date, records));
  const today = [...scheduleById.values()].flatMap(schedule => {
    const id = key(schedule.id, clock.date);
    const records = groups.get(id) ?? [];
    const didRun = records.some(r => isPresent(r) || Boolean(r.journal));
    if (!didRun && !isScheduleEffective(schedule, clock.date)) return [];
    const weekday = weekdays[new Date(clock.date + 'T00:00:00Z').getUTCDay()];
    const isScheduled = (schedule.dayOfWeek || '').trim().toLowerCase().replace(/[’']/g, '') === weekday || badalByKey.has(id);
    if (!didRun && (!isScheduled || academicMode(schedule.unit, settings) !== 'REGULER')) return [];
    return [makeSession(schedule, clock.date, records)];
  }).sort((a, b) => a.schedule.startTime.localeCompare(b.schedule.startTime) || a.schedule.className.localeCompare(b.schedule.className));
  return { history, today };
}

export function summarizeKepsek(sessions: KepsekSession[]) {
  const totals = { present: 0, onTime: 0, late: 0, journal: 0, presentWithJournal: 0, pending: 0, ongoingJournal: 0, badal: 0, noCheckIn: 0, excused: 0, hours: 0 };
  for (const s of sessions) {
    if (s.presence) {
      totals.present++;
      if (s.late) totals.late++;
      else totals.onTime++;
      if (s.journal) totals.presentWithJournal++;
      else if (s.finished) totals.pending++;
      else totals.ongoingJournal++;
      totals.hours += Math.max(0, Number(s.schedule.hours) || 0);
    } else if (s.exception === 'IZIN' || s.exception === 'SAKIT') {
      totals.excused++;
    } else if (s.finished) {
      totals.noCheckIn++;
    }
    if (s.journal) totals.journal++;
    if (s.isBadal) totals.badal++;
  }
  return totals;
}

export const pctKepsek = (numerator: number, denominator: number) =>
  denominator ? `${Math.round(100 * numerator / denominator)}%` : '—';

export function kepsekDailySeries(sessions: KepsekSession[], date: string, dayCount = 7) {
  return Array.from({ length: dayCount }, (_, index) => {
    const day = offsetDay(date, index + 1 - dayCount);
    const stats = summarizeKepsek(sessions.filter(s => s.date === day));
    return { date: day, label: describeWibDate(day, { year: undefined }), ...stats };
  });
}

export function todayUnitExams(sessions: ExamSession[], events: ExamEvent[], unit: KepsekUnit, date: string) {
  const byId = new Map(events.map(event => [event.id, event]));
  return sessions.filter(session => {
    const event = byId.get(session.eventId);
    return session.date === date && event && event.status !== 'DRAFT' && (unit === 'ALL' || unit === event.unit);
  }).sort((a, b) => a.startTime.localeCompare(b.startTime) || a.roomName.localeCompare(b.roomName));
}
