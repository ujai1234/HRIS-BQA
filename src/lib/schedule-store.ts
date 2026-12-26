import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import * as schema from '../db/schema';
import { lessonIndex, lessonKey, validateSchedule, type ScheduleInput } from './schedule-input';
import { isAcademicSchedule } from '../utils/teachingActivity';
import type { ClassSchedule } from '../types';

export function saveScheduleBatch(list: unknown[], editingId?: string) {
  return db.transaction(tx => {
    const existing = tx.select().from(schema.schedules).all();
    const previous = editingId ? existing.find(row => row.id === editingId) : undefined;
    if (editingId && (!previous || !isAcademicSchedule(previous))) return { status: 404, error: 'Jadwal tidak ditemukan' } as const;
    const teacherRoles = new Map(tx.select({ id: schema.teachers.id, role: schema.teachers.role, active: schema.teachers.isActive }).from(schema.teachers).all().map(x => [x.id, x.active ? x.role : null]));
    const register = lessonIndex(existing.filter(row => row.id !== editingId && isAcademicSchedule(row)) as ClassSchedule[]);
    const data: ScheduleInput[] = [];
    for (const [index, entry] of list.entries()) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { status: 400, error: 'Format jadwal tidak valid' } as const;
      const { data: schedule, errors } = validateSchedule({ ...previous, ...entry });
      if (schedule.teacherId && !teacherRoles.get(schedule.teacherId)) errors.push('Guru tidak ditemukan');
      if (teacherRoles.get(schedule.teacherId)?.startsWith('STAFF')) errors.push('Staf operasional hanya terdaftar pada presensi staf');
      if (errors.length) return { status: 400, error: `Jadwal ke-${index + 1}: ${errors.join('; ')}` } as const;
      if (register(schedule) && (!previous || lessonKey(schedule) !== lessonKey(previous as ClassSchedule))) {
        return { status: 409, error: `Jadwal ke-${index + 1}: mapel dan jam bentrok untuk guru atau kelas ini.` } as const;
      }
      data.push(schedule);
    }
    if (editingId) {
      const updated = tx.update(schema.schedules).set(data[0]).where(eq(schema.schedules.id, editingId)).returning().get();
      return { status: 200, rows: [updated] } as const;
    }
    // Chunk to stay under SQLite bind limits; one transaction for the whole file.
    const rows: (typeof schema.schedules.$inferSelect)[] = [];
    for (let i = 0; i < data.length; i += 60) {
      rows.push(...tx.insert(schema.schedules).values(data.slice(i, i+60).map(row => ({ ...row, id: `SCH-${randomUUID()}` }))).returning().all());
    }
    return { status: 200, rows } as const;
  }, { behavior: 'immediate' });
}
