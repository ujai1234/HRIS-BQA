import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { protectCredentialStorage } from './credential-protection';

test('credential migration preserves Better Auth hashes and OAuth, removes untrusted legacy values', async () => {
  const db = new Database(':memory:');
  try {
    db.exec(`
      CREATE TABLE teachers (id TEXT PRIMARY KEY, password TEXT);
      CREATE TABLE account (id TEXT PRIMARY KEY, user_id TEXT, provider_id TEXT, password TEXT);
      CREATE TABLE session (user_id TEXT, expires_at INTEGER);
      CREATE TABLE portal_session (user_id TEXT, expires_at INTEGER);
      CREATE TABLE attendances (teacher_id TEXT, date TEXT);
      CREATE TABLE student_parents (student_id TEXT, parent_id TEXT);
      INSERT INTO teachers VALUES ('fake_teacher', 'old_test_fixture');
      INSERT INTO account VALUES ('old', 't1', 'credential', 'invalid_test_fixture');
      INSERT INTO account VALUES ('oauth', 't1', 'google', NULL);
    `);
    const password = 'test-only-credential';
    const hash = await hashPassword(password);
    db.prepare('INSERT INTO account VALUES (?, ?, ?, ?)').run('current', 't2', 'credential', hash);
    assert.deepEqual(protectCredentialStorage(db), { removedLegacy: 1, resetRequired: 1 });
    const rows = db.prepare('SELECT id, password FROM account ORDER BY id').all() as { id: string; password: string | null }[];
    assert.deepEqual(rows.map(row => [row.id, Boolean(row.password)]), [['current', true], ['oauth', false], ['old', false]]);
    assert.equal(await verifyPassword({ password, hash: rows[0].password! }), true);
    assert.throws(() => db.prepare('UPDATE teachers SET password = ?').run('fixture'), /Better Auth/);
    assert.throws(() => db.prepare("UPDATE account SET password = ? WHERE id = 'old'").run('fixture'), /hash Better Auth/);
    db.prepare("UPDATE account SET password = ? WHERE id = 'old'").run(hash);
    assert.deepEqual(protectCredentialStorage(db), { removedLegacy: 0, resetRequired: 0 });
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  } finally { db.close(); }
});
