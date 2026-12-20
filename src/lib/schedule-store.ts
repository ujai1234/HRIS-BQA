import { createHash, randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { db, sqliteDb } from '../db';
import * as schema from '../db/schema';
import { lessonKey, validateSchedule, type ScheduleInput } from './schedule-input';
import { isScheduleEffective, validScheduleDate, wibScheduleDate } from './schedule-effective';
import { scheduleConstraintError } from './schedule-db';
import { isAcademicSchedule, isAcademicUnit } from '../utils/teachingActivity';
import type { ClassSchedule } from '../types';

type Row = typeof schema.schedules.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Failure = { status: number; error: string };
class ScheduleFailure extends Error {
  constructor(readonly status: number, reason: string) { super(reason); }
}
const fail = (status: number, reason: string): never => { throw new ScheduleFailure(status, reason); };
const refsOnOrAfter = (id: string, date: string) => !!sqliteDb.prepare(`
  SELECT 1 FROM attendances WHERE schedule_id=? AND date>=?
  UNION ALL SELECT 1 FROM journals WHERE schedule_id=? AND date>=?
  UNION ALL SELECT 1 FROM badal_assignments WHERE schedule_id=? AND date>=?
  LIMIT 1`).get(id, date, id, date, id, date);
const errorToResponse = (error: unknown): Failure => {
  if (error instanceof ScheduleFailure) return { status: error.status, error: error.message };
  const violation = scheduleConstraintError(error);
  if (violation) return { status: violation[0], error: violation[1] };
  throw error;
};

function inputs(tx: Tx, list: unknown[], previous?: Row) {
  if (!list.length || list.length > 1000) fail(400, 'Impor memerlukan 1–1.000 baris jadwal.');
  const teachers = new Map(tx.select({ id: schema.teachers.id, role: schema.teachers.role, active: schema.teachers.isActive })
    .from(schema.teachers).all().map(x => [x.id, x]));
  return list.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail(400, 'Format jadwal tidak valid.');
    const { data, errors } = validateSchedule({ ...previous, ...(entry as Record<string, unknown>) });
    const teacher = teachers.get(data.teacherId);
    if (data.teacherId && (!teacher || !teacher.active)) errors.push('Guru tidak ditemukan atau tidak aktif');
    if (teacher?.role === 'STAFF') errors.push('Staf operasional hanya terdaftar pada presensi staf');
    if (errors.length) fail(400, `Jadwal ke-${index + 1}: ${errors.join('; ')}`);
    return data;
  });
}
const create = (tx: Tx, row: ScheduleInput, date: string, until: string | null = null) =>
  tx.insert(schema.schedules).values({ ...row, id: `SCH-${randomUUID()}`, activeFrom: date, activeUntil: until }).returning().get();

function endSchedule(tx: Tx, previous: Row, date: string) {
  if (!isScheduleEffective(previous, date) || (previous.activeFrom && previous.activeFrom >= date)) {
    fail(409, 'Tanggal pengakhiran harus sesudah awal jadwal dan saat jadwal masih aktif.');
  }
  if (refsOnOrAfter(previous.id, date)) fail(409, 'Masih ada presensi, jurnal, atau Badal sejak tanggal ini. Periksa catatan tersebut terlebih dahulu.');
  tx.update(schema.schedules).set({ activeUntil: date }).where(eq(schema.schedules.id, previous.id)).run();
}

export function saveScheduleBatch(list: unknown[], editingId?: string) {
  try {
    return db.transaction(tx => {
      const previous = editingId ? tx.select().from(schema.schedules).where(eq(schema.schedules.id, editingId)).get() : undefined;
      if (editingId && (!previous || !isAcademicSchedule(previous))) fail(404, 'Jadwal tidak ditemukan.');
      const parsed = inputs(tx, list, previous);
      const today = wibScheduleDate();
      const requestedDate = (list[0] as { effectiveDate?: string }).effectiveDate;
      const date = requestedDate ?? today;
      if (!validScheduleDate(date) || date < today || (previous && date === today)) {
        fail(400, previous ? 'Pilih tanggal perubahan setelah hari ini. Riwayat jadwal lama akan tetap disimpan.' : 'Tanggal mulai tidak boleh sebelum hari ini.');
      }
      if (previous) {
        endSchedule(tx, previous, date);
        return { status: 200, rows: [create(tx, parsed[0], date, previous.activeUntil)] };
      }
      const rows = parsed.map((row, index) => {
        try { return create(tx, row, date); }
        catch (error) {
          const violation = scheduleConstraintError(error);
          if (violation) fail(violation[0], `Jadwal ke-${index + 1}: ${violation[1]}`);
          throw error;
        }
      });
      return { status: 200, rows };
    }, { behavior: 'immediate' });
  } catch (error) {
    return errorToResponse(error);
  }
}

