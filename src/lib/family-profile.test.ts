import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import express from 'express';
import { familyProfileRouter, verifiedFamilyId } from './family-profile';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jttkAAAAASUVORK5CYII=';
const uri = 'https://portal.example.test';
function fixture() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE parents(id TEXT PRIMARY KEY, user_id TEXT, portal_link_nis TEXT, phone TEXT, address TEXT,
      nik TEXT, kk_number TEXT, job TEXT, income TEXT, vehicle TEXT, home_ownership TEXT,
      scholarship_type TEXT, ktp_url TEXT, kk_url TEXT, scholarship_doc_url TEXT);
    CREATE TABLE students(id TEXT PRIMARY KEY);
    CREATE TABLE student_parents(parent_id TEXT, student_id TEXT);
    INSERT INTO parents (id, user_id, portal_link_nis, phone, address, nik, kk_number, job)
    VALUES
      ('profile-a', 'wali-a', NULL, '08000000001', 'Alamat contoh A', '0123456789012345', '0234567890123456', 'Pekerjaan A'),
      ('profile-b', 'wali-b', NULL, '08000000002', 'Alamat contoh B', '9876543210987654', '8765432109876543', 'Pekerjaan B'),
      ('profile-pending', 'pending-wali', '12345', '08000000003', NULL, NULL, NULL, NULL);
    INSERT INTO students VALUES ('santri-a'), ('santri-b');
    INSERT INTO student_parents VALUES ('profile-a','santri-a'), ('profile-b','santri-b');
  `);
  db.prepare('UPDATE parents SET ktp_url = ? WHERE id = ?').run(image, 'profile-a');
  return db;
}

test('only one exact portal account with an existing TU relation has a family profile', () => {
  const db = fixture();
  try {
    assert.equal(verifiedFamilyId(db, 'wali-a'), 'profile-a');
    assert.equal(verifiedFamilyId(db, 'pending-wali'), null);
    assert.equal(verifiedFamilyId(db, 'profile-a'), null);
    db.prepare("INSERT INTO parents (id, user_id) VALUES ('duplicate','wali-a')").run();
    assert.equal(verifiedFamilyId(db, 'wali-a'), null);
  } finally { db.close(); }
});

test('profile reads are scoped/minimized and saves change only explicitly supplied values', async () => {
  const db = fixture();
  const app = express();
  app.use(express.json());
  app.use('/api/portal/family-profile', familyProfileRouter(db, (req, res, next) => {
    const signedFixtureIdentity = req.get('x-fixture-user');
    if (!signedFixtureIdentity) return res.sendStatus(401);
    (req as any).authenticatedUserId = signedFixtureIdentity;
    next();
  }, origin => origin === uri));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}/api/portal/family-profile`;
  async function call(path: string, userName: string, body?: unknown, origin?: string) {
    return fetch(base + path, { method: body === undefined ? 'GET' : 'PUT', headers: {
      ...(userName ? { 'x-fixture-user': userName } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(origin ? { Origin: origin } : {}),
    }, body: body === undefined ? undefined : JSON.stringify(body) });
  }

  try {
    assert.equal((await call('', '')).status, 401);
    assert.equal((await call('/private', 'pending-wali')).status, 403);
    const contact = await call('?parentId=profile-b', 'wali-a');
    assert.equal(contact.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await contact.json(), { data: {phone: '08000000001', address: 'Alamat contoh A'} });
    const detailsRes = await call('/private', 'wali-a');
    assert.equal(detailsRes.headers.get('cache-control'), 'private, no-store');
    const {data: details} = await detailsRes.json();
    assert.equal(details.nik, '0123456789012345');
    assert.deepEqual(details.documents, { ktp: true, kk: false, beasiswa: false });
    assert(!JSON.stringify(details).includes('base64'));
    assert.equal((await call('/documents/ktp', 'wali-b')).status, 404);
    assert.deepEqual(await (await call('/documents/ktp', 'wali-a')).json(), { data: image });

    assert.equal((await call('', 'wali-a', { phone: '08000000004' }, uri)).status, 200);
    const original = db.prepare("SELECT address, nik, ktp_url FROM parents WHERE id = 'profile-a'").get();
    assert.deepEqual(original, { address: 'Alamat contoh A', nik: '0123456789012345', ktp_url: image });
    assert.equal((await call('', 'wali-a', { phone: '1' })).status, 403);
    assert.equal((await call('', 'wali-a', { phone: '1' }, 'https://other.example.test')).status, 403);
    assert.equal((await call('/private', 'wali-a', { nik: '123' }, uri)).status, 400);
    assert.equal((await call('/private', 'wali-a', { portalLinkNis: 'altered' }, uri)).status, 400);
    assert.equal((await call('/private', 'wali-a', { documents: { ktp: 'https://example.test/image.png' } }, uri)).status, 400);
    assert.equal((await call('/private', 'wali-a', { documents: { kk: null } }, uri)).status, 200);
    assert.equal((await call('/private', 'wali-a', { documents: { ktp: null } }, uri)).status, 200);
    assert.equal((await call('/documents/ktp', 'wali-a')).status, 404);

    db.prepare("DELETE FROM student_parents WHERE parent_id = 'profile-a'").run();
    assert.equal((await call('', 'wali-a')).status, 403);
    assert.equal((await call('/private', 'wali-a', { nik: '0123456789012345' }, uri)).status, 403);
    assert.equal((await call('/private', 'wali-b')).status, 200);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    db.close();
  }
});
