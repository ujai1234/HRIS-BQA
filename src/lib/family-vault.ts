import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';

export const familyContact = {
  phone: ['phone', 50],
  address: ['address', 1000],
} as const;
export const familyPrivate = {
  nik: ['nik', 16],
  kkNumber: ['kk_number', 16],
  job: ['job', 120],
  income: ['income', 120],
  vehicle: ['vehicle', 120],
  homeOwnership: ['home_ownership', 120],
  scholarshipType: ['scholarship_type', 120],
} as const;
export const familyDocuments = {
  ktp: 'ktp_url',
  kk: 'kk_url',
  beasiswa: 'scholarship_doc_url',
} as const;
export type FamilyDocumentKind = keyof typeof familyDocuments;
export const validFamilyDocumentKind = (kind: unknown): kind is FamilyDocumentKind =>
  typeof kind === 'string' && Object.hasOwn(familyDocuments, kind);

const fields = { ...familyContact, ...familyPrivate } as const;
const protectedColumns = [...Object.values(fields).map(([column]) => column), ...Object.values(familyDocuments)];
const mayWrite = new Set<string>(protectedColumns);
const version = 1;
const marker = 'parents-secret-v1';
const checkValue = 'hris-family-vault-ready';
type Stored = string | Buffer | null;

function authenticatedEncryption(key: Buffer) {
  const context = (id: string, column: string) => Buffer.from(JSON.stringify([marker, id, column]), 'utf8');
  return {
    seal(value: string, id: string, column: string) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
      cipher.setAAD(context(id, column));
      const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return Buffer.concat([Buffer.from([version]), nonce, cipher.getAuthTag(), ciphertext]);
    },
    open(record: unknown, id: string, column: string) {
      if (!Buffer.isBuffer(record) || record.length < 29 || record[0] !== version) {
        throw new Error('Format penyimpanan profil tidak dikenali.');
      }
      const decipher = createDecipheriv('aes-256-gcm', key, record.subarray(1, 13), { authTagLength: 16 });
      decipher.setAAD(context(id, column));
      decipher.setAuthTag(record.subarray(13, 29));
      return Buffer.concat([decipher.update(record.subarray(29)), decipher.final()]).toString('utf8');
    },
  };
}

function parseKey(configured: string) {
  const key = Buffer.from(configured, 'base64');
  if (key.length !== 32 || key.toString('base64') !== configured) {
    throw new Error('WALI_PROFILE_ENCRYPTION_KEY harus berformat Base64 dari 32 bita acak.');
  }
  return key;
}

function legacyText(value: unknown) {
  if (typeof value !== 'string' || Buffer.from(value, 'utf8').toString('utf8') !== value) {
    throw new Error('Data profil lama perlu peninjauan sebelum dimigrasi.');
  }
  return value;
}

/**
 * Configuring a dedicated key activates an atomic, opt-in migration of the
 * family fields. Once encrypted, never read them using a plaintext fallback.
 */
