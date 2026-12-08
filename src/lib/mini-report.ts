import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { Router } from 'express';
import { isAcademicSchedule } from '../utils/teachingActivity';
import { belongsToJournalClass } from './student-journal-attendance';

type Staff = { id: string; role: string };
type AcademicSchedule = { id: string; unit: string; teacherId: string; className: string };
type Assignment = { id: string; scheduleId: string; title: string; deadline: string; createdAt: number | null };
const staffFrom = (request: Request) => (request as Request & { staff: Staff }).staff;
type Grade = { studentId: string; score: number; feedback: string | null };
type RosterStudent = { id: string; name: string; nis: string };

export function canReadMiniReportSchedule(staff: Staff, schedule: AcademicSchedule) {
  const roleUnit: Record<string, string> = { KEPALA_SMP: 'SMP', KEPALA_MA: 'MA', KEPALA_PESANTREN: 'PESANTREN' };
  return isAcademicSchedule(schedule) && (
    staff.role === 'ADMIN' || staff.role === 'GURU' && staff.id === schedule.teacherId ||
    Object.hasOwn(roleUnit, staff.role) && roleUnit[staff.role] === schedule.unit
  );
}

export function canWriteMiniReportSchedule(staff: Staff, schedule: AcademicSchedule) {
  return canReadMiniReportSchedule(staff, schedule) && (
    staff.role === 'ADMIN' || staff.id === schedule.teacherId
  );
}

function validDeadline(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validateMiniReportGrades(raw: unknown): Grade[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 500) return null;
  const grades: Grade[] = [];
  const seen = new Set<string>();
  for (const grade of raw) {
    if (!grade || typeof grade !== 'object' || typeof grade.studentId !== 'string' ||
        !grade.studentId || grade.studentId.length > 160 || seen.has(grade.studentId) ||
        !Number.isInteger(grade.score) || grade.score < 0 || grade.score > 100 ||
        (grade.feedback != null && (typeof grade.feedback !== 'string' || grade.feedback.length > 1000))) return null;
    seen.add(grade.studentId);
    grades.push({ studentId: grade.studentId, score: grade.score, feedback: grade.feedback?.trim() || null });
  }
  return grades;
}