export function retireSchedule(id: string, until: unknown) {
  try {
    return db.transaction(tx => {
      if (!validScheduleDate(until) || until <= wibScheduleDate()) fail(400, 'Tanggal berakhir harus setelah hari ini (WIB).');
      const previous = tx.select().from(schema.schedules).where(eq(schema.schedules.id, id)).get();
      if (!previous || !isAcademicSchedule(previous)) fail(404, 'Jadwal tidak ditemukan.');
      endSchedule(tx, previous!, until as string);
      return { status: 200, rows: tx.select().from(schema.schedules).where(eq(schema.schedules.id, id)).all() };
    }, { behavior: 'immediate' });
  } catch (error) {
    return errorToResponse(error);
  }
}

const exactRow = (r: ScheduleInput | Row) =>
  JSON.stringify([lessonKey(r as ClassSchedule), r.room.trim().toUpperCase(), r.hours, r.customRate || 0]);
const displayRow = (r: ScheduleInput | Row) => ({
  teacherId: r.teacherId, subject: r.subject, className: r.className, dayOfWeek: r.dayOfWeek,
  startTime: r.startTime, endTime: r.endTime, room: r.room,
});

export function planSemesterImport(request: unknown, previewOnly: boolean) {
  const payload = request as { unit?: unknown; effectiveDate?: unknown; rows?: unknown; confirmation?: unknown; token?: unknown };
  try {
    const { unit, effectiveDate: date, rows: raw, confirmation, token } = payload ?? {};
    if (!isAcademicUnit(unit) || !validScheduleDate(date) || date <= wibScheduleDate()) {
      fail(400, 'Pilih unit dan tanggal mulai setelah hari ini (WIB).');
    }
    if (confirmation !== 'JADWAL_LENGKAP' || !Array.isArray(raw)) {
      fail(400, 'Pastikan ini daftar lengkap untuk satu unit, bukan daftar perubahan sebagian.');
    }
    return db.transaction(tx => {
      const parsed = inputs(tx, raw as unknown[]);
      if (parsed.some(row => row.unit !== unit || row.scheduleType !== 'REGULER')) fail(400, 'Semua baris harus jadwal reguler dari unit yang dipilih.');
      const data = new Map(parsed.map(row => [exactRow(row), row]));
      if (data.size !== parsed.length) fail(409, 'Ada baris yang sama dalam file. Koreksi sebelum melanjutkan.');
      const current = tx.select().from(schema.schedules).where(eq(schema.schedules.unit, unit as string)).all()
        .filter(s => s.scheduleType === 'REGULER');
      if (current.some(s => s.activeFrom && s.activeFrom >= (date as string))) {
        fail(409, 'Sudah ada jadwal bertanggal sejak tanggal ini. Periksa versi yang sudah disiapkan terlebih dahulu.');
      }
      const applicable = current.filter(s => isScheduleEffective(s, date as string));
      const keep = new Map<string, Row>();
      const ending: Row[] = [];
      for (const row of applicable) {
        const key = exactRow(row);
        if (data.has(key) && !keep.has(key)) keep.set(key, row);
        else ending.push(row);
      }
      const add = [...data].filter(([key]) => !keep.has(key)).map(([, row]) => row);
      // Keep validation in the same transaction and bind confirmation to the exact preview, current row versions and cutoff.
      const check = createHash('sha256').update(JSON.stringify([
        unit, date, [...data.keys()].sort(), applicable.map(row => [row.id, exactRow(row), row.activeFrom, row.activeUntil]).sort()
      ])).digest('hex');
      if (!previewOnly && token !== check) fail(409, 'Pratinjau tidak berlaku lagi. Periksa perubahan lalu buat pratinjau baru.');
      const requiredPlan = { token: check, retained: [...keep.values()].map(displayRow), newRows: add.map(displayRow), ending: ending.map(displayRow) };
      const apply = () => {
        // Give every row in a confirmed semester the same effective start so reporting
        // never mixes dated and undated rows. "Tetap" means the lesson details match,
        // not that the historic ID is reused.
        for (const row of applicable) endSchedule(tx, row, date as string);
        return parsed.map((row, index) => {
          try { return create(tx, row, date as string); }
          catch (error) {
            const violation = scheduleConstraintError(error);
            if (violation) fail(violation[0], `Jadwal ke-${index + 1}: ${violation[1]}`);
            throw error;
          }
        });
      };
      if (previewOnly) {
        sqliteDb.exec('SAVEPOINT hris_schedule_preview');
        try { apply(); }
        finally {
          sqliteDb.exec('ROLLBACK TO hris_schedule_preview');
          sqliteDb.exec('RELEASE hris_schedule_preview');
        }
        return { status: 200, plan: requiredPlan };
      }
      const inserted = apply();
      const ended = applicable.length ? tx.select().from(schema.schedules)
        .where(inArray(schema.schedules.id, applicable.map(row => row.id))).all() : [];
      return { status: 200, plan: requiredPlan, rows: [...inserted, ...ended] };
    }, { behavior: 'immediate' });
  } catch (error) {
    return errorToResponse(error);
  }
}
