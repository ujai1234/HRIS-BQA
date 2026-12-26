import type { teachers } from '../db/schema';

type Changes = Partial<typeof teachers.$inferInsert>;

export function validTeacherRole(role: unknown) {
  return typeof role === 'string' && [
    'GURU', 'ADMIN', 'KEPALA_SMP', 'KEPALA_MA', 'KEPALA_PESANTREN',
    'KEUANGAN', 'KETUA_SARPRAS', 'STAFF', 'STAFF_DAPUR', 'STAFF_SARPRAS',
  ].includes(role);
}

export function validTeacherPassword(password: unknown) {
  return password == null || password === '' ||
    (typeof password === 'string' && password.trim().length >= 8 && password.trim().length <= 128);
}

export function profileChanges(body: Record<string, unknown>) {
  const { phone, avatarUrl } = body;
  if (typeof phone !== 'string' || phone.length > 50) return null;
  if (avatarUrl !== null && (typeof avatarUrl !== 'string' || avatarUrl.length > 3_000_000 ||
    !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(avatarUrl))) return null;
  return { phone: phone.trim(), avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : null };
}

export function teacherChanges(body: Record<string, unknown>): Changes | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const changes: Changes = {};
  for (const key of ['nip', 'name', 'position', 'unit', 'role', 'phone', 'avatarColor', 'username'] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (typeof value !== 'string') return null;
    const clean = value.trim();
    if (!clean && key !== 'phone' && key !== 'username') return null;
    changes[key] = key === 'username' ? clean.toLowerCase() : clean;
  }
  for (const key of ['baseSalary', 'hourlyRate', 'dailyTransport', 'monthlyTransport', 'monthlyMealAllowance'] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
    changes[key] = value;
  }
  if ('isActive' in body) {
    if (typeof body.isActive !== 'boolean') return null;
    changes.isActive = body.isActive;
  }
  if (changes.unit && !['SMP', 'MA', 'UMUM', 'PESANTREN'].includes(changes.unit)) return null;
  if (changes.role && !validTeacherRole(changes.role)) return null;
  if (!validTeacherPassword(body.password)) return null;
  if (!Object.keys(changes).length && !body.password) return null;
  return { ...changes, password: null };
}
