/** Local test with disposable data; pass the Tahfidz server directory as the only argument. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';

const hris = fileURLToPath(new URL('../', import.meta.url));
const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node scripts/check-payroll-pair.mjs <Tahfidz checkout>/server');
  process.exit(2);
}
const tahfidzServer = resolve(arg);
const dir = await mkdtemp(join(tmpdir(), 'bqa-payroll-pair-'));
const children = [];
const key = () => randomBytes(32).toString('hex');
const serviceKey = key();
const password = key();
const email = 'test-operator@example.invalid';
const fixtureTahfidz = `
  import { createApp } from './src/app.ts';
  import { db } from './src/db/index.ts';
  import { absensiUstadz } from './src/db/schema.ts';
  const date = '2027-01-04';
  db.insert(absensiUstadz).values({
    tanggal: date, sesi: 'Subuh', status: 'Hadir', jam: '05:00', username: 'guru-fixture',
    nama: 'Guru Fiktif', halqah: 'Halqah Fiktif', createdBy: 'fixture', createdAt: date+' 05:00:00'
  }).run();
  createApp().listen(Number(process.env.PORT),'127.0.0.1');
`;
async function port() {
  const s = createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const n = s.address().port;
  await new Promise((ok, fail) => s.close(err => err ? fail(err) : ok()));
  return n;
}
async function started(cwd, args, env, p) {
  const child = spawn(process.execPath, args, { cwd, env: { PATH: process.env.PATH, NODE_ENV: 'test', PORT: String(p), ...env }, stdio: ['ignore','pipe','pipe'] });
  const s = { child, logs: '' };
  children.push(s);
  child.stdout.on('data', x => { s.logs += x; });
  child.stderr.on('data', x => { s.logs += x; });
  const origin = 'http://127.0.0.1:' + p;
  for (let i = 0; i < 300 && child.exitCode == null; i++) {
    try { if ((await fetch(origin + '/api/health', { signal: AbortSignal.timeout(1000) })).ok) return { child, origin }; }
    catch { /* Startup polling. */ }
    await wait(100);
  }
  throw new Error('Fixture failed to start');
}
async function close(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exit = once(child, 'exit');
    child.kill();
    await exit;
  }
}

try {
  const tahfidz = await started(tahfidzServer,
    ['--import', 'tsx', '--input-type=module', '-e', fixtureTahfidz], {
      DB_PATH: join(dir, 'tahfidz.sqlite'), JWT_SECRET: key(), BETTER_AUTH_SECRET: key(),
      TAHFIDZ_PAYROLL_SHARED_KEY: serviceKey,
    }, await port());
  const p = await port();
  const origin = 'http://127.0.0.1:' + p;
  await started(hris, ['build/server.cjs'], {
    HOST: '127.0.0.1', DATABASE_URL: join(dir, 'hris.sqlite'), BETTER_AUTH_SECRET: key(),
    APP_URL: origin, BETTER_AUTH_URL: origin, HRIS_BOOTSTRAP_ADMIN_EMAIL: email,
    HRIS_ADMIN_BOOTSTRAP_PASSWORD: password, TAHFIDZ_API_URL: tahfidz.origin, TAHFIDZ_PAYROLL_SHARED_KEY: serviceKey,
  }, p);
  const auth = await fetch(origin + '/api/auth/sign-in/email', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
  });
  assert.equal(auth.status, 200);
  const cookie = auth.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
  const headers = { Origin: origin, Cookie: cookie };
  const add = await fetch(origin + '/api/teachers', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Guru Fiktif', username: 'guru-fixture', password, unit: 'PESANTREN', role: 'GURU' }) });
  assert.equal(add.status, 200);
  const employee = await add.json();
  const financeEmail = 'fixture-finance@example.invalid';
  const finance = await fetch(origin + '/api/teachers', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bendahara Fiktif', username: financeEmail, password, unit: 'UMUM', role: 'KEUANGAN' }) });
  assert.equal(finance.status, 200);
  async function signInFixture(identity) {
    const session = await fetch(origin + '/api/auth/sign-in/email', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: identity, password }),
    });
    assert.equal(session.status, 200);
    const sessionCookie = session.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
    assert.ok(sessionCookie);
    return { Origin: origin, Cookie: sessionCookie };
  }
  const financeHeaders = await signInFixture(financeEmail);
  const teacherHeaders = await signInFixture('guru-fixture@bqa.local');
  const payroll = (month, viewer = financeHeaders) => fetch(origin + '/api/tahfidz/payroll?tahun=2027&bulan=' + month, { headers: viewer });
  assert.equal((await payroll(1, teacherHeaders)).status, 403);
  const january = await payroll(1);
  assert.equal(january.status, 200);
  const jan = await january.json();
  assert.equal(jan.period, 'Januari 2027');
  assert.equal(jan.totalHonor, 20000);
  assert.equal(jan.items[0].teacherId, employee.id);
  const february = await payroll(2);
  assert.equal(february.status, 200);
  const feb = await february.json();
  assert.equal(feb.totalHonor, 0);
  assert.equal(feb.apiStatus, 'connected');
  await close(tahfidz.child);
  const failed = await payroll(1);
  assert.equal(failed.status, 503);
  assert.equal('totalHonor' in await failed.json(), false);
  console.log('PASS: KEUANGAN matched Rp20.000, valid Rp0, and unavailable status; GURU cannot read aggregate.');
} catch (error) {
  console.error(error);
  for (const s of children) console.error(s.logs.slice(-2000));
  process.exitCode = 1;
} finally {
  for (const s of children.reverse()) await close(s.child);
  await rm(dir, { recursive: true, force: true });
}
