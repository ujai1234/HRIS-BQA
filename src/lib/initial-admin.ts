import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { hashPassword } from 'better-auth/crypto';

type Result = 'disabled' | 'invalid' | 'existing' | 'created';

/** Initialize a fresh installation only; never reset, relink, or promote an existing account. */
export async function initializeAdmin(
  db: Database, config = process.env,
): Promise<Result> {
  const email = config.HRIS_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() || '';
  const password = config.HRIS_ADMIN_BOOTSTRAP_PASSWORD || '';
  if (!email) return 'disabled';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      password.length < 16 || password.length > 128 || password !== password.trim()) return 'invalid';

  const hasAccounts = () => !!db.prepare('SELECT 1 FROM teachers LIMIT 1').get()
    || !!db.prepare('SELECT 1 FROM user LIMIT 1').get();
  if (hasAccounts()) return 'existing';
  const passwordHash = await hashPassword(password);

  return db.transaction((): Result => {
    if (hasAccounts()) return 'existing';
    const teacher = randomUUID();
    const user = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    db.prepare(`INSERT INTO teachers
      (id, nip, name, position, unit, base_salary, role, is_active, username)
      VALUES (?, ?, ?, 'Administrator Sistem', 'UMUM', 0, 'ADMIN', 1, ?)`)
      .run(teacher, teacher, 'Administrator Sistem', email);
    db.prepare(`INSERT INTO user
      (id, name, email, email_verified, teacher_id, created_at, updated_at)
      VALUES (?, ?, ?, 0, ?, ?, ?)`)
      .run(user, 'Administrator Sistem', email, teacher, now, now);
    db.prepare(`INSERT INTO account
      (id, account_id, provider_id, user_id, password, issuer, created_at, updated_at)
      VALUES (?, ?, 'credential', ?, ?, 'local:credential', ?, ?)`)
      .run(randomUUID(), user, user, passwordHash, now, now);
    return 'created';
  }).immediate();
}
