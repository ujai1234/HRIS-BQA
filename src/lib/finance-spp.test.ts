import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import test from 'node:test';
import Database from 'better-sqlite3';
import { generateMonthlySpp, parseBulkSppInput } from './finance-spp.ts';

const input = { billingMonth: '2027-01', amount: 150000 };
const actor = 'authorized-teacher-fixture';
function seed(db: Database.Database) {
  db.exec(`
    CREATE TABLE students (id TEXT PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE payments (
      id TEXT PRIMARY KEY, student_id TEXT NOT NULL, billing_month TEXT NOT NULL,
      amount INTEGER NOT NULL, status TEXT NOT NULL, recorded_by TEXT, created_at INTEGER NOT NULL
    );
    INSERT INTO students VALUES ('A', 'AKTIF'), ('B', 'AKTIF'), ('D', 'TIDAK_AKTIF');
  `);
}
const summary = (generatedCount: number, existingCount: number, reviewCount = 0) =>
  ({ generatedCount, existingCount, reviewCount });

test('canonical month and positive safe integer rupiah are required', () => {
  assert.deepEqual(parseBulkSppInput(input), input);
  assert.deepEqual(parseBulkSppInput({ ...input, amount: '150000' }), input);
  for (const month of ['', '2027-1', '2027-00', '2027-13', '2027-01\n', ' 2027-01', 202701, {}, null]) {
    assert.equal(parseBulkSppInput({ ...input, billingMonth: month }), null);
  }
  for (const amount of [0, -1, 1.25, Number.MAX_SAFE_INTEGER + 1, Infinity, '1e3', '5\n', ' 5', '0xAB', true, [], null]) {
    assert.equal(parseBulkSppInput({ ...input, amount }), null);
  }
});

test('first run bills active students; retries no-op; another month remains independent', () => {
  const db = new Database(':memory:');
  try {
    seed(db);
    assert.deepEqual(generateMonthlySpp(db, input, actor), summary(2, 0));
    assert.deepEqual(generateMonthlySpp(db, input, actor), summary(0, 2));
    assert.deepEqual(generateMonthlySpp(db, { ...input, billingMonth: '2027-02' }, actor), summary(2, 0));
    const actual = db.prepare('SELECT student_id, amount, status, recorded_by FROM payments WHERE billing_month = ? ORDER BY student_id').all(input.billingMonth);
    assert.deepEqual(actual, ['A','B'].map(student_id => ({ student_id, amount: input.amount, status: 'BELUM_LUNAS', recorded_by: actor })));
  } finally { db.close(); }
});

test('existing rows in any status, including adjustments and paid rows, stay unchanged', () => {
  const db = new Database(':memory:');
  try {
    seed(db);
    db.exec(`
      INSERT INTO payments VALUES
        ('PAY-1','A','2027-01',150000,'LUNAS','previous',1),
        ('PAY-2','A','2027-01',50000,'BELUM_LUNAS','previous',2);
    `);
    const existing = db.prepare("SELECT * FROM payments WHERE student_id = 'A' ORDER BY id");
    const before = existing.all();
    assert.deepEqual(generateMonthlySpp(db, input, actor), summary(1, 1, 1));
    assert.deepEqual(generateMonthlySpp(db, { ...input, amount: 160000 }, actor), summary(0, 2, 2));
    assert.deepEqual(existing.all(), before);
  } finally { db.close(); }
});

test('failed insert rolls back every new row and no active roster returns null', () => {
  const db = new Database(':memory:');
  try {
    seed(db);
    db.exec("CREATE TRIGGER fixture_fail BEFORE INSERT ON payments WHEN NEW.student_id = 'B' BEGIN SELECT RAISE(ABORT, 'fixture rejection'); END");
    assert.throws(() => generateMonthlySpp(db, input, actor), /fixture rejection/);
    assert.deepEqual(db.prepare('SELECT * FROM payments').all(), []);
    db.exec("UPDATE students SET status='TIDAK_AKTIF'");
    assert.equal(generateMonthlySpp(db, input, actor), null);
  } finally { db.close(); }
});

test('concurrent writers using separate SQLite connections add only one batch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bqa-spp-fixture-'));
  try {
    const path = join(dir, 'fictional.sqlite');
    const db = new Database(path);
    try {
      db.pragma('journal_mode = WAL');
      seed(db);
      const helperUrl = new URL('./finance-spp.ts', import.meta.url).href;
      const sqliteUrl = import.meta.resolve('better-sqlite3');
      const source = `
        import { parentPort, workerData } from 'node:worker_threads';
        const { path, input, actor, helperUrl, sqliteUrl, barrier } = workerData;
        const [{ generateMonthlySpp }, { default: Database }] = await Promise.all([import(helperUrl), import(sqliteUrl)]);
        const db = new Database(path, { timeout: 5000 });
        const view = new Int32Array(barrier);
        Atomics.add(view, 0, 1);
        Atomics.notify(view, 0);
        while (Atomics.load(view, 0) < 2) {
          if (Atomics.wait(view, 0, 1, 5000) === 'timed-out') throw new Error('Worker did not start');
        }
        try { parentPort.postMessage(generateMonthlySpp(db, input, actor)); }
        finally { db.close(); }
      `;
      const barrier = new SharedArrayBuffer(4);
      const start = () => new Promise((resolve, reject) => {
        const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(source)), {
          workerData: { path, input, actor, helperUrl, sqliteUrl, barrier },
        });
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', code => { if (code !== 0) reject(new Error('Worker exited: ' + code)); });
      });
      const results = await Promise.all([start(), start()]);
      assert.deepEqual(results.sort((a, b) => Number((a as { generatedCount: number }).generatedCount) - Number((b as { generatedCount: number }).generatedCount)), [summary(0, 2), summary(2, 0)]);
      assert.deepEqual(db.prepare('SELECT student_id, COUNT(*) AS bills FROM payments GROUP BY student_id ORDER BY student_id').all(), [{ student_id: 'A', bills: 1 }, { student_id: 'B', bills: 1 }]);
    } finally { db.close(); }
  } finally { await rm(dir, { recursive: true, force: true }); }
});
