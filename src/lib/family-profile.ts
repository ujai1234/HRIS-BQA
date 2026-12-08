import type Database from 'better-sqlite3';
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { isPortalImage } from './portal-payment';

const contact = {
  phone: ['phone', 50],
  address: ['address', 1000],
} as const;
const privateFields = {
  nik: ['nik', 16],
  kkNumber: ['kk_number', 16],
  job: ['job', 120],
  income: ['income', 120],
  vehicle: ['vehicle', 120],
  homeOwnership: ['home_ownership', 120],
  scholarshipType: ['scholarship_type', 120],
} as const;
const documents = {
  ktp: 'ktp_url',
  kk: 'kk_url',
  beasiswa: 'scholarship_doc_url',
} as const;
type Kind = keyof typeof documents;

const columnProjection = (fields: typeof contact | typeof privateFields) =>
  Object.entries(fields).map(([key, [column]]) => `${column} AS ${key}`).join(', ');
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const supportedKind = (kind: unknown): kind is Kind =>
  typeof kind === 'string' && Object.hasOwn(documents, kind);

// Use only the signed Portal user id and an actual TU-created relation; never a
// browser-supplied family id. Fail closed if one account has ambiguous profiles.
export function verifiedFamilyId(db: Database.Database, userId: string) {
  const ids = db.prepare('SELECT id FROM parents WHERE user_id = ? LIMIT 2').all(userId) as { id: string }[];
  if (ids.length !== 1) return null;
  const id = ids[0].id;
  const linked = db.prepare(`SELECT 1 FROM student_parents sp JOIN students s ON s.id = sp.student_id
    WHERE sp.parent_id = ? LIMIT 1`).get(id);
  return linked ? id : null;
}

type Patch = { fields: Map<string, string | null> };
function parsePatch(raw: unknown, section: 'contact' | 'private'): Patch | null {
  const input = record(raw);
  if (!input) return null;
  const allowed = section === 'contact' ? contact : privateFields;
  const fields = new Map<string, string | null>();
  for (const [key, value] of Object.entries(input)) {
    if (key === 'documents' && section === 'private') {
      const docChanges = record(value);
      if (!docChanges) return null;
      for (const [kind, data] of Object.entries(docChanges)) {
        if (!supportedKind(kind)) return null;
        if (data === null) fields.set(documents[kind], null);
        else if (isPortalImage(data)) fields.set(documents[kind], data);
        else return null;
      }
      continue;
    }
    if (!Object.hasOwn(allowed, key) || typeof value !== 'string') return null;
    const [column, maxLength] = (allowed as Record<string, readonly [string, number]>)[key];
    const normalized = value.trim();
    if (normalized.length > maxLength ||
        (normalized && (key === 'nik' || key === 'kkNumber') && !/^\d{16}$/.test(normalized))) return null;
    fields.set(column, normalized || null);
  }
  return fields.size > 0 ? { fields } : null;
}

export function familyProfileRouter(db: Database.Database, requireGuardian: RequestHandler, trustedOrigin: (origin?: string) => boolean) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  router.use((req, res, next) => {
    const origin = req.get('origin');
    if ((origin && !trustedOrigin(origin)) || (req.method !== 'GET' && req.method !== 'HEAD' && !trustedOrigin(origin))) {
      return res.status(403).json({ error: 'Buka pengaturan dari Portal Wali.' });
    }
    if (req.method === 'PUT' && !req.is('application/json')) {
      return res.status(415).json({ error: 'Format data tidak didukung.' });
    }
    next();
  });
  router.use(requireGuardian);
  router.use((req, res, next) => {
    const userId = (req as typeof req & { authenticatedUserId?: string }).authenticatedUserId;
    const id = userId && verifiedFamilyId(db, userId);
    if (!id) return res.status(403).json({ error: 'Profil tersedia setelah relasi santri diverifikasi TU.' });
    res.locals.familyId = id;
    next();
  });

  router.get('/', (_req, res) => {
    const data = db.prepare(`SELECT ${columnProjection(contact)} FROM parents WHERE id = ?`).get(res.locals.familyId);
    res.json({ data });
  });

  router.get('/private', (_req, res) => {
    const statusColumns = Object.entries(documents)
      .map(([key, col]) => `CASE WHEN length(${col}) > 0 THEN 1 ELSE 0 END AS ${key}`).join(', ');
    const data = db.prepare(`SELECT ${columnProjection(privateFields)}, ${statusColumns} FROM parents WHERE id = ?`).get(res.locals.familyId) as
      Record<string, string | number | null>;
    const documentState = Object.fromEntries(Object.keys(documents).map(key => [key, data[key] === 1]));
    for (const key of Object.keys(documents)) delete data[key];
    res.json({ data: { ...data, documents: documentState } });
  });

  router.get('/documents/:kind', (req, res) => {
    const { kind } = req.params;
    if (!supportedKind(kind)) return res.status(404).json({ error: 'Jenis dokumen tidak ditemukan.' });
    const row = db.prepare(`SELECT ${documents[kind]} AS value FROM parents WHERE id = ?`).get(res.locals.familyId) as { value: unknown };
    if (!isPortalImage(row?.value)) return res.status(404).json({ error: 'Pratinjau dokumen tidak tersedia.' });
    res.json({ data: row.value });
  });

  const save = (section: 'contact' | 'private'): RequestHandler => (req, res) => {
    const patch = parsePatch(req.body, section);
    if (!patch) return res.status(400).json({ error: 'Periksa kembali data profil dan lampiran.' });
    const id = res.locals.familyId;
    const columns = [...patch.fields.keys()].map(col => `${col} = ?`);
    db.prepare(`UPDATE parents SET ${columns.join(', ')} WHERE id = ?`).run(...patch.fields.values(), id);
    res.json({ success: true });
  };
  router.put('/', save('contact'));
  router.put('/private', save('private'));

  // SQLite errors can contain statements or stored values. Never return them to a browser.
  const onError: import('express').ErrorRequestHandler = (_error, _req, res, _next) => {
    res.status(500).json({ error: 'Profil tidak dapat diproses saat ini.' });
  };
  router.use(onError);
  return router;
}
