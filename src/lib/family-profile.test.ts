import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { migrateFamilies, saveFamily, reveal, setupVault } from './family-vault';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import express from 'express';
import { familyProfileRouter, remainingAccess, verifiedFamilyId } from './family-profile';

test('privacy window counts from login for staff and guardians', () => {
  assert.equal(remainingAccess(100, 100), 300000);
  assert.equal(remainingAccess(100, 300099), 1);
  assert.equal(remainingAccess(100, 300100), 0);
  assert.equal(remainingAccess(100, 99), 0);
  assert.equal(remainingAccess(NaN), 0);
});

const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jttkAAAAASUVORK5CYII=';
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
  } finally {
    db.close();
  }
});

test('profile reads are scoped/minimized and saves change only explicitly supplied values', async () => {
  const db = fixture();
  const app = express();
  app.use(express.json());
  app.use(
    '/api/portal/family-profile',
    familyProfileRouter(
      db,
      (req, res, next) => {
        const signedFixtureIdentity = req.get('x-fixture-user');
        if (!signedFixtureIdentity) return res.sendStatus(401);
        res.locals.loginTime = req.query.stale ? 1 : Date.now();
        (req as any).authenticatedUserId = signedFixtureIdentity;
        next();
      },
      (origin) => origin === uri,
    ),
  );
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}/api/portal/family-profile`;
  async function call(path: string, userName: string, body?: unknown, origin?: string) {
    return fetch(base + path, {
      method: body === undefined ? 'GET' : 'PUT',
      headers: {
        ...(userName ? { 'x-fixture-user': userName } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(origin ? { Origin: origin } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  try {
    process.env.PRIVACY_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    process.env.PRIVATE_DOCUMENT_UPLOAD_ENABLED = 'false';
    assert.equal((await call('', '')).status, 401);
    assert.equal((await call('/private?stale=1', 'wali-a')).status, 428);
    assert.equal((await call('/state?stale=1', 'wali-a')).status, 200);
    assert.equal((await call('/private', 'wali-a', { documents: { ktp: image } }, uri)).status, 503);
    assert.equal((await call('/private', 'wali-a', { documents: { beasiswa: image } }, uri)).status, 503);
    assert.equal((await call('/private', 'pending-wali')).status, 403);
    const contact = await call('?parentId=profile-b', 'wali-a');
    assert.equal(contact.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await contact.json(), { data: { phone: '08000000001', address: 'Alamat contoh A' } });
    const detailsRes = await call('/private', 'wali-a');
    assert.equal(detailsRes.headers.get('cache-control'), 'private, no-store');
    const { data: details } = await detailsRes.json();
    assert.equal(details.nik, '0123456789012345');
    assert.deepEqual(details.documents, { ktp: true, kk: false, beasiswa: false });
    assert(!JSON.stringify(details).includes('base64'));
    assert.equal((await call('/documents/ktp', 'wali-b')).status, 404);
    assert.deepEqual(await (await call('/documents/ktp', 'wali-a')).json(), { data: image });

    assert.equal((await call('', 'wali-a', { phone: '08000000004' }, uri)).status, 200);
    assert.equal((await (await call('', 'wali-a')).json()).data.phone, '08000000004');
    assert.notEqual(
      (db.prepare("SELECT phone FROM parents WHERE id='profile-a'").get() as any).phone,
      '08000000004',
    );
    const original = db.prepare("SELECT address, nik, ktp_url FROM parents WHERE id = 'profile-a'").get();
    assert.deepEqual(original, { address: 'Alamat contoh A', nik: '0123456789012345', ktp_url: image });
    assert.equal((await call('', 'wali-a', { phone: '1' })).status, 403);
    assert.equal((await call('', 'wali-a', { phone: '1' }, 'https://other.example.test')).status, 403);
    assert.equal((await call('/private', 'wali-a', { nik: '123' }, uri)).status, 400);
    assert.equal((await call('/private', 'wali-a', { portalLinkNis: 'altered' }, uri)).status, 400);
    assert.equal(
      (await call('/private', 'wali-a', { documents: { ktp: 'https://example.test/image.png' } }, uri))
        .status,
      400,
    );
    assert.equal((await call('/private', 'wali-a', { documents: { kk: null } }, uri)).status, 200);
    assert.equal((await call('/private', 'wali-a', { documents: { ktp: null } }, uri)).status, 200);
    assert.equal((await call('/documents/ktp', 'wali-a')).status, 404);

    db.prepare("DELETE FROM student_parents WHERE parent_id = 'profile-a'").run();
    assert.equal((await call('', 'wali-a')).status, 403);
    assert.equal((await call('/private', 'wali-a', { nik: '0123456789012345' }, uri)).status, 403);
    assert.equal((await call('/private', 'wali-b')).status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});

test('family migration, encrypted replacement, permissions and key continuity', async () => {
  const db = fixture();
  const dir = mkdtempSync(join(tmpdir(), 'family-test-'));
  const key = randomBytes(32).toString('base64');
  process.env.PRIVACY_ENCRYPTION_KEY = key;
  process.env.PRIVATE_DOCUMENT_PATH = dir;
  process.env.PRIVATE_DOCUMENT_UPLOAD_ENABLED = 'true';
  const id = 'profile-a';
  const select = () =>
    db.prepare('SELECT phone,ktp_url FROM parents WHERE id=?').get(id) as { phone: string; ktp_url: string };
  try {
    setupVault(db);
    const photo = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'red' } })
      .withMetadata()
      .png()
      .toBuffer();
    const url = 'data:image/png;base64,' + photo.toString('base64');
    db.prepare('UPDATE parents SET ktp_url=? WHERE id=?').run(url, id);
    const prior = select();
    assert.equal((await migrateFamilies(db)).failed, 0);
    assert.deepEqual(select(), prior);
    assert.equal(readdirSync(dir).length, 0);
    assert.equal((await migrateFamilies(db, true)).failed, 0);
    assert.equal((await migrateFamilies(db, true)).processed, 0);
    const stored = select();
    assert.notEqual(stored.phone, prior.phone);
    assert.equal(reveal(id, 'phone', stored.phone), prior.phone);
    assert.throws(() => reveal('profile-b', 'phone', stored.phone));
    assert.throws(() => reveal(id, 'address', stored.phone));
    const jpeg = Buffer.from(reveal(id, 'ktp_url', stored.ktp_url)!.split(',')[1], 'base64');
    assert.equal((await sharp(jpeg).metadata()).exif, undefined);
    assert.equal(readFileSync(join(dir, readdirSync(dir)[0])).includes(jpeg), false);
    const save = (value: string | null, allow = true) =>
      saveFamily(db, id, 'wali-a', new Map([['ktp_url', value]]), () => allow);
    await assert.rejects(save('data:image/png;base64,AAAA'));
    await assert.rejects(save(url, false));
    process.env.PRIVACY_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    await assert.rejects(save(null));
    assert.deepEqual(select(), stored);
    process.env.PRIVACY_ENCRYPTION_KEY = key;
    await save(url);
    assert.equal(readdirSync(dir).length, 1);
    await save(null);
    assert.equal(readdirSync(dir).length, 0);
    assert.equal(select().ktp_url, null);
    delete process.env.PRIVACY_ENCRYPTION_KEY;
    await assert.rejects(save(url));
  } finally {
    db.close();
    rmSync(dir, { force: true, recursive: true });
  }
});
