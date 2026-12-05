import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { fetchTahfidzPayrollApi, mapTahfidzItems, payrollPeriod } from './tahfidz-payroll';

test('period validation and unambiguous payroll mapping', () => {
  assert.equal(payrollPeriod('12', '2026')?.toString(), 'bulan=12&tahun=2026');
  assert.equal(payrollPeriod('13', '2026'), null);
  const teacher = { id: 'fixture-id', username: 'fixture-new', name: 'Fiktif' };
  const row = { teacherUsername: 'fixture-old', teacherName: 'Fiktif', totalHonor: 20_000, paidSessions: 1, presentDates: ['2026-12-07'], ratePerJP: 20_000 };
  const result = mapTahfidzItems([row, { ...row, teacherUsername: 'fixture-new', totalHonor: 40_000, ratePerJP: 40_000 }], [teacher]);
  assert.equal(result.length, 1);
  assert.equal(result[0].totalHonor, 60_000);
  assert.equal(result[0].paidSessions, 2);
  assert.equal(result[0].ratePerJP, null);
  const ambiguous = mapTahfidzItems([row], [teacher, { ...teacher, id: 'other', username: 'other' }]);
  assert.equal(ambiguous[0].teacherId, undefined);
});

test('server-only key is sent to the Tahfidz service and failures are surfaced', async t => {
  const key = randomBytes(32).toString('hex');
  const server = createServer((req, res) => {
    if (req.headers['x-api-key'] !== key) return res.writeHead(401).end();
    if (req.url === '/api/payroll/status') return res.end(JSON.stringify({ status: 'ok' }));
    if (req.url === '/api/payroll?bulan=12&tahun=2026') {
      return res.end(JSON.stringify({ items: [], apiStatus: 'connected' }));
    }
    res.writeHead(400).end();
  }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => server.once('listening', resolve).once('error', reject));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const config = { TAHFIDZ_PAYROLL_API_KEY: key, TAHFIDZ_API_URL: 'http://127.0.0.1:' + (server.address() as AddressInfo).port };
  assert.equal((await fetchTahfidzPayrollApi('status', undefined, config)).status, 'ok');
  assert.deepEqual((await fetchTahfidzPayrollApi('payroll', payrollPeriod('12', '2026')!, config)).items, []);
  await assert.rejects(fetchTahfidzPayrollApi('status', undefined, { ...config, TAHFIDZ_PAYROLL_API_KEY: '' }));
  await assert.rejects(fetchTahfidzPayrollApi('status', undefined, { ...config, TAHFIDZ_PAYROLL_API_KEY: randomBytes(32).toString('hex') }));
});
