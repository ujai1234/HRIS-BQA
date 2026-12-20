import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePayrollMonth, parsePayrollPeriod, payrollScope, staffLoginEmail, teacherDirectoryRecord } from './payroll-access';
import { linkTahfidzPayroll, parseTahfidzPayroll, readTahfidzPayroll } from './tahfidz-payroll-client';

const actor = { id: 'T-OWN', unit: 'SMP', role: 'GURU' };
const staff = (id: string, name: string, username: string | null) => ({ id, name, username, nip: '001', position: 'Guru', unit: 'SMP',
  role: 'GURU', isActive: true, baseSalary: 1234, hourlyRate: 40000, dailyTransport: 10000, password: 'unused-legacy-fixture' });

test('payroll period is strict and defaults to WIB across calendar years', () => {
  assert.equal(parsePayrollPeriod({}, new Date('2026-12-31T17:00:00Z'))?.period, 'Januari 2027');
  assert.equal(parsePayrollPeriod({ period: ' DESEMBER 2026 ' })?.prefix, '2026-12');
  assert.equal(parsePayrollPeriod({ bulan: '01', tahun: '2027' })?.prefix, '2027-01');
  for (const query of [{ period: 'Januari 2027 00' }, { bulan: '13', tahun: '2027' },
    { bulan: ['01'], tahun: '2027' }, { bulan: '1.5', tahun: '2027' }, { bulan: '1' },
    { bulan: '1', tahun: '2027', period: 'Januari 2027' }]) {
    assert.equal(parsePayrollPeriod(query), null);
  }
});

test('payroll scope comes from session actor; directory does not return other salaries', () => {
  assert.deepEqual(payrollScope(actor, {}), { status: 200, teacherId: actor.id });
  assert.equal(payrollScope(actor, { teacherId: 'T-OTHER' }).status, 403);
  assert.equal(payrollScope({ ...actor, role: 'KEPALA_SMP' }, { teacherId: 'T-OTHER' }).status, 403);
  assert.deepEqual(payrollScope({ ...actor, role: 'KEUANGAN' }, { unitFilter: 'MA', teacherId: 'T-OTHER' }),
    { status: 200, unit: 'MA', teacherId: 'T-OTHER' });
  const other = staff('T-OTHER', 'Pegawai Lain Fiktif', 'lain@example.invalid');
  assert.equal('baseSalary' in teacherDirectoryRecord(other, actor), false);
  assert.equal('username' in teacherDirectoryRecord(other, actor), false);
  assert.equal('password' in teacherDirectoryRecord(other, { ...actor, role: 'ADMIN' }), false);
  assert.equal('baseSalary' in teacherDirectoryRecord({ ...other, id: actor.id }, actor), true);
});

test('login alias resolves a unique active match without guessing a real email', () => {
  const rows = [staff(actor.id, 'Guru Fiktif', 'alias@example.invalid')];
  assert.equal(staffLoginEmail('001@bqa.local', rows), 'alias@example.invalid');
  assert.equal(staffLoginEmail('alias@bqa.local', rows), 'alias@example.invalid');
  assert.equal(staffLoginEmail('alias@different.invalid', rows), 'alias@different.invalid');
  assert.equal(staffLoginEmail('001@bqa.local', [...rows, staff('T-OTHER', 'Pegawai Lain', 'lain@example.invalid')]), '001@bqa.local');
});

const period = parsePayrollMonth('12', '2026')!;
const payload = { period: period.period, apiStatus: 'connected', totalUstadz: 1, totalJP: 2, totalSubuhJP: 2, totalMaghribJP: 0, totalHonor: 60000,
  generatedDate: '2026-12-20T07:00:00.000Z', hidden: 'discarded', items: [{ period: period.period,
    teacherName: 'Ustadz Fiktif', teacherUsername: 'ustadz-fiktif', teacherId: 'ignored-upstream', halqah: 'Halqah Fiktif',
    totalSubuhHadir: 2, totalMaghribHadir: 0, totalSubuhIzin: 0, totalMaghribIzin: 0, totalSubuhSakit: 0,
    totalMaghribSakit: 0, totalJP: 2, ratePerJP: 20000, totalHonor: 60000, presentDates: ['2026-12-03', '2026-12-07'] }] };

test('Tahfidz maps uniquely and preserves mixed-rate historical honor without copying unknown fields', async () => {
  const request: typeof fetch = async (url, init) => {
    assert.equal(String(url), 'https://payroll.example.invalid/api/payroll?bulan=12&tahun=2026');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.cache, 'no-store');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + 'a'.repeat(64));
    return Response.json(payload);
  };
  const parsed = await readTahfidzPayroll(period, {
    NODE_ENV: 'production', TAHFIDZ_API_URL: 'https://payroll.example.invalid/api/', TAHFIDZ_PAYROLL_SHARED_KEY: 'a'.repeat(64),
  }, request);
  assert.equal('hidden' in parsed, false);
  assert.equal(parsed.items[0].teacherId, undefined);
  assert.equal(parsed.items[0].totalHonor, 60000);
  const roster = [staff(actor.id, 'Ust Fiktif', 'ustadz-fiktif')];
  assert.equal(linkTahfidzPayroll(parsed, roster).items[0].teacherId, actor.id);
  assert.equal(linkTahfidzPayroll(parsed, [...roster, staff('T-OTHER', 'Lain', 'USTADZ-FIKTIF')]).items[0].teacherId, undefined);
  assert.throws(() => parseTahfidzPayroll({ ...payload, totalHonor: 999 }, period));
  assert.throws(() => parseTahfidzPayroll(payload, parsePayrollMonth('01', '2027')!));
});

test('Tahfidz integration refuses missing or shared key and cleartext production configuration', async () => {
  const request: typeof fetch = async () => { assert.fail('No network request is allowed with invalid config'); };
  const key = 'a'.repeat(64);
  for (const config of [{}, { TAHFIDZ_PAYROLL_SHARED_KEY: key, TAHFIDZ_PORTAL_SHARED_KEY: key.toUpperCase() },
    { NODE_ENV: 'production', TAHFIDZ_PAYROLL_SHARED_KEY: key, TAHFIDZ_API_URL: 'http://127.0.0.1:8888' }]) {
    await assert.rejects(readTahfidzPayroll(period, config, request), err => err instanceof Error && err.name !== 'AssertionError');
  }
});
