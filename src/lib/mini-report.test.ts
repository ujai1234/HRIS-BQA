import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import express from 'express';
import { once } from 'node:events';
import { canReadMiniReportSchedule, canWriteMiniReportSchedule, miniReportStore, miniReportStaffRouter, validateMiniReportGrades } from './mini-report';

const guru = { id: 'guru-a', role: 'GURU' };
const otherGuru = { id: 'guru-b', role: 'GURU' };
const admin = { id: 'admin-a', role: 'ADMIN' };
const kepsek = { id: 'kepala-smp', role: 'KEPALA_SMP' };
const school = { id: 'lesson-smp', teacherId: guru.id, unit: 'SMP', className: ' VII ' };
const boarding = { id: 'lesson-pondok', teacherId: guru.id, unit: 'PESANTREN', className: ' VII ' };
const valid = [{ studentId: 'A', score: 0, feedback: 'Ulangi bab satu.' }];

function setup() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE schedules (id TEXT PRIMARY KEY, teacher_id TEXT, unit TEXT, class_name TEXT, subject TEXT);
    CREATE TABLE students (id TEXT PRIMARY KEY, name TEXT, nis TEXT, class_name TEXT, class_pesantren TEXT, status TEXT);
    CREATE TABLE assignments (id TEXT PRIMARY KEY, schedule_id TEXT, title TEXT, deadline TEXT, created_at INTEGER);
    CREATE TABLE student_grades (id TEXT PRIMARY KEY, student_id TEXT, assignment_id TEXT,
      score INTEGER CHECK (score != 99), feedback TEXT);
    INSERT INTO schedules VALUES ('lesson-smp', 'guru-a', 'SMP', ' VII ', 'Bahasa Indonesia'), ('lesson-pondok','guru-a','PESANTREN','VII','Nahwu');
    INSERT INTO students VALUES
      ('A','Santri A','0001','7','SANI','AKTIF'),
      ('B','Santri B','0002','IX','vii','AKTIF'),
      ('C','Santri C','0003','VII','vii','NONAKTIF'),
      ('D','Santri D','0004','VII','IX','AKTIF');
  `);
  return { db, store: miniReportStore(db) };
}

test('only admin, assigned teachers and corresponding head can read an academic schedule', () => {
  assert.equal(canReadMiniReportSchedule(guru, school), true);
  assert.equal(canReadMiniReportSchedule(otherGuru, school), false);
  assert.equal(canReadMiniReportSchedule(kepsek, school), true);
  assert.equal(canReadMiniReportSchedule(kepsek, boarding), false);
  assert.equal(canReadMiniReportSchedule({ id: guru.id, role: 'KEUANGAN' }, school), false);
  assert.equal(canReadMiniReportSchedule(admin, { ...school, id: 'SCHED-STAFF-not-a-class' }), false);
  assert.equal(canWriteMiniReportSchedule(kepsek, school), false);
  assert.equal(canWriteMiniReportSchedule(admin, school), true);
});

test('empty, unknown, out-of-range and duplicate grades fail; zero is a recorded grade', () => {
  assert.deepEqual(validateMiniReportGrades([{ studentId: 'A', score: 0, feedback: ' Ulangi bab satu. ' }]), valid);
  for (const score of ['', '0', undefined, null, -1, 101, 50.5]) {
    assert.equal(validateMiniReportGrades([{ studentId: 'A', score }]), null);
  }
  assert.equal(validateMiniReportGrades([valid[0], valid[0]]), null);
  assert.equal(validateMiniReportGrades([]), null);
});

test('roster uses the corresponding unit class; grade batch is scoped, atomic and upserts', () => {
  const {db, store} = setup();
  try {
    const task = store.create(school.id, 'Kuis', '2026-12-08');
    assert.deepEqual(store.roster(school).map(row => row.id), ['A','D']);
    assert.deepEqual(store.roster(boarding).map(row => row.id), ['B']);
    assert.equal(store.list(otherGuru).length, 0);
    assert.equal(store.list(guru, school.id)[0].id, task.id);
    assert.equal(store.save(otherGuru, task.id, valid), 'forbidden');
    assert.equal(store.save(guru, task.id, [...valid, { studentId:'B', score:90, feedback:null }]), 'outside-roster');
    assert.deepEqual(store.guardianGrades('A'), { grades: [], hasMore: false });
    assert.throws(() => store.save(guru, task.id, [...valid, { studentId:'D', score:99, feedback:null }]));
    assert.deepEqual(store.guardianGrades('A'), { grades: [], hasMore: false });
    assert.equal(store.save(guru, task.id, valid), 'saved');
    const first = store.guardianGrades('A').grades[0];
    assert.equal(first.score, 0);
    assert.equal(first.assignment?.subject, 'Bahasa Indonesia');
    assert.equal(first.assignment?.deadline, '2026-12-08');
    assert.equal(store.save(guru, task.id, [{ studentId:'A', score:71, feedback:'Membaik' }]), 'saved');
    assert.deepEqual(store.guardianGrades('A').grades.map(row => [row.id, row.score]), [[first.id, 71]]);
    assert.equal(store.guardianGrades('B').grades.length, 0);
  } finally { db.close(); }
});


test('academic staff endpoints share the same roster and authorization without destructive legacy updates', async () => {
  const { db, store } = setup();
  const task = store.create(school.id, 'Ujian contoh', '2026-12-08');
  assert.equal(store.save(guru, task.id, [{ studentId: 'D', score: 70, feedback: null }]), 'saved');
  const app = express();
  app.use(express.json(), miniReportStaffRouter(db, (req, res, next) => {
    const actors: Record<string, typeof guru> = { guru, otherGuru, admin, kepsek };
    const actor = actors[req.get('x-fixture-role') ?? ''];
    if (!actor) { res.sendStatus(401); return; }
    Object.assign(req, { staff: actor });
    next();
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  const api = (path: string, actor: string, body?: unknown) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers: { 'x-fixture-role': actor, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  try {
    assert.equal((await api('/academics/assignments', '')).status, 401);
    assert.equal((await api(`/academics/grades/${task.id}`, 'otherGuru')).status, 403);
    assert.equal((await api('/academics/grades/batch', 'kepsek', { assignmentId: task.id, grades: valid })).status, 403);
    assert.equal((await api('/academics/assignments', 'guru', { scheduleId: school.id, title: 'Tanggal salah', deadline: '2026-02-30' })).status, 400);
    const saved = await api(`/assignments/${task.id}/grades`, 'guru', { grades: valid });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).saved, 1);
    const values = await (await api(`/academics/grades/${task.id}`, 'guru')).json();
    assert.deepEqual(values.students.map((row: { id: string }) => row.id), ['A', 'D']);
    assert.deepEqual(values.data.map((row: { score: number }) => row.score).sort(), [0, 70]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    db.close();
  }
});
