import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { isPortalImage } from './portal-payment';

import {
  familyContact as contact, familyPrivate as privateFields, familyDocuments as documents,
  validFamilyDocumentKind as supportedKind, type FamilyVault,
} from './family-vault';

export const FAMILY_DOCUMENT_AUDIT_CATEGORY = 'FAMILY_DOCUMENT';
type DocumentAudit = (actorId: string, actorRole: 'ADMIN' | 'WALI', familyId: string, kind: string) => void;

export function familyDocumentAudit(db: Database.Database): DocumentAudit {
  const write = db.prepare(`INSERT INTO audit_logs
    (id, user_id, user_name, user_role, action, category, details, severity, timestamp)
    VALUES (?, ?, '', ?, 'FAMILY_DOCUMENT_OPEN', ?, ?, 'INFO', ?)`);
  return (actorId, actorRole, familyId, kind) => {
    if (!actorId || !familyId || !supportedKind(kind)) throw new Error('Audit identity incomplete');
    write.run(randomUUID(), actorId, actorRole, FAMILY_DOCUMENT_AUDIT_CATEGORY,
      JSON.stringify({ familyId, kind }), new Date().toISOString());
  };
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
export function exactGuardianProfile(db: Database.Database, userId: string) {
  const rows = db.prepare('SELECT id, portal_link_nis AS portalLinkNis FROM parents WHERE user_id = ? LIMIT 2')
    .all(userId) as { id: string; portalLinkNis: string | null }[];
  if (rows.length > 1) throw new Error('Profil wali tidak unik.');
  return rows[0] ?? null;
}

// Use only the signed Portal user id and an actual TU-created relation.
export function verifiedFamilyId(db: Database.Database, userId: string) {
  let parent;
  try { parent = exactGuardianProfile(db, userId); } catch { return null; }
  if (!parent) return null;
  const linked = db.prepare(`SELECT 1 FROM student_parents sp JOIN students s ON s.id = sp.student_id
    WHERE sp.parent_id = ? LIMIT 1`).get(parent.id);
  return linked ? parent.id : null;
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

export function familyProfileRouter(db: Database.Database, vault: FamilyVault, requireGuardian: RequestHandler, trustedOrigin: (origin?: string) => boolean) {
  const recordDocument = familyDocumentAudit(db);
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
    res.locals.guardianId = userId;
    next();
  });

  router.get('/', (_req, res) => {
    res.json({ data: vault.read(res.locals.familyId, 'contact') });
  });

  router.get('/private', (_req, res) => {
    res.json({ data: vault.read(res.locals.familyId, 'private') });
  });

  router.get('/documents/:kind', (req, res) => {
    const { kind } = req.params;
    if (!supportedKind(kind)) return res.status(404).json({ error: 'Jenis dokumen tidak ditemukan.' });
    const value = vault.readDocument(res.locals.familyId, kind);
    if (!isPortalImage(value)) return res.status(404).json({ error: 'Pratinjau dokumen tidak tersedia.' });
    recordDocument(res.locals.guardianId, 'WALI', res.locals.familyId, kind);
    res.json({ data: value });
  });

  const save = (section: 'contact' | 'private'): RequestHandler => (req, res) => {
    const patch = parsePatch(req.body, section);
    if (!patch) return res.status(400).json({ error: 'Periksa kembali data profil dan lampiran.' });
    if (!vault.save(res.locals.familyId, patch.fields)) return res.status(404).json({ error: 'Profil tidak tersedia.' });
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

export function adminFamilyProfileRouter(db: Database.Database, vault: FamilyVault, staffId: (req: import('express').Request) => string | undefined) {
  const recordDocument = familyDocumentAudit(db);
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  router.get('/:id', (req, res) => {
    const data = vault.read(req.params.id, 'admin');
    if (!data) return res.status(404).json({ error: 'Wali tidak ditemukan.' });
    res.json({ data });
  });
  router.get('/:id/documents/:kind', (req, res) => {
    if (!supportedKind(req.params.kind)) return res.status(404).json({ error: 'Jenis dokumen tidak ditemukan.' });
    const data = vault.readDocument(req.params.id, req.params.kind);
    if (!isPortalImage(data)) return res.status(404).json({ error: 'Pratinjau dokumen tidak tersedia.' });
    const actor = staffId(req);
    if (!actor) return res.status(403).json({ error: 'Identitas petugas tidak tersedia.' });
    recordDocument(actor, 'ADMIN', req.params.id, req.params.kind);
    res.json({ data });
  });
  router.put('/:id', (req, res) => {
    if (!req.is('application/json')) return res.status(415).json({ error: 'Format data tidak didukung.' });
    const input = record(req.body);
    if (!input) return res.status(400).json({ error: 'Data profil tidak valid.' });
    const contactData: Record<string, unknown> = Object.create(null);
    const privateData: Record<string, unknown> = Object.create(null);
    for (const [key, value] of Object.entries(input)) {
      if (Object.hasOwn(contact, key)) contactData[key] = value;
      else privateData[key] = value;
    }
    const contactPatch = Object.keys(contactData).length ? parsePatch(contactData, 'contact') : { fields: new Map() };
    const privatePatch = Object.keys(privateData).length ? parsePatch(privateData, 'private') : { fields: new Map() };
    if (!contactPatch || !privatePatch || (!contactPatch.fields.size && !privatePatch.fields.size)) {
      return res.status(400).json({ error: 'Data profil atau lampiran tidak valid.' });
    }
    if (!vault.save(req.params.id, new Map([...contactPatch.fields, ...privatePatch.fields]))) {
      return res.status(404).json({ error: 'Wali tidak ditemukan.' });
    }
    res.json({ success: true });
  });
  const onError: import('express').ErrorRequestHandler = (_error, _req, res, _next) => {
    res.status(500).json({ error: 'Profil tidak dapat diproses saat ini.' });
  };
  router.use(onError);
  return router;
}
