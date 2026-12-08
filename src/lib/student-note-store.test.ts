import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import {
  addStudentContactNote, canAccessContactBook, listContactBookStudents, listGuardianContactBook,
  listStaffContactBook, parseStudentNote, updateContactNoteVisibility,
} from './student-note-store';

const guru = { id: 'guru-p', role: 'GURU' };
const admin = { id: 'admin', role: 'ADMIN' };
const other = { id: 'guru-other', role: 'GURU' };

function fixture() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE students (id TEXT, name TEXT, nis TEXT, class_name TEXT, class_pesantren TEXT, status TEXT);
    CREATE TABLE schedules (id TEXT, teacher_id TEXT, class_name TEXT, unit TEXT);
    CREATE TABLE student_notes (id TEXT PRIMARY KEY, student_id TEXT NOT NULL, teacher_id TEXT NOT NULL,
      type TEXT NOT NULL, note TEXT NOT NULL, created_at INTEGER NOT NULL);
    INSERT INTO student_notes VALUES ('legacy', 'student-a', 'guru-p', 'AKADEMIK', 'Catatan lama', 1000);
    CREATE TABLE student_contact_notes (id TEXT PRIMARY KEY, student_id TEXT NOT NULL, teacher_id TEXT NOT NULL,
      type TEXT NOT NULL, note TEXT NOT NULL, visibility TEXT NOT NULL DEFAULT 'INTERNAL', created_at INTEGER NOT NULL);
    INSERT INTO student_contact_notes SELECT id, student_id, teacher_id, type, note, 'INTERNAL', created_at FROM student_notes;
    INSERT INTO students VALUES
      ('student-a', 'Fiktif A', '0101', 'VII', 'Sanah Sadisah', 'AKTIF'),
      ('student-b', 'Fiktif B', '0102', 'SADIS', 'KHOMIS', 'AKTIF'),
      ('student-c', 'Fiktif C', '0103', 'VII', 'SADIS', 'NONAKTIF');
    INSERT INTO schedules VALUES
      ('sched-1', 'guru-p', 'SADIS', 'PESANTREN'),
      ('sched-2', 'guru-other', '7 (SMP)', 'SMP'),
      ('SCHED-STAFF-123', 'guru-p', 'SADIS', 'MA');
  `);
  return db;
}

function input(studentId: string, visibility?: string) {
  return parseStudentNote({ studentId, type: 'PRESTASI', note: '  Catatan fiktif  ', visibility })!;
}

test('legacy and new internal notes are not returned to wali; published response is minimized and student-specific', () => {
  const db = fixture();
  try {
    const internal = addStudentContactNote(db, guru, input('student-a'));
    assert.equal(internal?.visibility, 'INTERNAL');
    assert.equal(internal?.note, 'Catatan fiktif');
    const rollbackTable = db.prepare('SELECT note FROM student_notes').all();
    assert.deepEqual(rollbackTable, [{ note: 'Catatan lama' }]);
    const publicA = addStudentContactNote(db, guru, input('student-a', 'WALI'));
    const publicB = addStudentContactNote(db, admin, input('student-b', 'WALI'));
    assert.ok(publicA && publicB);
    assert.deepEqual(listGuardianContactBook(db, 'student-a', undefined, undefined).data, [{
      id: publicA.id, type: 'PRESTASI', note: 'Catatan fiktif', createdAt: publicA.createdAt,
    }]);
    assert.equal(listGuardianContactBook(db, 'student-b', undefined, undefined).data[0].id, publicB.id);
    assert.equal(listGuardianContactBook(db, 'student-a', 'AKADEMIK', '1').data.length, 0);
    assert.equal(listStaffContactBook(db, guru).length, 3);
    assert.equal(listStaffContactBook(db, admin).length, 4);
  } finally { db.close(); }
});

test('writes follow the appropriate schedule unit; only author or admin may change visibility', () => {
  const db = fixture();
  try {
    assert.deepEqual(listContactBookStudents(db, guru).map(s => s.id), ['student-a']);
    assert.deepEqual(listContactBookStudents(db, other).map(s => s.id), ['student-a']);
    assert.equal(addStudentContactNote(db, guru, input('student-b', 'WALI')), null);
    assert.equal(addStudentContactNote(db, admin, input('student-c', 'WALI')), null);
    assert.equal(updateContactNoteVisibility(db, other, 'legacy', 'WALI'), null);
    assert.equal(updateContactNoteVisibility(db, guru, 'legacy', 'WALI')?.visibility, 'WALI');
    assert.equal(listGuardianContactBook(db, 'student-a', undefined, undefined).data[0].id, 'legacy');
    assert.equal(updateContactNoteVisibility(db, admin, 'legacy', 'INTERNAL')?.visibility, 'INTERNAL');
    assert.deepEqual(listGuardianContactBook(db, 'student-a', undefined, undefined).data, []);
    assert.equal(listStaffContactBook(db, guru)[0].id, 'legacy');
  } finally { db.close(); }
});

test('portal paging has stable order and validates invalid input without changing defaults', () => {
  const db = fixture();
  try {
    for (let i = 0; i < 21; i++) assert.ok(addStudentContactNote(db, guru, input('student-a', 'WALI')));
    const first = listGuardianContactBook(db, 'student-a', 'PRESTASI', 'broken');
    const second = listGuardianContactBook(db, 'student-a', 'PRESTASI', '2');
    assert.equal(first.page, 1);
    assert.equal(first.data.length, 20);
    assert.equal(first.hasMore, true);
    assert.equal(second.data.length, 1);
    assert.equal(second.hasMore, false);
    assert.equal(first.data.some(row => row.id === second.data[0].id), false);
    assert.equal(parseStudentNote({ studentId: 'student-a', type: 'PRESTASI', note: ' ' }), null);
    assert.equal(parseStudentNote({ studentId: 'student-a', type: 'PRESTASI', note: 'Fiktif', visibility: 'ALL' }), null);
    assert.equal(canAccessContactBook('KEUANGAN'), false);
  } finally { db.close(); }
});
