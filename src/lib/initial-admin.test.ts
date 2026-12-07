import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { verifyPassword } from 'better-auth/crypto';
import { initializeAdmin } from './initial-admin';

const fixture = () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE teachers (id TEXT PRIMARY KEY, nip TEXT, name TEXT, position TEXT, unit TEXT,
      base_salary INTEGER, role TEXT, is_active INTEGER, username TEXT UNIQUE);
    CREATE TABLE user (id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, email_verified INTEGER,
      teacher_id TEXT REFERENCES teachers(id), created_at INTEGER, updated_at INTEGER);
    CREATE TABLE account (id TEXT PRIMARY KEY, account_id TEXT, provider_id TEXT,
      user_id TEXT REFERENCES user(id), password TEXT, issuer TEXT, created_at INTEGER, updated_at INTEGER);
  `);
  return db;
};

const password = 'dummy-fixture-only-admin';
const config = { HRIS_BOOTSTRAP_ADMIN_EMAIL: 'admin@example.invalid', HRIS_ADMIN_BOOTSTRAP_PASSWORD: password };

test('bootstrap is opt-in, hashes the initial password, and cannot reset it on restart', async () => {
  const db = fixture();
  try {
    assert.equal(await initializeAdmin(db, {}), 'disabled');
    assert.equal(await initializeAdmin(db, {...config, HRIS_ADMIN_BOOTSTRAP_PASSWORD: 'short'}), 'invalid');
    assert.equal(await initializeAdmin(db, config), 'created');
    const account = db.prepare(`SELECT t.role, t.is_active, u.email, a.password FROM account a
      JOIN user u ON u.id = a.user_id JOIN teachers t ON t.id = u.teacher_id`).get() as any;
    assert.equal(account.email, config.HRIS_BOOTSTRAP_ADMIN_EMAIL);
    assert.equal(account.role, 'ADMIN');
    assert.equal(account.is_active, 1);
    assert.notEqual(account.password, password);
    assert.equal(await verifyPassword({hash: account.password, password}), true);
    assert.equal(await initializeAdmin(db, {...config, HRIS_ADMIN_BOOTSTRAP_PASSWORD: 'different-fixture-only'}), 'existing');
    assert.deepEqual(db.prepare('SELECT password FROM account').all(), [{password: account.password}]);
  } finally { db.close(); }
});

test('bootstrap cannot promote a previously registered email or create a second admin', async () => {
  const db = fixture();
  try {
    db.prepare("INSERT INTO user (id,email) VALUES ('seed',?)").run(config.HRIS_BOOTSTRAP_ADMIN_EMAIL);
    assert.equal(await initializeAdmin(db, config), 'existing');
    assert.deepEqual(db.prepare('SELECT teacher_id FROM user').all(), [{teacher_id:null}]);
    assert.deepEqual(db.prepare('SELECT * FROM teachers').all(), []);
    assert.deepEqual(db.prepare('SELECT * FROM account').all(), []);
  } finally { db.close(); }
});
