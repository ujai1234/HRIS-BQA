import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { readGuardianTahfidz } from './guardian-tahfidz-client';
const key = randomBytes(32).toString('hex');
const identity = { nis: '0012', name: 'Santri Fiktif', gender: 'L' };
const sample = { data: { source: 'tahfidz', asOf: '2026-12-06', juzCompleted: 0, lastTasmi: null,
  weeklyTrend: ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30'].map(weekStart => ({weekStart, evaluations: 0, tasmi: 0})),
  evaluations: [{ id: 'record-one', date: '2026-12-06', session: 'Subuh', status: 'Tuntas', juzCompleted: 0, notes: 'never forward' }],
} };
test('proxy minta satu santri dengan NIS tetap berbentuk teks dan tidak meneruskan catatan pribadi', async () => {
  const request: typeof fetch = async (url, init) => {
    assert.equal(String(url), 'https://tahfidz.example.invalid/api/integrations/guardian/student-summary');
    assert.deepEqual(JSON.parse(String(init?.body)), identity);
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + key);
    assert.equal(init?.redirect, 'error');
    return Response.json(sample);
  };
  const result = await readGuardianTahfidz(identity, { TAHFIDZ_PORTAL_SHARED_KEY: key,
    TAHFIDZ_PORTAL_API_URL: 'https://tahfidz.example.invalid' }, request);
  assert.equal(result.status, 200);
  if (result.status !== 200) throw Error('Expected success');
  assert.equal(result.data.juzCompleted, null);
  assert.equal(result.data.evaluations[0].juzCompleted, null);
  assert.ok(!('notes' in result.data.evaluations[0]));
});
test('tanpa kunci atau tanpa HTTPS di produksi tidak meneruskan identitas', async () => {
  const request: typeof fetch = async () => { throw Error('Must not call network'); };
  assert.equal((await readGuardianTahfidz(identity, {}, request)).status, 503);
  assert.equal((await readGuardianTahfidz(identity, { TAHFIDZ_PORTAL_SHARED_KEY: key, NODE_ENV:'production',
    TAHFIDZ_PORTAL_API_URL: 'http://127.0.0.1:4000' }, request)).status, 503);
});
test('NIS tidak cocok, API gagal, dan respons rusak tidak disamarkan sebagai data kosong', async () => {
  const config = { TAHFIDZ_PORTAL_SHARED_KEY: key };
  assert.equal((await readGuardianTahfidz(identity, config, async () => Response.json({}, {status:409}))).status, 409);
  assert.equal((await readGuardianTahfidz(identity, config, async () => Response.json({}, {status:502}))).status, 503);
  assert.equal((await readGuardianTahfidz(identity, config, async () => Response.json({data:{}}))).status, 503);
});
