import { drizzle } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import * as schema from './schema';
import { protectCredentialStorage } from './credential-protection';
import { installScheduleGuards } from '../lib/schedule-db';

export const dbPath = process.env.DATABASE_URL || path.join(process.cwd(), 'sqlite.db');

// Ensure parent folder exists if nested
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true, mode: 0o700 });
}

// Restrict the file before SQLite can create sidecars with inherited permissions.
if (dbPath !== ':memory:' && process.platform !== 'win32') {
  const fd = fs.openSync(dbPath, fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.fchmodSync(fd, 0o600); } finally { fs.closeSync(fd); }
  for (const suffix of ['-wal', '-shm', '-journal']) {
    try {
      const sidecar = fs.openSync(dbPath + suffix, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try { fs.fchmodSync(sidecar, 0o600); } finally { fs.closeSync(sidecar); }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
console.log('Connecting to the configured SQLite database');
export const sqliteDb = new Database(dbPath, { timeout: 10000 });
sqliteDb.pragma('busy_timeout = 10000');
sqliteDb.pragma('foreign_keys = ON');
sqliteDb.pragma('secure_delete = ON');
sqliteDb.pragma('journal_mode = WAL');
sqliteDb.pragma('cache_size = -64000'); // 64MB cache
sqliteDb.pragma('synchronous = NORMAL');
sqliteDb.pragma('temp_store = MEMORY');

// Ensure tables exist on startup
sqliteDb.exec(`
  CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY,
    nip TEXT NOT NULL,
    name TEXT NOT NULL,
    position TEXT NOT NULL,
    unit TEXT NOT NULL,
    base_salary INTEGER NOT NULL,
    hourly_rate INTEGER NOT NULL DEFAULT 40000,
    daily_transport INTEGER NOT NULL DEFAULT 10000,
    role TEXT NOT NULL DEFAULT 'GURU',
    phone TEXT,
    avatar_color TEXT,
    avatar_url TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    username TEXT UNIQUE,
    password TEXT,
    monthly_transport INTEGER DEFAULT 250000,
    monthly_meal_allowance INTEGER DEFAULT 375000
  );

  CREATE TABLE IF NOT EXISTS schedules (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id),
    subject TEXT NOT NULL,
    class_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    day_of_week TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    hours INTEGER NOT NULL,
    room TEXT NOT NULL,
    custom_rate INTEGER
  );

  CREATE TABLE IF NOT EXISTS attendances (
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL REFERENCES schedules(id),
    teacher_id TEXT NOT NULL REFERENCES teachers(id),
    actual_teacher_id TEXT NOT NULL REFERENCES teachers(id),
    is_badal INTEGER NOT NULL DEFAULT 0,
    date TEXT NOT NULL,
    clock_in_time TEXT,
    late_minutes INTEGER NOT NULL DEFAULT 0,
    late_category TEXT NOT NULL DEFAULT 'TEPAT_WAKTU',
    late_penalty INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'BELUM_HADIR',
    notes TEXT
  );

  CREATE TABLE IF NOT EXISTS journals (
    id TEXT PRIMARY KEY,
    attendance_id TEXT NOT NULL REFERENCES attendances(id),
    schedule_id TEXT NOT NULL REFERENCES schedules(id),
    date TEXT NOT NULL,
    teacher_id TEXT NOT NULL REFERENCES teachers(id),
    topic TEXT NOT NULL,
    learning_objectives TEXT,
    class_notes TEXT,
    total_students INTEGER NOT NULL,
    present_count INTEGER NOT NULL,
    sick_count INTEGER NOT NULL,
    permitted_count INTEGER NOT NULL,
    absent_count INTEGER NOT NULL,
    assignment_given TEXT,
    filled_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS journal_attendance_reviews (
    journal_id TEXT PRIMARY KEY REFERENCES journals(id) ON DELETE CASCADE,
    reviewed_at INTEGER NOT NULL,
    reviewer_id TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS badal_assignments (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    schedule_id TEXT NOT NULL REFERENCES schedules(id),
    original_teacher_id TEXT NOT NULL REFERENCES teachers(id),
    badal_teacher_id TEXT,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    notes TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    user_role TEXT NOT NULL,
    action TEXT NOT NULL,
    category TEXT NOT NULL,
    details TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'INFO',
    ip_address TEXT,
    timestamp TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS learning_need_requests (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL REFERENCES teachers(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    admin_comment TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS geofence_settings (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT "Baitul Qur'an Al-Ikhwan",
    latitude REAL NOT NULL DEFAULT -6.589250,
    longitude REAL NOT NULL DEFAULT 106.792880,
    radius_meters INTEGER NOT NULL DEFAULT 150,
    strict_mode INTEGER NOT NULL DEFAULT 1,
    enable_mock_bypass INTEGER NOT NULL DEFAULT 1,
    address_notes TEXT DEFAULT "Jl. KH. Al-Ikhwan No. 09, Gerbang Utama Pesantren",
    updated_at INTEGER NOT NULL,
    updated_by TEXT DEFAULT "Administrator"
  );

  CREATE TABLE IF NOT EXISTS academic_settings (
    id TEXT PRIMARY KEY,
    smp_mode TEXT NOT NULL DEFAULT 'REGULER',
    ma_mode TEXT NOT NULL DEFAULT 'REGULER',
    pesantren_mode TEXT NOT NULL DEFAULT 'REGULER',
    updated_at INTEGER NOT NULL,
    updated_by TEXT DEFAULT "Administrator"
  );

  CREATE TABLE IF NOT EXISTS staff_tasks (
    id TEXT PRIMARY KEY,
    staff_id TEXT NOT NULL REFERENCES teachers(id),
    staff_name TEXT NOT NULL,
    date TEXT NOT NULL,
    category TEXT NOT NULL,
    task_today TEXT NOT NULL,
    task_tomorrow TEXT NOT NULL,
    photo_url TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kitchen_menus (
    staff_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
    staff_name TEXT NOT NULL,
    date TEXT NOT NULL,
    menu_today TEXT NOT NULL,
    menu_tomorrow TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS kitchen_menu_staff_day ON kitchen_menus(staff_id,date);

  CREATE TABLE IF NOT EXISTS staff_expenses (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL REFERENCES teachers(id),
    reporter_name TEXT NOT NULL,
    date TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    receipt_url TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS staff_assignments (
    id TEXT PRIMARY KEY,
    staff_id TEXT NOT NULL REFERENCES teachers(id),
    staff_name TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'NORMAL',
    assigned_by TEXT NOT NULL DEFAULT 'Ketua Sarpras',
    assigned_date TEXT NOT NULL,
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING',
    completion_notes TEXT,
    completed_at TEXT,
    created_at INTEGER NOT NULL
  );

    CREATE TABLE IF NOT EXISTS finance_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS finance_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL REFERENCES finance_categories(id),
    amount INTEGER NOT NULL,
    date TEXT NOT NULL,
    description TEXT,
    reference_type TEXT,
    reference_id TEXT,
    created_at INTEGER NOT NULL
  );

  -- Safe migrations for existing tables
  BEGIN;
  PRAGMA user_version;
  COMMIT;

  -- Better Auth Tables
  CREATE TABLE IF NOT EXISTS user (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    email_verified INTEGER NOT NULL DEFAULT 0,
    image TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    teacher_id TEXT REFERENCES teachers(id)
  );

  CREATE TABLE IF NOT EXISTS session (
    id TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    user_id TEXT NOT NULL REFERENCES user(id)
  );

  CREATE TABLE IF NOT EXISTS portal_session (
    id TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    user_id TEXT NOT NULL REFERENCES user(id)
  );

  CREATE TABLE IF NOT EXISTS account (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES user(id),
    access_token TEXT,
    refresh_token TEXT,
    id_token TEXT,
    access_token_expires_at INTEGER,
    refresh_token_expires_at INTEGER,
    scope TEXT,
    password TEXT,
    issuer TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS verification (
    id TEXT PRIMARY KEY,
    identifier TEXT NOT NULL,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY, nis TEXT NOT NULL UNIQUE, nik TEXT, kk_number TEXT,
    name TEXT NOT NULL, gender TEXT NOT NULL, class_name TEXT NOT NULL,
    class_pesantren TEXT, halqah TEXT, tingkatan INTEGER, jalur TEXT DEFAULT 'Reguler',
    status TEXT NOT NULL DEFAULT 'AKTIF', created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tahfidz_evaluations (
    id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id),
    date TEXT NOT NULL, session TEXT NOT NULL, juz_completed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL, notes TEXT, teacher_name TEXT, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tahfidz_tasmi (
    id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id),
    date TEXT NOT NULL, type TEXT NOT NULL, score INTEGER NOT NULL, predicate TEXT NOT NULL,
    passed INTEGER NOT NULL, examiner_name TEXT, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS parents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    nik TEXT,
    kk_number TEXT,
    phone TEXT,
    address TEXT,
    job TEXT,
    income TEXT,
    vehicle TEXT,
    home_ownership TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS student_parents (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    parent_id TEXT NOT NULL,
    relation TEXT NOT NULL DEFAULT 'AYAH'
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    billing_month TEXT NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'BELUM_LUNAS',
    receipt_url TEXT,
    payment_date TEXT,
    recorded_by TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS student_notes (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    teacher_id TEXT NOT NULL,
    type TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  -- Keep new internal notes out of the legacy table, including if HRIS is rolled back.
  CREATE TABLE IF NOT EXISTS student_contact_notes (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    teacher_id TEXT NOT NULL,
    type TEXT NOT NULL,
    note TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'INTERNAL',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS student_contact_notes_migrations (
    name TEXT PRIMARY KEY
  );

  CREATE TABLE IF NOT EXISTS curriculums (
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    week_number INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL,
    title TEXT NOT NULL,
    deadline TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS student_grades (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    assignment_id TEXT NOT NULL,
    score INTEGER NOT NULL,
    feedback TEXT
  );

  CREATE TABLE IF NOT EXISTS student_attendances (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    journal_id TEXT NOT NULL,
    status TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS student_attendances_student_journal ON student_attendances(student_id, journal_id);

  CREATE TABLE IF NOT EXISTS parent_feedbacks (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    parent_id TEXT NOT NULL,
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'BARU',
    admin_response TEXT,
    created_at INTEGER NOT NULL
  );

  -- Exam Architecture Tables (UTS & UAS)
  CREATE TABLE IF NOT EXISTS exam_events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'UTS',
    unit TEXT NOT NULL DEFAULT 'PESANTREN',
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    default_session_rate INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exam_sessions (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES exam_events(id),
    date TEXT NOT NULL,
    day_of_week TEXT NOT NULL,
    session_name TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 90,
    subject TEXT NOT NULL,
    target_class TEXT NOT NULL,
    room_name TEXT NOT NULL,
    custom_rate INTEGER
  );

  CREATE TABLE IF NOT EXISTS exam_proctors (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES exam_sessions(id),
    teacher_id TEXT NOT NULL REFERENCES teachers(id),
    role TEXT NOT NULL DEFAULT 'PENGAWAS_1',
    status TEXT NOT NULL DEFAULT 'ASSIGNED',
    replacement_teacher_id TEXT REFERENCES teachers(id),
    badal_reason TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exam_reports (
    id TEXT PRIMARY KEY,
    attendance_id TEXT NOT NULL REFERENCES attendances(id),
    session_id TEXT NOT NULL REFERENCES exam_sessions(id),
    proctor_id TEXT REFERENCES exam_proctors(id),
    total_santri INTEGER NOT NULL DEFAULT 0,
    present_count INTEGER NOT NULL DEFAULT 0,
    absent_count INTEGER NOT NULL DEFAULT 0,
    sick_count INTEGER NOT NULL DEFAULT 0,
    permit_count INTEGER NOT NULL DEFAULT 0,
    violation_notes TEXT,
    handover_confirmed INTEGER NOT NULL DEFAULT 1,
    submitted_at INTEGER NOT NULL
  );
`);

try { sqliteDb.exec("ALTER TABLE students ADD COLUMN nik TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE students ADD COLUMN kk_number TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE students ADD COLUMN class_pesantren TEXT;"); } catch(e) {}
try { sqliteDb.exec("UPDATE students SET class_pesantren = class_name WHERE class_pesantren IS NULL OR class_pesantren = '';"); } catch(e) {}


try { sqliteDb.exec("ALTER TABLE teachers ADD COLUMN avatar_color TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE teachers ADD COLUMN avatar_url TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE teachers ADD COLUMN username TEXT UNIQUE;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE teachers ADD COLUMN password TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE teachers ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE teachers ADD COLUMN monthly_transport INTEGER DEFAULT 250000;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE teachers ADD COLUMN monthly_meal_allowance INTEGER DEFAULT 375000;"); } catch(e) {}

try { sqliteDb.exec("ALTER TABLE staff_tasks ADD COLUMN photo_url TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE staff_expenses ADD COLUMN receipt_url TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE user ADD COLUMN teacher_id TEXT REFERENCES teachers(id);"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE account ADD COLUMN password TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE account ADD COLUMN issuer TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE session ADD COLUMN ip_address TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE session ADD COLUMN user_agent TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE schedules ADD COLUMN custom_rate INTEGER;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE schedules ADD COLUMN schedule_type TEXT NOT NULL DEFAULT 'REGULER';"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE attendances ADD COLUMN attendance_type TEXT NOT NULL DEFAULT 'KBM_REGULER';"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE attendances ADD COLUMN exam_session_id TEXT;"); } catch(e) {}
try { sqliteDb.exec("ALTER TABLE attendances ADD COLUMN exam_proctor_id TEXT;"); } catch(e) {}
try {
  sqliteDb.exec("INSERT OR IGNORE INTO academic_settings (id, smp_mode, ma_mode, pesantren_mode, updated_at, updated_by) VALUES ('default_academic', 'REGULER', 'REGULER', 'REGULER', strftime('%s','now')*1000, 'Administrator');");
} catch(e) {}

// Ensure all Better-Auth credential accounts have the required local:credential issuer and account_id
try {
  sqliteDb.exec("UPDATE account SET issuer = 'local:credential' WHERE provider_id = 'credential' AND (issuer IS NULL OR issuer = '');");
  sqliteDb.exec("UPDATE account SET account_id = user_id WHERE provider_id = 'credential' AND (account_id IS NULL OR account_id = '');");
} catch(e) {}

sqliteDb.exec('CREATE TABLE IF NOT EXISTS hris_security_migrations (id TEXT PRIMARY KEY)');
sqliteDb.transaction(() => {
  const migration = 'revoke-exposed-sessions-v1';
  const applied = sqliteDb.prepare('SELECT 1 FROM hris_security_migrations WHERE id = ?').get(migration);
  if (!applied) {
    sqliteDb.prepare('DELETE FROM session').run();
    sqliteDb.prepare('INSERT INTO hris_security_migrations (id) VALUES (?)').run(migration);
  }
}).immediate();

sqliteDb.transaction(() => {
  for (const table of ['attendances', 'journals']) {
    const columns = sqliteDb.pragma('table_info(' + table + ')') as Array<{ name: string }>;
    if (!columns.some(column => column.name === 'recorded_by_teacher_id')) {
      sqliteDb.exec('ALTER TABLE ' + table + ' ADD COLUMN recorded_by_teacher_id TEXT');
    }
  }
  sqliteDb.exec('CREATE INDEX IF NOT EXISTS hris_report_attendances_date ON attendances(date)');
  sqliteDb.exec('CREATE INDEX IF NOT EXISTS hris_report_journals_attendance ON journals(attendance_id, filled_at)');
}).immediate();

// Add missing columns without overwriting or deleting existing profiles.
sqliteDb.transaction(() => {
  for (const [table, definitions] of [
    ['parents', { ktp_url: 'TEXT', kk_url: 'TEXT', scholarship_doc_url: 'TEXT',
      scholarship_type: 'TEXT', portal_link_nis: 'TEXT' }],
    ['students', { halqah: 'TEXT', tingkatan: 'INTEGER', jalur: "TEXT DEFAULT 'Reguler'" }],
  ] as const) {
    const existing = new Set((sqliteDb.pragma('table_info(' + table + ')') as { name: string }[]).map(row => row.name));
    for (const [column, definition] of Object.entries(definitions)) {
      if (!existing.has(column)) sqliteDb.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition);
    }
  }
  sqliteDb.exec('CREATE INDEX IF NOT EXISTS portal_link_parent_student ON student_parents(parent_id, student_id)');
  sqliteDb.exec('CREATE INDEX IF NOT EXISTS portal_parent_user ON parents(user_id)');
})();

sqliteDb.transaction(() => {
  if (!sqliteDb.prepare('SELECT 1 FROM student_contact_notes_migrations WHERE name = ?').get('legacy-notes-v1')) {
    sqliteDb.exec(`INSERT OR IGNORE INTO student_contact_notes (id,student_id,teacher_id,type,note,visibility,created_at)
      SELECT id,student_id,teacher_id,type,note,'INTERNAL',created_at FROM student_notes`);
    sqliteDb.prepare('INSERT INTO student_contact_notes_migrations (name) VALUES (?)').run('legacy-notes-v1');
  }
  sqliteDb.exec('CREATE INDEX IF NOT EXISTS portal_student_contact_notes_visibility ON student_contact_notes(student_id, visibility, created_at DESC)');
}).immediate();

const legacyCredentials = protectCredentialStorage(sqliteDb);
if (legacyCredentials.removedLegacy || legacyCredentials.resetRequired) {
  console.warn(`Credential storage upgraded: removed ${legacyCredentials.removedLegacy} unused legacy values; ${legacyCredentials.resetRequired} credential accounts require a password reset.`);
}
installScheduleGuards(sqliteDb);

export const db = drizzle(sqliteDb, { schema });

