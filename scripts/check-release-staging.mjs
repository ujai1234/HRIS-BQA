/**
 * Smoke check for approved release code against a new fictional SQLite file.
 * No network calls outside loopback; never supply a production database here.
 * Use: npm run build && node scripts/check-release-staging.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';

const temp = await mkdtemp(join(tmpdir(), 'hris-staging-'));
const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
await new Promise((ok, fail) => probe.close(err => err ? fail(err) : ok()));
const origin = 'http://127.0.0.1:' + port;
const email = 'release-admin@fixture.invalid';
const password = randomBytes(24).toString('base64url');
const child = spawn(process.execPath, ['build/server.cjs'], {
  env: {
    PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1',
    PORT: String(port), DATABASE_URL: join(temp, 'db.sqlite'),
    BETTER_AUTH_URL: origin, APP_URL: origin,
    BETTER_AUTH_SECRET: randomBytes(48).toString('hex'),
    HRIS_BOOTSTRAP_ADMIN_EMAIL: email, HRIS_ADMIN_BOOTSTRAP_PASSWORD: password,
    WALI_PROFILE_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    TAHFIDZ_API_URL: origin + '/not-configured',
    TAHFIDZ_BASE_URL: origin + '/not-configured',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let messages = '';
const log = part => { messages = (messages + part).slice(-8000); };
child.stdout.on('data', log);
child.stderr.on('data', log);
let cookie = '';
async function request(path, method = 'GET', payload, expected = 200) {
  const response = await fetch(origin + path, {
    method,
    headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${data.error ?? data.message ?? ''}`);
  return [data, response.headers];
}
try {
  const ready = await (async () => {
    for (let attempt = 0; attempt < 300 && child.exitCode == null; attempt++) {
      try { if ((await fetch(origin + '/api/health', { signal: AbortSignal.timeout(1000) })).ok) return true; }
      catch { /* Wait for initial migrations and fixtures. */ }
      await pause(100);
    }
    return false;
  })();
  assert.ok(ready, 'HRIS fixture startup');
  const publicFiles = await readdir('dist', { recursive: true });
  assert.ok(!publicFiles.some(file => /(?:^|[\/])server\.cjs(?:\.map)?$/.test(file)),
    'The public frontend build contains no backend bundle or backend source map');
  for (const route of ['/', '/dashboard/admin']) {
    const page = await fetch(origin + route);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /^text\/html/);
    assert.equal(page.headers.get('cache-control'), 'private, no-store');
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.match(page.headers.get('content-security-policy'), /(?:^|; )script-src 'self'(?:;|$)/);
    assert.match(page.headers.get('content-security-policy'), /(?:^|; )frame-ancestors 'none'(?:;|$)/);
    assert.match(await page.text(), /<script src="\/theme-init.js"><\/script>/);
  }
  assert.equal((await fetch(origin + '/theme-init.js')).status, 200);
  assert.equal((await fetch(origin + '/sw.js')).status, 200);
  const [, headers] = await request('/api/auth/sign-in/email', 'POST', { email, password });
  cookie = headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  assert.ok(cookie, 'Authenticated HRIS test fixture');
  const [teachers] = await request('/api/teachers');
  const admin = teachers.find(t => t.role === 'ADMIN');
  assert.ok(admin);
  assert.ok(!('password' in admin));
  const [user] = await request('/api/teachers', 'POST', {
    id: 'fixture-guru', nip: '07001', name: 'Guru Uji', position: 'Guru', unit: 'SMP',
    baseSalary: 0, hourlyRate: 40000, dailyTransport: 0, role: 'GURU',
    username: 'fixture-guru', password,
  });
  await request('/api/teachers/' + user.id, 'PATCH', { monthlyTransport: 0 });
  const [december] = await request('/api/payroll?bulan=12&tahun=2026');
  assert.equal(december.period, 'Desember 2026');
  assert.ok(december.items.some(row => row.teacher.id === user.id));
  assert.ok(december.items.every(row => !('password' in row.teacher)));

  // Dates relative to runtime so the same test can run outside release month.
  const tomorrow = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const schedule = {
    effectiveDate: tomorrow, teacherId: user.id, unit: 'SMP', dayOfWeek: 'Senin',
    subject: 'Mapel Fiktif', className: 'VII-A (SMP)', startTime: '08:00', endTime: '09:00', hours: 1, room: 'Ruang Uji 1', scheduleType: 'REGULER',
  };
  const [created] = await request('/api/schedules', 'POST', schedule);
  assert.ok(created.id);
  await request('/api/schedules', 'POST',
    { ...schedule, startTime: '08:30', endTime: '09:30', subject: 'Mapel Kedua' }, 409);
  const [event] = await request('/api/exam-events', 'POST', {
    title: 'Ujian Fiktif', name: 'Ujian Fiktif', unit: 'SMP', type: 'UAS', examType: 'UAS',
    startDate: tomorrow, endDate: tomorrow, description: 'Data fiktif untuk pengujian',
  });
  const exam = {
    eventId: event.id, date: tomorrow, subject: 'Mapel Ujian Fiktif',
    targetClass: 'VIII-A (SMP)', roomName: 'Ruang Uji 2', startTime: '10:00', endTime: '11:00',
    proctorTeacherIds: [user.id],
  };
  const [session] = await request('/api/exam-sessions', 'POST', exam);
  assert.ok(session.id);
  await request('/api/exam-sessions', 'POST', { ...exam, startTime: '10:30', endTime: '11:30' }, 409);
  const clock = new Date();
  const next = new Date(Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth() + 1, 10)).toISOString().slice(0, 10);
  const prev = new Date(Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth() - 1, 1));
  const pastQuery = '/api/payroll?bulan=' + (prev.getUTCMonth() + 1) + '&tahun=' + prev.getUTCFullYear();
  const [before] = await request(pastQuery);
  const version = { unit: 'SMP', effectiveDate: next, rows: [schedule], confirmation: 'JADWAL_LENGKAP' };
  const [plan] = await request('/api/schedules/semester/preview', 'POST', version);
  assert.ok(plan.token);
  await request('/api/schedules/semester/activate', 'POST', { ...version, token: plan.token });
  const [after] = await request(pastQuery);
  assert.deepEqual(before.items, after.items, 'Past payroll unchanged by the next-semester import');
  const [versions] = await request('/api/schedules?unit=SMP');
  assert.equal(versions.find(row => row.id === created.id).activeUntil, next);
  assert.ok(versions.some(row => row.id !== created.id && row.activeFrom === next));
  await request('/api/teachers/' + user.id + '/deactivate', 'POST', {});
  const [retained] = await request('/api/schedules?unit=SMP');
  assert.equal(retained.length, versions.length, 'Staff access revocation preserves timetable history');
  console.log('LULUS: masuk HRIS, filter payroll, jadwal semester dan riwayat, konflik KBM/ujian, dan nonaktifkan akun.');
} catch (error) {
  console.error('Uji rilis gagal:', error.message);
  console.error(messages);
  process.exitCode = 1;
} finally {
  if (child.exitCode == null) {
    child.kill();
    await once(child, 'exit');
  }
  await rm(temp, { recursive: true, force: true });
}
