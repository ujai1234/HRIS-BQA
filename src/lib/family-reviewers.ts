import type Database from 'better-sqlite3';

type DB = Database.Database;

export function setupReviewers(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS family_reviewers (
      teacher_id TEXT PRIMARY KEY REFERENCES teachers(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS family_permission_log (
      actor TEXT NOT NULL, target TEXT NOT NULL, enabled INTEGER NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TRIGGER IF NOT EXISTS revoke_family_review AFTER UPDATE OF role,is_active ON teachers
    WHEN NEW.role != 'ADMIN' OR NEW.is_active != 1
    BEGIN DELETE FROM family_reviewers WHERE teacher_id=OLD.id; END;
  `);
}

export function canReview(db: DB, actor: string) {
  return !!db.prepare(`SELECT 1 FROM family_reviewers r JOIN teachers t ON t.id=r.teacher_id
    WHERE t.id=? AND t.role='ADMIN' AND t.is_active=1`).get(actor);
}

export function setReviewer(db: DB, actor: string, target: string, enabled: boolean) {
  return db.transaction(() => {
    const active = db.prepare("SELECT 1 FROM teachers WHERE id=? AND role='ADMIN' AND is_active=1");
    if (!active.get(actor) || !active.get(target) || (actor === target && enabled)) return false;
    const result = enabled
      ? db.prepare('INSERT OR IGNORE INTO family_reviewers VALUES (?)').run(target)
      : db.prepare('DELETE FROM family_reviewers WHERE teacher_id=?').run(target);
    if (result.changes) {
      db.prepare('INSERT INTO family_permission_log(actor,target,enabled) VALUES (?,?,?)')
        .run(actor, target, Number(enabled));
    }
    return true;
  }).immediate();
}
