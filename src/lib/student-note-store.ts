import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { belongsToJournalClass } from './student-journal-attendance';

export const NOTE_CATEGORIES = ['KEDISIPLINAN', 'PRESTASI', 'AKADEMIK'] as const;
export const NOTE_VISIBILITIES = ['INTERNAL', 'WALI'] as const;
export type NoteCategory = typeof NOTE_CATEGORIES[number];
export type NoteVisibility = typeof NOTE_VISIBILITIES[number];
type Staff = { id: string; role: string };
type NoteRow = { id: string; studentId: string; teacherId: string; type: string; note: string; visibility: NoteVisibility; created: number };
type RosterStudent = { id: string; name: string; nis: string; className: string; classPesantren: string | null; status: string };
type StaffSchedule = { unit: string; className: string };
const isCategory = (value: unknown): value is NoteCategory => NOTE_CATEGORIES.some(category => category === value);
export const isNoteVisibility = (value: unknown): value is NoteVisibility => NOTE_VISIBILITIES.some(visibility => visibility === value);

export function canAccessContactBook(role: string) {
  return ['ADMIN', 'GURU', 'KEPALA_SMP', 'KEPALA_MA', 'KEPALA_PESANTREN'].includes(role);
}

export function parseStudentNote(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const { studentId, type, note, visibility = 'INTERNAL' } = value as Record<string, unknown>;
  if (typeof studentId !== 'string' || !studentId.trim() || studentId.length > 120 ||
      !isCategory(type) || typeof note !== 'string' || !note.trim() || note.trim().length > 2000 ||
      !isNoteVisibility(visibility)) return null;
  return { studentId: studentId.trim(), type, note: note.trim(), visibility };
}

const selectNote = 'SELECT n.id, n.student_id AS studentId, n.teacher_id AS teacherId, n.type, n.note, n.visibility, n.created_at AS created';
const readDate = (created: number) => Number.isFinite(created) && Math.abs(created) <= 8.64e12 ? new Date(created * 1000).toISOString() : null;
const selectRoster = `SELECT id, name, nis, class_name AS className, class_pesantren AS classPesantren, status
  FROM students WHERE UPPER(TRIM(status)) = 'AKTIF'`;

function staffSchedules(db: Database.Database, staff: Staff) {
  return db.prepare(`SELECT DISTINCT unit, class_name AS className FROM schedules
    WHERE teacher_id = ? AND id NOT LIKE 'SCHED-STAFF-%'`).all(staff.id) as StaffSchedule[];
}

export function listContactBookStudents(db: Database.Database, staff: Staff) {
  const roster = db.prepare(`${selectRoster} ORDER BY name COLLATE NOCASE, id`).all() as RosterStudent[];
  const schedules = staff.role === 'ADMIN' ? [] : staffSchedules(db, staff);
  return roster
    .filter(student => staff.role === 'ADMIN' || schedules.some(schedule => belongsToJournalClass(student, schedule)))
    .map(({ id, name, nis, className, classPesantren }) => ({ id, name, nis, className, classPesantren }));
}

function canPublishForStudent(db: Database.Database, staff: Staff, studentId: string) {
  const student = db.prepare(`${selectRoster} AND id = ?`).get(studentId) as RosterStudent | undefined;
  return Boolean(student && (staff.role === 'ADMIN' || staffSchedules(db, staff).some(schedule => belongsToJournalClass(student, schedule))));
}

function staffNote(row: NoteRow & { studentName?: string | null }) {
  const { created, ...fields } = row;
  return { ...fields, createdAt: readDate(created) };
}

export function listStaffContactBook(db: Database.Database, staff: Staff) {
  const rows = db.prepare(`${selectNote}, s.name AS studentName
    FROM student_contact_notes n LEFT JOIN students s ON s.id = n.student_id
    WHERE (@isAdmin = 1 OR n.teacher_id = @staffId)
    ORDER BY n.created_at DESC, n.id DESC LIMIT 200
  `).all({ staffId: staff.id, isAdmin: staff.role === 'ADMIN' ? 1 : 0 }) as (NoteRow & { studentName: string | null })[];
  return rows.map(staffNote);
}

export function listGuardianContactBook(db: Database.Database, studentId: string, type: unknown, requestedPage: unknown) {
  const page = typeof requestedPage === 'string' && /^\d{1,4}$/.test(requestedPage)
    ? Math.max(1, Number(requestedPage)) : 1;
  const pageSize = 20;
  const category = isCategory(type) ? type : null;
  const rows = db.prepare(`
    SELECT id, type, note, created_at AS created FROM student_contact_notes
    WHERE student_id = @studentId AND visibility = 'WALI' AND (@category IS NULL OR type = @category)
    ORDER BY created_at DESC, id DESC LIMIT @limit OFFSET @offset
  `).all({ studentId, category, limit: pageSize + 1, offset: (page - 1) * pageSize }) as Pick<NoteRow, 'id' | 'type' | 'note' | 'created'>[];
  return {
    data: rows.slice(0, pageSize).map(({ created, ...fields }) => ({ ...fields, createdAt: readDate(created) })),
    page,
    hasMore: rows.length > pageSize,
  };
}

export function addStudentContactNote(db: Database.Database, staff: Staff, input: NonNullable<ReturnType<typeof parseStudentNote>>) {
  return db.transaction(() => {
    if (!canPublishForStudent(db, staff, input.studentId)) return null;
    const record: NoteRow = { ...input, id: randomUUID(), teacherId: staff.id, created: Math.floor(Date.now() / 1000) };
    db.prepare(`INSERT INTO student_contact_notes (id, student_id, teacher_id, type, note, visibility, created_at)
      VALUES (@id, @studentId, @teacherId, @type, @note, @visibility, @created)`).run(record);
    return staffNote(record);
  }).immediate();
}

export function updateContactNoteVisibility(db: Database.Database, staff: Staff, noteId: string, visibility: NoteVisibility) {
  return db.transaction(() => {
    const row = db.prepare(`${selectNote} FROM student_contact_notes n
      WHERE n.id = @noteId AND (@isAdmin = 1 OR n.teacher_id = @staffId)`)
      .get({ noteId, isAdmin: staff.role === 'ADMIN' ? 1 : 0, staffId: staff.id }) as NoteRow | undefined;
    if (!row) return null;
    if (visibility === 'WALI' && !canPublishForStudent(db, staff, row.studentId)) return null;
    db.prepare('UPDATE student_contact_notes SET visibility = ? WHERE id = ?').run(visibility, row.id);
    return staffNote({ ...row, visibility });
  }).immediate();
}
