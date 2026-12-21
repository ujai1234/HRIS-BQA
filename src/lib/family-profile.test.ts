import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import express from 'express';
import { familyVault } from './family-vault';
import { adminFamilyProfileRouter, familyProfileRouter, verifiedFamilyId } from './family-profile';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jttkAAAAASUVORK5CYII=';
const uri = 'https://portal.example.test';
function fixture(path = ':memory:') {
  const db = new Database(path);
  db.exec(`
    CREATE TABLE parents(id TEXT PRIMARY KEY, user_id TEXT, portal_link_nis TEXT, phone TEXT, address TEXT,
      nik TEXT, kk_number TEXT, job TEXT, income TEXT, vehicle TEXT, home_ownership TEXT,
      scholarship_type TEXT, ktp_url TEXT, kk_url TEXT, scholarship_doc_url TEXT);
    CREATE TABLE audit_logs(id TEXT PRIMARY KEY, user_id TEXT, user_name TEXT, user_role TEXT,
      action TEXT, category TEXT, details TEXT, severity TEXT, timestamp TEXT);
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
  const vault = familyVault(db, Buffer.alloc(32, 11).toString('base64'));
  app.use('/api/portal/family-profile', familyProfileRouter(db, vault, (req, res, next) => {
    const signedFixtureIdentity = req.get('x-fixture-user');
    if (!signedFixtureIdentity) return res.sendStatus(401);
    (req as any).authenticatedUserId = signedFixtureIdentity;
    next();
  }, origin => origin === uri));
  app.use('/api/admin/parents', (req, res, next) => {
    if (req.get('x-fixture-role') !== 'ADMIN') return res.sendStatus(403);
    next();
  }, adminFamilyProfileRouter(db, vault, () => 'fixture-staff'));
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
    const original = db.prepare("SELECT address, nik, ktp_url FROM parents WHERE id = 'profile-a'").get() as Record<string, Buffer>;
    for (const item of Object.values(original)) assert(Buffer.isBuffer(item));
    assert.equal(vault.read('profile-a', 'contact')?.address, 'Alamat contoh A');
    assert.equal(vault.read('profile-a', 'private')?.nik, '0123456789012345');
    assert.equal(vault.readDocument('profile-a', 'ktp'), image);
    const adminPath = new URL('/api/admin/parents/profile-a', base).href;
    const adminHeaders = { 'x-fixture-role': 'ADMIN' };
    assert.equal((await fetch(adminPath, { headers: { 'x-fixture-role': 'WALI' } })).status, 403);
    const adminResponse = await fetch(adminPath, { headers: adminHeaders });
    assert.equal(adminResponse.headers.get('cache-control'), 'private, no-store');
    const payload = await adminResponse.json();
    assert.equal(payload.data.address, 'Alamat contoh A');
    assert.equal(payload.data.documents.ktp, true);
    assert(!JSON.stringify(payload).includes('base64'));
    assert.deepEqual(await (await fetch(adminPath + '/documents/ktp', { headers: adminHeaders })).json(), { data: image });
    const events = db.prepare('SELECT user_id, user_name, user_role, action, category, details FROM audit_logs ORDER BY rowid').all();
    assert.deepEqual(events, [
      {user_id:'wali-a', user_name:'', user_role:'WALI', action:'FAMILY_DOCUMENT_OPEN', category:'FAMILY_DOCUMENT', details:'{"familyId":"profile-a","kind":"ktp"}'},
      {user_id:'fixture-staff', user_name:'', user_role:'ADMIN', action:'FAMILY_DOCUMENT_OPEN', category:'FAMILY_DOCUMENT', details:'{"familyId":"profile-a","kind":"ktp"}'},
    ]);
    db.exec('DROP TABLE audit_logs');
    const unavailable = await call('/documents/ktp', 'wali-a');
    assert.equal(unavailable.status, 500);
    assert(!JSON.stringify(await unavailable.json()).includes('base64'));
    assert.equal((await fetch(adminPath, {
      method: 'PUT', headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job: 'Pekerjaan baru' }),
    })).status, 200);
    assert.equal(vault.read('profile-a', 'private')?.job, 'Pekerjaan baru');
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

test('vault encrypts legacy values exactly once and refuses mismatched or absent key on restart', () => {
  const db = fixture();
  const key = Buffer.alloc(32, 3).toString('base64');
  try {
    const migrated = familyVault(db, key);
    assert.equal(migrated.read('profile-a', 'private')?.nik, '0123456789012345');
    assert.equal(migrated.read('profile-b', 'private')?.kkNumber, '8765432109876543');
    assert.equal(migrated.readDocument('profile-a', 'ktp'), image);
    const row = () => db.prepare("SELECT nik, ktp_url FROM parents WHERE id = 'profile-a'").get();
    const migratedRow = row() as Record<string, Buffer>;
    assert(Buffer.isBuffer(migratedRow.nik) && Buffer.isBuffer(migratedRow.ktp_url));
    assert.equal(migratedRow.nik.includes('0123456789012345'), false);
    assert.equal(migratedRow.ktp_url.includes(image), false);
    assert.deepEqual(familyVault(db, key).read('profile-b', 'contact'), migrated.read('profile-b', 'contact'));
    assert.deepEqual(row(), migratedRow);
    assert.throws(() => familyVault(db), /Kunci profil/);
    assert.throws(() => familyVault(db, Buffer.alloc(32, 4).toString('base64')), /Kunci profil/);
    assert.throws(() => db.prepare("UPDATE parents SET nik = ? WHERE id = ?").run('1234567890123456', 'profile-a'), /family data must be encrypted/);
    assert.deepEqual(row(), migratedRow);
  } finally { db.close(); }
});

test('unexpected legacy values roll back migration and preserve original records', () => {
  const db = fixture();
  try {
    const invalidLegacy = Buffer.from([0xef]);
    db.prepare("UPDATE parents SET nik = ? WHERE id = 'profile-b'").run(invalidLegacy);
    assert.throws(() => familyVault(db, Buffer.alloc(32, 3).toString('base64')), /peninjauan/);
    assert.deepEqual(db.prepare("SELECT nik FROM parents ORDER BY id").all(), [
      { nik: '0123456789012345' }, { nik: invalidLegacy }, { nik: null }
    ]);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'family_vault_state'").get(), undefined);
  } finally { db.close(); }
});


test('post-write encrypted backup restores profiles and documents with the matching key', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'hris-family-restore-'));
  const databasePath = join(temp, 'live-fixture.sqlite');
  const backupPath = join(temp, 'restored-fixture.sqlite');
  const key = randomBytes(32).toString('base64');
  const profile = 'profile-a';
  const nik = '0012345678901234';
  const db = fixture(databasePath);
  try {
    db.pragma('journal_mode = WAL');
    const vault = familyVault(db, key);
    assert(vault.save(profile, new Map([['nik', nik]])));
    await db.backup(backupPath);
    const restored = new Database(backupPath, { fileMustExist: true });
    try {
      assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
      const stored = () => restored.prepare('SELECT nik FROM parents WHERE id = ?').pluck().get(profile);
      const original = stored();
      assert(Buffer.isBuffer(original));
      assert.throws(() => familyVault(restored), /Kunci profil/);
      assert.throws(() => familyVault(restored, randomBytes(32).toString('base64')), /Kunci profil/);
      assert.deepEqual(stored(), original);
      const recovered = familyVault(restored, key);
      assert.equal(recovered.read(profile, 'private')?.nik, nik);
      assert.equal(recovered.readDocument(profile, 'ktp'), image);
    } finally { restored.close(); }
  } finally {
    db.close();
    await rm(temp, { recursive: true, force: true });
  }
});
