import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, sqliteDb } from '../db';
import * as schema from '../db/schema';
import { lessonIndex, lessonKey, validateSchedule, type ScheduleInput } from './schedule-input';
import { isAcademicSchedule } from '../utils/teachingActivity';
import type { ClassSchedule } from '../types';

export function scheduleHasHistory(id: string) {
  return !!sqliteDb.prepare(`SELECT 1 WHERE EXISTS (SELECT 1 FROM attendances WHERE schedule_id=@id)
    OR EXISTS (SELECT 1 FROM journals WHERE schedule_id=@id)
    OR EXISTS (SELECT 1 FROM badal_assignments WHERE schedule_id=@id)
    OR EXISTS (SELECT 1 FROM curriculums WHERE schedule_id=@id)
    OR EXISTS (SELECT 1 FROM assignments WHERE schedule_id=@id)`).get({id});
}

export function saveScheduleBatch(list: unknown[], editingId?: string) {
  return db.transaction(tx => {
    const existing = tx.select().from(schema.schedules).all();
    const previous = editingId ? existing.find(row => row.id === editingId) : undefined;
    if (editingId && (!previous || !isAcademicSchedule(previous))) return { status: 404, error: 'Jadwal tidak ditemukan' } as const;
    const teacherRoles = new Map(tx.select({ id: schema.teachers.id, role: schema.teachers.role, active: schema.teachers.isActive }).from(schema.teachers).all().map(x => [x.id, x.active ? x.role : null]));
    const register = lessonIndex(existing.filter(row => row.id !== editingId && isAcademicSchedule(row)) as ClassSchedule[]);
    const data: ScheduleInput[] = [];
    const replacements = new Map<string, ScheduleInput>();
    const byId = new Map(existing.map(row => [row.id,row]));
    for (const [index, entry] of list.entries()) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { status: 400, error: 'Format jadwal tidak valid' } as const;
      const { data: schedule, errors } = validateSchedule({ ...previous, ...entry });
      if (schedule.teacherId && !teacherRoles.get(schedule.teacherId)) errors.push('Guru tidak ditemukan');
      if (teacherRoles.get(schedule.teacherId)?.startsWith('STAFF')) errors.push('Staf operasional hanya terdaftar pada presensi staf');
      if (errors.length) return { status: 400, error: `Jadwal ke-${index + 1}: ${errors.join('; ')}` } as const;
      const replaceId = !editingId && 'replaceId' in entry ? entry.replaceId : undefined;
      const target = replaceId === undefined ? previous : typeof replaceId === 'string' ? byId.get(replaceId) : undefined;
      const same = target && target.teacherId === schedule.teacherId && lessonKey(schedule) === lessonKey(target as ClassSchedule);
      if (replaceId !== undefined && (!target || !same || !isAcademicSchedule(target) || replacements.has(target.id))) {
        return {status:409, error:'Jadwal berubah atau ganda. Muat ulang pratinjau.'} as const;
      }
      if (target && (!same || target.hours !== schedule.hours || (target.customRate ?? null) !== (schedule.customRate ?? null)) && scheduleHasHistory(target.id)) {
        return {status:409,error:'Jadwal '+target.subject+' memiliki riwayat. Hanya ruangan yang dapat diubah. Pilih Tetap untuk melewati.'} as const;
      }
      if (target && replaceId !== undefined) {
        replacements.set(target.id,schedule);
        continue;
      }
      if (register(schedule) && (!previous || lessonKey(schedule) !== lessonKey(previous as ClassSchedule))) {
        return { status: 409, error: `Jadwal ke-${index + 1}: mapel dan jam bentrok untuk guru atau kelas ini.` } as const;
      }
      data.push(schedule);
    }
    if (editingId) {
      const updated = tx.update(schema.schedules).set(data[0]).where(eq(schema.schedules.id, editingId)).returning().get();
      return { status: 200, rows: [updated] } as const;
    }
    const effectiveFrom = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
    // Chunk to stay under SQLite bind limits; one transaction for the whole file.
    const rows: (typeof schema.schedules.$inferSelect)[] = [];
    for (const [id, row] of replacements) {
      rows.push(tx.update(schema.schedules).set({room:row.room,hours:row.hours,customRate:row.customRate})
        .where(eq(schema.schedules.id,id)).returning().get());
    }
    for (let i = 0; i < data.length; i += 60) {
      rows.push(...tx.insert(schema.schedules).values(data.slice(i, i+60).map(row => ({ ...row, effectiveFrom, id: `SCH-${randomUUID()}` }))).returning().all());
    }
    return { status: 200, rows } as const;
  }, { behavior: 'immediate' });
}
