import type Database from 'better-sqlite3';

// Better Auth's Node password adapter emits a 16-byte salt and 64-byte
// scrypt digest, encoded as salt:digest. Confirm on adapter upgrades.
const looksLikeCredentialHash = (column: string) => `(
  length(${column}) = 161 AND substr(${column}, 33, 1) = ':'
  AND lower(substr(${column}, 1, 32)) NOT GLOB '*[^0-9a-f]*'
  AND lower(substr(${column}, 34, 128)) NOT GLOB '*[^0-9a-f]*'
)`;

export function protectCredentialStorage(db: InstanceType<typeof Database>) {
  db.pragma('secure_delete = ON');
  return db.transaction(() => {
    // Legacy staff passwords are never used by authentication. Do not
    // reactivate a possibly exposed password by copying it into Better Auth.
    const removedLegacy = db.prepare('UPDATE teachers SET password = NULL WHERE password IS NOT NULL').run().changes;
    const resetRequired = db.prepare(`UPDATE account SET password = NULL WHERE provider_id = 'credential'
      AND password IS NOT NULL AND NOT ${looksLikeCredentialHash('password')}`).run().changes;
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS hris_no_legacy_staff_password_insert
      BEFORE INSERT ON teachers WHEN NEW.password IS NOT NULL
      BEGIN SELECT RAISE(ABORT, 'Gunakan penyimpanan kredensial Better Auth.'); END;
      CREATE TRIGGER IF NOT EXISTS hris_no_legacy_staff_password_update
      BEFORE UPDATE OF password ON teachers WHEN NEW.password IS NOT NULL
      BEGIN SELECT RAISE(ABORT, 'Gunakan penyimpanan kredensial Better Auth.'); END;

      CREATE TRIGGER IF NOT EXISTS hris_account_hash_required_insert
      BEFORE INSERT ON account WHEN NEW.provider_id = 'credential'
        AND NEW.password IS NOT NULL AND NOT ${looksLikeCredentialHash('NEW.password')}
      BEGIN SELECT RAISE(ABORT, 'Kredensial harus disimpan sebagai hash Better Auth.'); END;
      CREATE TRIGGER IF NOT EXISTS hris_account_hash_required_update
      BEFORE UPDATE OF password, provider_id ON account WHEN NEW.provider_id = 'credential'
        AND NEW.password IS NOT NULL AND NOT ${looksLikeCredentialHash('NEW.password')}
      BEGIN SELECT RAISE(ABORT, 'Kredensial harus disimpan sebagai hash Better Auth.'); END;

      CREATE INDEX IF NOT EXISTS hris_account_user_provider ON account(user_id, provider_id);
      CREATE INDEX IF NOT EXISTS hris_session_user_expiry ON session(user_id, expires_at);
      CREATE INDEX IF NOT EXISTS hris_portal_session_user_expiry ON portal_session(user_id, expires_at);
      CREATE INDEX IF NOT EXISTS hris_staff_attendance_date ON attendances(teacher_id, date);
      CREATE INDEX IF NOT EXISTS hris_guardian_student_parent ON student_parents(student_id, parent_id);
    `);
    return { removedLegacy, resetRequired };
  }).immediate();
}
