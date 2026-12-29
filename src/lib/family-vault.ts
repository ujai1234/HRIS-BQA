import type Database from 'better-sqlite3';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import {
  accessSync,
  constants,
  mkdirSync,
  readFileSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import sharp from 'sharp';

type DB = Database.Database;
export const familyColumns = [
  'phone',
  'address',
  'nik',
  'kk_number',
  'job',
  'income',
  'vehicle',
  'home_ownership',
  'scholarship_type',
  'ktp_url',
  'kk_url',
  'scholarship_doc_url',
];
const prefix = 'bqa:v1:';
const documentColumn = (column: string) => column.endsWith('_url');
export class PrivacyError extends Error {
  constructor(readonly status = 503) {
    super('Profil privat tidak dapat diproses.');
  }
}
export function setupVault(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS family_key_check (id INTEGER PRIMARY KEY CHECK(id=1), token TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS family_audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, family TEXT NOT NULL,
      operation TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch()));
    CREATE TABLE IF NOT EXISTS family_retired (file TEXT PRIMARY KEY);`);
}
export function audit(db: DB, actor: string, family: string, operation: string) {
  db.prepare('INSERT INTO family_audit(actor,family,operation) VALUES(?,?,?)').run(actor, family, operation);
}
function key(column: string) {
  const raw = process.env.PRIVACY_ENCRYPTION_KEY || '';
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length !== 32 || bytes.toString('base64') !== raw) throw new PrivacyError();
  return Buffer.from(
    hkdfSync('sha256', bytes, 'bqa-family-v1', documentColumn(column) ? 'document' : 'field', 32),
  );
}
function seal(id: string, column: string, value: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(column), iv);
  cipher.setAAD(Buffer.from(JSON.stringify([1, id, column])));
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
function open(id: string, column: string, bytes: Buffer) {
  const cipher = createDecipheriv('aes-256-gcm', key(column), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(JSON.stringify([1, id, column])));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
}
function checkKey(db: DB) {
  const row = db.prepare('SELECT token FROM family_key_check WHERE id=1').get() as
    | { token: string }
    | undefined;
  if (row) {
    if (open('', 'check', Buffer.from(row.token, 'base64')).toString() !== 'ready') throw new PrivacyError();
  } else
    db.prepare('INSERT INTO family_key_check VALUES(1,?)').run(
      seal('', 'check', Buffer.from('ready')).toString('base64'),
    );
}
function folder() {
  const path = process.env.PRIVATE_DOCUMENT_PATH || join(dirname(resolve(process.env.DATABASE_URL || 'sqlite.db')), 'private-documents');
  if (
    !isAbsolute(path) ||
    resolve(path) === '/' ||
    resolve(path)
      .split('/')
      .some((x) => ['public', 'dist', 'static'].includes(x))
  )
    throw new PrivacyError();
  mkdirSync(path, { recursive: true, mode: 0o700 });
  if (realpathSync(path) !== resolve(path)) throw new PrivacyError();
  accessSync(path, constants.R_OK | constants.W_OK | constants.X_OK);
  return path;
}
function location(token: string) {
  if (!/^[0-9a-f-]{36}$/.test(token)) throw new PrivacyError();
  return join(folder(), token + '.bin');
}
function limit() {
  const mb = Number(process.env.PRIVATE_DOCUMENT_MAX_MB ?? 5);
  if (!Number.isInteger(mb) || mb < 1 || mb > 5) throw new PrivacyError();
  return mb * 1024 * 1024;
}
export function uploadReady(db: DB) {
  if ((process.env.PRIVATE_DOCUMENT_UPLOAD_ENABLED ?? 'true') !== 'true') return false;
  try {
    limit();
    folder();
    db.transaction(() => checkKey(db)).immediate();
    return true;
  } catch {
    return false;
  }
}
export function reveal(id: string, column: string, value: string | null) {
  if (!value?.startsWith(prefix)) return value;
  const token = value.slice(prefix.length);
  if (documentColumn(column))
    return 'data:image/jpeg;base64,' + open(id, column, readFileSync(location(token))).toString('base64');
  return open(id, column, Buffer.from(token, 'base64')).toString();
}
async function cleanImage(value: string) {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new PrivacyError(400);
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > limit()) throw new PrivacyError(413);
  try {
    const image = sharp(bytes, { limitInputPixels: 24000000, failOn: 'warning' });
    const meta = await image.metadata();
    if (meta.format !== match[1] || (meta.pages ?? 1) > 1) throw new PrivacyError(400);
    const output = await image
      .rotate()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    if (output.length > 1350000) throw new PrivacyError(413);
    return output;
  } catch (e) {
    throw e instanceof PrivacyError ? e : new PrivacyError(400);
  }
}
export function collectRetired(db: DB) {
  for (const row of db.prepare('SELECT file FROM family_retired LIMIT 50').all() as { file: string }[]) {
    try {
      unlinkSync(location(row.file));
    } catch (e: any) {
      if (e.code !== 'ENOENT') continue;
    }
    db.prepare('DELETE FROM family_retired WHERE file=?').run(row.file);
  }
}
export async function saveFamily(
  db: DB,
  id: string,
  actor: string,
  fields: Map<string, string | null>,
  permitted: () => boolean,
  migration = false,
  dryRun = false,
) {
  key('check');
  const columns = [...fields.keys()];
  if (!columns.length || columns.some((c) => !familyColumns.includes(c))) throw new PrivacyError(400);
  const select = db.prepare('SELECT ' + columns.join(',') + ' FROM parents WHERE id=?');
  const prior = select.get(id) as Record<string, string | null>;
  if (!prior || !permitted()) throw new PrivacyError(403);
  const pending = new Map<string, Buffer>();
  const values = [];
  for (const [column, value] of fields) {
    if (!value) {
      values.push(null);
      continue;
    }
    const doc = documentColumn(column);
    if (doc && !migration && !uploadReady(db)) throw new PrivacyError();
    const plain = doc ? await cleanImage(value) : Buffer.from(value);
    const sealed = seal(id, column, plain);
    if (!open(id, column, sealed).equals(plain)) throw new PrivacyError();
    const token = doc ? randomUUID() : sealed.toString('base64');
    if (doc) pending.set(token, sealed);
    values.push(prefix + token);
  }
  if (dryRun) return;
  const created: string[] = [];
  try {
    db.transaction(() => {
      if (!permitted()) throw new PrivacyError(403);
      if (JSON.stringify(select.get(id)) !== JSON.stringify(prior)) throw new PrivacyError(409);
      checkKey(db);
      for (const [token, bytes] of pending) {
        const file = location(token);
        writeFileSync(file, bytes, { flag: 'wx', mode: 0o600, flush: true });
        created.push(file);
        if (!readFileSync(file).equals(bytes)) throw new PrivacyError();
      }
      for (const column of columns) {
        const old = prior[column];
        if (documentColumn(column) && old?.startsWith(prefix)) {
          reveal(id, column, old);
          db.prepare('INSERT INTO family_retired VALUES(?)').run(old.slice(prefix.length));
        }
      }
      db.prepare('UPDATE parents SET ' + columns.map((c) => c + '=?').join(',') + ' WHERE id=?').run(
        ...values,
        id,
      );
      audit(db, actor, id, (migration ? 'migrate:' : 'update:') + columns.join(','));
    }).immediate();
  } catch (e) {
    for (const file of created) {
      try {
        unlinkSync(file);
      } catch {
        /* unreferenced ciphertext */
      }
    }
    throw e;
  }
  collectRetired(db);
}

export async function migrateFamilies(db: DB, apply = false) {
  key('check');
  folder();
  if (apply) setupVault(db);
  if (
    db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='family_key_check'").get() &&
    db.prepare('SELECT 1 FROM family_key_check WHERE id=1').get()
  )
    checkKey(db);
  const stats = { processed: 0, skipped: 0, failed: 0 };
  const select = db.prepare('SELECT ' + familyColumns.join(',') + ' FROM parents WHERE id=?');
  for (const { id } of db.prepare('SELECT id FROM parents').all() as { id: string }[]) {
    try {
      const row = select.get(id) as Record<string, string | null>;
      const fields = new Map<string, string>();
      for (const [col, value] of Object.entries(row)) {
        if (value?.startsWith(prefix)) reveal(id, col, value);
        else if (value) fields.set(col, value);
      }
      if (!fields.size) {
        stats.skipped++;
        continue;
      }
      await saveFamily(db, id, 'migration', fields, () => true, true, !apply);
      stats.processed++;
    } catch {
      stats.failed++;
    }
  }
  return stats;
}