export function familyVault(db: Database.Database, configuredKey?: string) {
  const codec = configuredKey ? authenticatedEncryption(parseKey(configuredKey)) : undefined;
  db.transaction(() => {
    db.exec('CREATE TABLE IF NOT EXISTS family_vault_state (id TEXT PRIMARY KEY, key_check BLOB NOT NULL)');
    const state = db.prepare('SELECT key_check AS proof FROM family_vault_state WHERE id = ?').get(marker) as
      { proof: Buffer } | undefined;
    if (state) {
      try {
        if (!codec || codec.open(state.proof, marker, 'key-check') !== checkValue) throw new Error();
      } catch {
        throw new Error('Basis data profil sudah dienkripsi. Kunci profil tidak ada atau tidak sesuai.');
      }
      return;
    }
    if (!codec) return;
    const ids = db.prepare('SELECT id FROM parents ORDER BY id').all() as { id: string }[];
    const select = db.prepare(`SELECT ${protectedColumns.join(', ')} FROM parents WHERE id = ?`);
    const update = db.prepare(`UPDATE parents SET ${protectedColumns.map(column => `${column} = ?`).join(', ')} WHERE id = ?`);
    for (const { id } of ids) {
      const row = select.get(id) as Record<string, unknown>;
      update.run(...protectedColumns.map(column =>
        row[column] === null ? null : codec.seal(legacyText(row[column]), id, column)), id);
    }
    const invalidRow = protectedColumns.map(column =>
      `(NEW.${column} IS NOT NULL AND (typeof(NEW.${column}) <> 'blob'
        OR length(NEW.${column}) < 29 OR substr(NEW.${column}, 1, 1) <> X'01'))`).join(' OR ');
    db.exec(`
      CREATE TRIGGER family_vault_protect_insert BEFORE INSERT ON parents
        WHEN ${invalidRow} BEGIN SELECT RAISE(ABORT, 'family data must be encrypted'); END;
      CREATE TRIGGER family_vault_protect_update BEFORE UPDATE OF id,${protectedColumns.join(', ')} ON parents
        WHEN ${invalidRow} OR NEW.id <> OLD.id
        BEGIN SELECT RAISE(ABORT, 'family data must be encrypted'); END;
    `);
    db.prepare('INSERT INTO family_vault_state (id, key_check) VALUES (?, ?)').run(marker, codec.seal(checkValue, marker, 'key-check'));
  }).immediate();

  function open(value: Stored, id: string, column: string) {
    if (value === null) return null;
    if (codec) return codec.open(value, id, column);
    return legacyText(value);
  }

  type ContactValues = Record<keyof typeof familyContact, string | null>;
  type IdentityValues = Record<keyof typeof familyPrivate, string | null>;
  type PrivateValues = IdentityValues & Partial<ContactValues> & { documents: Record<FamilyDocumentKind, boolean> };
  function read(id: string, section: 'contact'): ContactValues | null;
  function read(id: string, section: 'private' | 'admin'): PrivateValues | null;
  function read(id: string, section: 'contact' | 'private' | 'admin'): ContactValues | PrivateValues | null {
    const selected = section === 'contact' ? familyContact : section === 'private' ? familyPrivate : fields;
    const entries = Object.entries(selected);
    // Report attachment presence without retrieving all documents.
    const status = section === 'contact' ? [] : Object.entries(familyDocuments).map(([kind, column]) =>
      `CASE WHEN ${codec ? `length(${column}) > 29` : `length(${column}) > 0`} THEN 1 ELSE 0 END AS doc_${kind}`);
    const row = db.prepare(`SELECT ${[...entries.map(([, [column]]) => column), ...status].join(', ')} FROM parents WHERE id = ?`)
      .get(id) as Record<string, Stored | number> | undefined;
    if (!row) return null;
    const values = Object.fromEntries(entries.map(([key, [column]]) => [key, open(row[column] as Stored, id, column)]));
    return section === 'contact' ? values as ContactValues : {
      ...(values as IdentityValues & Partial<ContactValues>),
      documents: Object.fromEntries(Object.keys(familyDocuments).map(kind => [kind, row[`doc_${kind}`] === 1])) as Record<FamilyDocumentKind, boolean>,
    };
  }

  function readDocument(id: string, kind: FamilyDocumentKind) {
    const column = familyDocuments[kind];
    const row = db.prepare(`SELECT ${column} AS value FROM parents WHERE id = ?`).get(id) as { value: Stored } | undefined;
    return row ? open(row.value, id, column) : null;
  }

  function save(id: string, changes: ReadonlyMap<string, string | null>) {
    if (!changes.size) return false;
    const keys = [...changes.keys()];
    if (keys.some(key => !mayWrite.has(key))) throw new Error('Data profil tidak valid.');
    return db.prepare(`UPDATE parents SET ${keys.map(key => `${key} = ?`).join(', ')} WHERE id = ?`).run(
      ...keys.map(key => {
        const value = changes.get(key)!;
        return value !== null && codec ? codec.seal(value, id, key) : value;
      }), id).changes === 1;
  }

  return { read, readDocument, save };
}

export type FamilyVault = ReturnType<typeof familyVault>;
