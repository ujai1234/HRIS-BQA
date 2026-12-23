import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { test } from 'node:test';
import { hashPassword } from 'better-auth/crypto';

test('real HRIS app grants the payroll scopes with fictional staff sessions', { timeout: 30_000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hris-payroll-fixture-'));
  const database = join(dir, 'data.sqlite');
  process.env.DATABASE_URL = database;
  const { sqliteDb } = await import('../db/index');
  const now = Math.floor(Date.now() / 1000);
  const password = 'fixture-only-' + randomUUID();
  const hash = await hashPassword(password);
  for (const [id, role, nip] of [['ADMIN', 'ADMIN', '001'], ['SELF', 'GURU', '002'],
    ['OTHER', 'GURU', '003'], ['FINANCE', 'KEUANGAN', '004']]) {
    const email = id.toLowerCase() + '@example.invalid';
    sqliteDb.prepare(`INSERT INTO teachers(id,nip,name,position,unit,base_salary,role,username,is_active)
      VALUES(?,?,?,'Guru','SMP',?,?,?,1)`).run(id, nip, 'Fiktif ' + id, 1000 + Number(nip), role, email);
    sqliteDb.prepare(`INSERT INTO user(id,name,email,email_verified,teacher_id,created_at,updated_at)
      VALUES(?,?,?,0,?,?,?)`).run('U-' + id, 'Fiktif ' + id, email, id, now, now);
    sqliteDb.prepare(`INSERT INTO account(id,account_id,provider_id,user_id,password,issuer,created_at,updated_at)
      VALUES(?,?,'credential',?,?,'local:credential',?,?)`).run('A-' + id, 'U-' + id, 'U-' + id, hash, now, now);
  }
  sqliteDb.close();

  const candidate = createServer();
  candidate.listen(0, '127.0.0.1');
  await new Promise<void>((ok, fail) => candidate.once('listening', ok).once('error', fail));
  const port = (candidate.address() as AddressInfo).port;
  await new Promise<void>((ok, fail) => candidate.close(err => err ? fail(err) : ok()));
  const origin = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: { PATH: process.env.PATH, NODE_ENV: 'production', PORT: String(port), DATABASE_URL: database,
      APP_URL: origin, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: randomBytes(32).toString('hex') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (part) => { logs += part; });
  child.stderr.on('data', (part) => { logs += part; });
  t.after(async () => {
    if (child.exitCode === null) {
      const closed = new Promise(resolve => child.once('close', resolve));
      child.kill();
      await closed;
    }
    rmSync(dir, { recursive: true, force: true });
  });
  let ready = false;
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    try { ready = (await fetch(origin + '/api/health')).ok; } catch {}
    if (ready) break;
    await wait(125);
  }
  assert.ok(ready, logs);

  async function login(email: string) {
    const res = await fetch(origin + '/api/auth/sign-in/email', { method: 'POST',
      headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ email, password }) });
    assert.equal(res.status, 200, 'Expected authorized staff credential login');
    return res.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  }
  const admin = await login('admin@example.invalid');
  const employee = await login('self@example.invalid');
  const finance = await login('finance@example.invalid');
  const request = (path: string, cookie: string) => fetch(origin + path, { headers: { cookie } });
  const main = '/api/payroll?bulan=12&tahun=2026';
  const publicDirectory = await request('/api/teachers', '');
  assert.equal(publicDirectory.status, 200);
  assert.ok((await publicDirectory.json() as any[]).every(row => !('baseSalary' in row)));
  assert.equal((await request(main, '')).status, 401);
  assert.equal((await request(main + '&teacherId=OTHER', employee)).status, 403);
  const mine = await request(main, employee);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get('cache-control'), 'private, no-store');
  const data = await mine.json() as any;
  assert.equal(data.period, 'Desember 2026');
  assert.deepEqual(data.items.map((row: any) => row.teacher.id), ['SELF']);
  assert.equal('password' in data.items[0].teacher, false);
  assert.equal('phone' in data.items[0].teacher, false);
  const all = await request(main, admin);
  assert.equal(all.status, 200);
  assert.equal((await all.json() as any).items.length, 4);
  const otherSlip = await request('/api/payroll?period=Januari%202027&teacherId=OTHER', finance);
  assert.equal(otherSlip.status, 200);
  const offered = await otherSlip.json() as any;
  assert.equal(offered.period, 'Januari 2027');
  assert.deepEqual(offered.items.map((row: any) => row.teacher.id), ['OTHER']);
  assert.equal((await request('/api/audit-logs', employee)).status, 403);
  assert.equal((await request('/api/audit-logs', admin)).status, 200);
  const directory = await request('/api/teachers', employee);
  const staff = await directory.json() as any[];
  assert.equal('baseSalary' in staff.find(row => row.id === 'OTHER'), false);
  assert.equal('baseSalary' in staff.find(row => row.id === 'SELF'), true);
});