export function miniReportStore(sqlite: Database.Database) {
  const assignmentQuery = sqlite.prepare(`
    SELECT id, schedule_id AS scheduleId, title, deadline, created_at AS createdAt FROM assignments WHERE id = ?
  `);
  const scheduleQuery = sqlite.prepare(`
    SELECT id, teacher_id AS teacherId, unit, class_name AS className FROM schedules WHERE id = ?
  `);
  const gradeUpdate = sqlite.prepare(`
    UPDATE student_grades SET score = ?, feedback = ? WHERE assignment_id = ? AND student_id = ?
  `);
  const gradeInsert = sqlite.prepare(`
    INSERT INTO student_grades (id, assignment_id, student_id, score, feedback) VALUES (?, ?, ?, ?, ?)
  `);
  const rosterQuery = sqlite.prepare(`
    SELECT id, name, nis, status, class_name AS className, class_pesantren AS classPesantren
    FROM students WHERE upper(trim(status)) = 'AKTIF' ORDER BY name COLLATE NOCASE, id
  `);

  const schedule = (scheduleId: string) => scheduleQuery.get(scheduleId) as AcademicSchedule | undefined;
  const assignment = (assignmentId: string) => assignmentQuery.get(assignmentId) as Assignment | undefined;
  const roster = (lesson: AcademicSchedule): RosterStudent[] =>
    (rosterQuery.all() as (RosterStudent & { status: string; className: string; classPesantren: string | null })[])
      .filter(student => belongsToJournalClass(student, lesson))
      .map(({id, name, nis}) => ({id, name, nis}));

  const save = sqlite.transaction((staff: Staff, assignmentId: string, grades: Grade[]) => {
    const task = assignment(assignmentId);
    const lesson = task && schedule(task.scheduleId);
    if (!task || !lesson) return 'missing';
    if (!canWriteMiniReportSchedule(staff, lesson)) return 'forbidden';
    const rosterIds = new Set(roster(lesson).map(student => student.id));
    if (grades.some(grade => !rosterIds.has(grade.studentId))) return 'outside-roster';
    for (const grade of grades) {
      // Legacy duplicate rows are not deleted. All rows for this grade receive the same correction.
      if (!gradeUpdate.run(grade.score, grade.feedback, task.id, grade.studentId).changes) {
        gradeInsert.run(randomUUID(), task.id, grade.studentId, grade.score, grade.feedback);
      }
    }
    return 'saved';
  });

  return {
    schedule, assignment, roster,
    list(staff: Staff, scheduleId?: string) {
      const rows = sqlite.prepare(`
        SELECT a.id, a.schedule_id AS scheduleId, a.title, a.deadline, a.created_at AS createdAt,
            s.unit, s.teacher_id AS teacherId, s.class_name AS className
        FROM assignments a INNER JOIN schedules s ON s.id = a.schedule_id
        WHERE (? IS NULL OR a.schedule_id = ?)
        ORDER BY a.deadline DESC, a.created_at DESC, a.id
      `).all(scheduleId ?? null, scheduleId ?? null) as (Assignment & Omit<AcademicSchedule, 'id'>)[];
      return rows.filter(row => canReadMiniReportSchedule(staff, { ...row, id: row.scheduleId }))
        .map(({ id, scheduleId, title, deadline, createdAt }) => ({ id, scheduleId, title, deadline, createdAt }));
    },
    create(scheduleId: string, title: string, deadline: string) {
      const id = randomUUID();
      const createdAt = Math.floor(Date.now() / 1000);
      sqlite.prepare(`INSERT INTO assignments (id, schedule_id, title, deadline, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(id, scheduleId, title, deadline, createdAt);
      return { id, scheduleId, title, deadline, createdAt };
    },
    grades(assignmentId: string, lesson: AcademicSchedule) {
      const students = roster(lesson);
      const ids = new Set(students.map(student => student.id));
      const rows = sqlite.prepare(`
        SELECT g.id, g.student_id AS studentId, g.assignment_id AS assignmentId, g.score, g.feedback
        FROM student_grades g INNER JOIN (
          SELECT MAX(rowid) AS latest FROM student_grades WHERE assignment_id = ? GROUP BY student_id
        ) unique_grades ON unique_grades.latest = g.rowid
        WHERE typeof(g.score) = 'integer' AND g.score BETWEEN 0 AND 100
      `).all(assignmentId) as (Grade & { id: string; assignmentId: string })[];
      return { students, grades: rows.filter(row => ids.has(row.studentId)) };
    },
    save: (staff: Staff, assignmentId: string, grades: Grade[]) => save.immediate(staff, assignmentId, grades),
    guardianGrades(studentId: string) {
      const rows = sqlite.prepare(`
        SELECT g.id, g.score, g.feedback, a.id AS assignmentId, a.title, a.deadline,
            s.subject, s.class_name AS className, s.unit
        FROM student_grades g INNER JOIN (
          SELECT MAX(rowid) AS latest FROM student_grades WHERE student_id = ? GROUP BY assignment_id
        ) unique_grades ON unique_grades.latest = g.rowid
        LEFT JOIN assignments a ON a.id = g.assignment_id
        LEFT JOIN schedules s ON s.id = a.schedule_id
        WHERE typeof(g.score) = 'integer' AND g.score BETWEEN 0 AND 100
        ORDER BY a.deadline DESC, a.created_at DESC, g.id DESC
        LIMIT 201
      `).all(studentId) as Array<{
        id: string; score: number; feedback: string|null; assignmentId: string|null; title: string|null;
        deadline: string|null; subject: string|null; className: string|null; unit: string|null;
      }>;
      const grades = rows.slice(0, 200).map(({ id, score, feedback, assignmentId, title, deadline, subject, className, unit }) => ({
        id, score, feedback,
        assignment: assignmentId ? { id: assignmentId, title, deadline, subject, className, unit } : null,
      }));
      return { grades, hasMore: rows.length > grades.length };
    },
  };
}

export function miniReportStaffRouter(sqlite: Database.Database, requireStaff: RequestHandler) {
  const router = Router();
  const store = miniReportStore(sqlite);
  function list(scheduleIdFromPath: boolean): RequestHandler {
    return (req, res) => {
      const staff = staffFrom(req);
      const scheduleId = scheduleIdFromPath ? req.params.id : req.query.scheduleId;
      if (scheduleId !== undefined && (typeof scheduleId !== 'string' || !scheduleId)) {
        res.status(400).json({ error: 'Pilih jadwal yang valid.' }); return;
      }
      if (typeof scheduleId === 'string') {
        const lesson = store.schedule(scheduleId);
        if (!lesson) { res.status(404).json({ error: 'Jadwal tidak ditemukan.' }); return; }
        if (!canReadMiniReportSchedule(staff, lesson)) { res.status(403).json({ error: 'Jadwal di luar akses Anda.' }); return; }
      }
      const data = store.list(staff, typeof scheduleId === 'string' ? scheduleId : undefined);
      res.json(scheduleIdFromPath ? data : { data });
    };
  }

  function create(legacy: boolean): RequestHandler {
    return (req, res) => {
      const staff = staffFrom(req);
      const { title, deadline } = req.body ?? {};
      const scheduleId = legacy ? req.params.id : req.body?.scheduleId;
      if (typeof scheduleId !== 'string' || typeof title !== 'string' || !title.trim() || title.trim().length > 150 ||
          !validDeadline(deadline)) {
        res.status(400).json({ error: 'Isi nama penilaian (maksimal 150 karakter) dan tanggal yang valid.' }); return;
      }
      const lesson = store.schedule(scheduleId);
      if (!lesson) { res.status(404).json({ error: 'Jadwal tidak ditemukan.' }); return; }
      if (!canWriteMiniReportSchedule(staff, lesson)) { res.status(403).json({ error: 'Jadwal di luar akses Anda.' }); return; }
      const data = store.create(scheduleId, title.trim(), deadline);
      res.status(201).json(legacy ? data : { data });
    };
  }

  function grades(legacy: boolean): RequestHandler {
    return (req, res) => {
      const id = legacy ? req.params.id : req.params.assignmentId;
      if (typeof id !== 'string') { res.status(400).json({ error: 'Penilaian tidak valid.' }); return; }
      const task = store.assignment(id);
      const lesson = task && store.schedule(task.scheduleId);
      if (!task || !lesson) { res.status(404).json({ error: 'Penilaian tidak ditemukan.' }); return; }
      if (!canReadMiniReportSchedule(staffFrom(req), lesson)) { res.status(403).json({ error: 'Penilaian di luar akses Anda.' }); return; }
      const data = store.grades(task.id, lesson);
      res.json(legacy ? data.grades : { data: data.grades, students: data.students });
    };
  }

  function save(legacy: boolean): RequestHandler {
    return (req, res) => {
      const input = req.body?.grades;
      const assignmentId = legacy ? req.params.id : (req.body?.assignmentId ?? input?.[0]?.assignmentId);
      const grades = validateMiniReportGrades(input);
      if (typeof assignmentId !== 'string' || !assignmentId || assignmentId.length > 160 || !grades ||
          input.some((row: { assignmentId?: string }) => row.assignmentId !== undefined && row.assignmentId !== assignmentId)) {
        res.status(400).json({ error: 'Pilih satu penilaian dan masukkan nilai bulat 0–100. Nilai kosong tidak disimpan.' }); return;
      }
      const outcome = store.save(staffFrom(req), assignmentId, grades);
      if (outcome === 'missing') { res.status(404).json({ error: 'Penilaian tidak ditemukan.' }); return; }
      if (outcome === 'forbidden') { res.status(403).json({ error: 'Penilaian di luar akses Anda.' }); return; }
      if (outcome === 'outside-roster') { res.status(409).json({ error: 'Daftar santri berubah. Muat ulang penilaian sebelum menyimpan.' }); return; }
      res.json({ success: true, saved: grades.length });
    };
  }

  router.get('/academics/assignments', requireStaff, list(false));
  router.post('/academics/assignments', requireStaff, create(false));
  router.get('/academics/grades/:assignmentId', requireStaff, grades(false));
  router.post('/academics/grades/batch', requireStaff, save(false));
  router.get('/schedules/:id/assignments', requireStaff, list(true));
  router.post('/schedules/:id/assignments', requireStaff, create(true));
  router.get('/assignments/:id/grades', requireStaff, grades(true));
  router.post('/assignments/:id/grades', requireStaff, save(true));
  const reportError: ErrorRequestHandler = (_error, _req, res, next) => {
    if (res.headersSent) { next(_error); return; }
    res.status(500).json({ error: 'Rapor Mini sedang tidak dapat diproses.' });
  };
  router.use(reportError);
  return router;
}
