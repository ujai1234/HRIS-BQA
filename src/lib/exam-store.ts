import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, sqliteDb } from '../db';
import * as schema from '../db/schema';
import { clockMinutes, cleanScheduleText } from './schedule-input';
import { validScheduleDate } from './schedule-effective';
import { scheduleConstraintError } from './schedule-db';
import { isAcademicUnit } from '../utils/teachingActivity';

class ExamError extends Error {
  constructor(readonly status: number, reason: string) { super(reason); }
}
const reject = (status: number, reason: string): never => { throw new ExamError(status, reason); };
const text = (value: unknown) => cleanScheduleText(value);
const time = (value: unknown) => {
  const m = clockMinutes(text(value));
  return m === null ? null : `${String(Math.floor(m / 60)).padStart(2,'0')}:${String(m % 60).padStart(2,'0')}`;
};

export function examStoreError(error: unknown) {
  if (error instanceof ExamError) return [error.status, error.message] as const;
  return scheduleConstraintError(error);
}

export function saveExamSessions(eventId: unknown, raw: unknown[], newEvent?: unknown) {
  if ((!eventId && !newEvent) || !raw.length || raw.length > 1000) reject(400, 'Pilih kegiatan dan isi 1–1.000 baris sesi.');
  return db.transaction(tx => {
    let id = typeof eventId === 'string' ? eventId : '';
    if (newEvent !== undefined) {
      const draft = newEvent as Record<string, unknown>;
      const title = text(draft?.title), unit = draft?.unit, type = text(draft?.type);
      const dates = raw.map(row => (row as Record<string, unknown> | null)?.date);
      if (id || !title || !isAcademicUnit(unit) || !['UTS','UAS','TO'].includes(type) || !dates.every(validScheduleDate)) {
        reject(400, 'Pilihan kegiatan baru, unit, tipe, atau tanggal ujian tidak valid.');
      }
      const ordered = (dates as string[]).sort();
      id = `EVT-${randomUUID()}`;
      tx.insert(schema.examEvents).values({
        id, title, unit: unit as string, type, startDate: ordered[0], endDate: ordered.at(-1)!, status: 'ACTIVE', createdAt: new Date(),
      }).run();
    }
    const event = tx.select().from(schema.examEvents).where(eq(schema.examEvents.id, id)).get();
    if (!event) reject(404, 'Kegiatan ujian tidak ditemukan.');
    const allTeachers = tx.select({ id: schema.teachers.id, name: schema.teachers.name, nip: schema.teachers.nip, role: schema.teachers.role, isActive: schema.teachers.isActive })
      .from(schema.teachers).all().filter(t => t.role !== 'STAFF' && t.isActive);
    return raw.map((value, index) => {
      try {
        if (!value || typeof value !== 'object' || Array.isArray(value)) reject(400, 'Format sesi tidak valid.');
        const row = value as Record<string, unknown>;
        const date = row.date;
        const startTime = time(row.startTime), endTime = time(row.endTime);
        const subject = text(row.subject), targetClass = text(row.targetClass), roomName = text(row.roomName);
        if (!validScheduleDate(date) || !startTime || !endTime || startTime >= endTime || !subject
          || !targetClass || targetClass === '-' || !roomName || roomName === '-') {
          reject(400, 'Isi tanggal, jam, mata pelajaran, kelas, dan ruangan yang valid.');
        }
        const proctorIds: string[] = [];
        const addProctor = (id: string) => {
          if (!allTeachers.some(t => t.id === id)) reject(400, 'Pengawas tidak ditemukan atau tidak aktif.');
          if (proctorIds.includes(id)) reject(409, 'Pengawas yang sama tidak boleh tercantum dua kali.');
          proctorIds.push(id);
        };
        if (Array.isArray(row.proctorTeacherIds)) row.proctorTeacherIds.filter(Boolean).forEach(x => addProctor(text(x)));
        if (Array.isArray(row.proctorNames)) {
          for (const name of row.proctorNames.map(text).filter(Boolean)) {
            const matches = allTeachers.filter(t => t.nip.trim() === name || t.name.toLowerCase().trim() === name.toLowerCase());
            if (matches.length !== 1) reject(400, 'Pengawas belum ditemukan atau namanya tidak unik. Gunakan NIP terdaftar.');
            addProctor(matches[0].id);
          }
        }
        if (proctorIds.length < 1 || proctorIds.length > 2) reject(400, 'Pilih satu atau dua pengawas per sesi.');
        const rate = text(row.customRate);
        if (rate && (!/^\d+$/.test(rate) || !Number.isSafeInteger(Number(rate)))) reject(400, 'Honor khusus harus angka rupiah bulat.');
        const id = `EXS-${randomUUID()}`;
        const dayOfWeek = ['AHAD','SENIN','SELASA','RABU','KAMIS','JUMAT','SABTU'][new Date(date + 'T00:00:00Z').getUTCDay()];
        const session = tx.insert(schema.examSessions).values({
          id, eventId: event!.id, date: date as string, dayOfWeek, sessionName: text(row.sessionName) || 'Sesi Ujian',
          startTime: startTime!, endTime: endTime!, durationMinutes: clockMinutes(endTime!)! - clockMinutes(startTime!)!,
          subject, targetClass, roomName, customRate: rate ? Number(rate) : null,
        }).returning().get();
        const proctors = proctorIds.map((teacherId, i) => tx.insert(schema.examProctors).values({
          id: `EXP-${randomUUID()}`, sessionId: id, teacherId, role: i === 0 ? 'PENGAWAS_1' : 'PENGAWAS_2',
          status: 'ASSIGNED', createdAt: new Date(),
        }).returning().get());
        return { ...session, proctors };
      } catch (error) {
        const known = examStoreError(error);
        if (known) reject(known[0], `Sesi ke-${index + 1}: ${known[1]}`);
        throw error;
      }
    });
  }, { behavior: 'immediate' });
}

export function deleteUnrecordedExam(id: string, kind: 'event' | 'session') {
  return sqliteDb.transaction(() => {
    const exists = sqliteDb.prepare(kind === 'event' ? 'SELECT id FROM exam_events WHERE id = ?' : 'SELECT id FROM exam_sessions WHERE id = ?').get(id);
    if (!exists) reject(404, 'Kegiatan atau sesi ujian tidak ditemukan.');
    const ids = kind === 'event' ? (sqliteDb.prepare('SELECT id FROM exam_sessions WHERE event_id = ?').all(id) as { id: string }[]).map(x => x.id) : [id];
    for (const session of ids) {
      if (sqliteDb.prepare('SELECT 1 FROM attendances WHERE exam_session_id=? UNION ALL SELECT 1 FROM exam_reports WHERE session_id=?').get(session, session)) {
        reject(409, 'Sesi yang sudah memiliki presensi atau laporan tidak boleh dihapus.');
      }
    }
    for (const session of ids) {
      sqliteDb.prepare('DELETE FROM exam_proctors WHERE session_id=?').run(session);
      sqliteDb.prepare('DELETE FROM exam_sessions WHERE id=?').run(session);
    }
    if (kind === 'event') sqliteDb.prepare('DELETE FROM exam_events WHERE id=?').run(id);
  }).immediate();
}
