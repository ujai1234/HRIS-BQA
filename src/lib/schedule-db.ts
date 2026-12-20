import type Database from 'better-sqlite3';

const academicUnits = "('SMP','MA','PESANTREN')";
const knownRoom = (room: string) => `upper(trim(${room})) NOT IN ('','-','—','BELUM DITENTUKAN')`;
const norm = (text: string) => `upper(trim(${text}))`;
const minutes = (time: string) => `(CAST(substr(${time},1,instr(${time},':')-1) AS INTEGER)*60 + CAST(substr(${time},instr(${time},':')+1,2) AS INTEGER))`;
const overlaps = (old: string, fresh: string) => `${minutes(old + '.start_time')} < ${minutes(fresh + '.end_time')} AND ${minutes(fresh + '.start_time')} < ${minutes(old + '.end_time')}`;
const validDate = (s: string) => `(${s} GLOB '20[0-9][0-9]-[0-1][0-9]-[0-3][0-9]' AND date(${s}, '+0 days') IS ${s})`;
const validClock = (s: string) => `(${s} GLOB '[0-2][0-9]:[0-5][0-9]' AND ${s} < '24:00')`;
const twoClocks = (t: string) => `${validClock(t+'.start_time')} AND ${validClock(t+'.end_time')} AND ${t}.start_time < ${t}.end_time`;
const day = (s: string) => `(CASE WHEN ${norm(s)} IN ('MINGGU','AHAD') THEN 'AHAD' ELSE ${norm(s)} END)`;
const dayNumber = (s: string) => `CASE ${day(s)} WHEN 'AHAD' THEN 0 WHEN 'SENIN' THEN 1 WHEN 'SELASA' THEN 2 WHEN 'RABU' THEN 3 WHEN 'KAMIS' THEN 4 WHEN 'JUMAT' THEN 5 WHEN 'SABTU' THEN 6 END`;

function recurringTriggers(action: 'INSERT' | 'UPDATE') {
  const operation = action === 'INSERT' ? action : 'UPDATE OF teacher_id, class_name, room, start_time, end_time, day_of_week, unit, schedule_type, active_from, active_until';
  // Permit only narrowing the old validity period. This lets admins retire legacy
  // conflicting rows forward without updating/rejecting historical collisions.
  const narrowing = action === 'INSERT' ? '' : `
    AND NOT (NEW.teacher_id IS OLD.teacher_id AND NEW.class_name IS OLD.class_name
      AND NEW.room IS OLD.room AND NEW.start_time IS OLD.start_time AND NEW.end_time IS OLD.end_time
      AND NEW.day_of_week IS OLD.day_of_week AND NEW.unit IS OLD.unit AND NEW.schedule_type IS OLD.schedule_type
      AND NEW.active_from IS OLD.active_from AND NEW.active_until IS NOT NULL
      AND (OLD.active_until IS NULL OR NEW.active_until <= OLD.active_until))`;
  return `
    CREATE TRIGGER IF NOT EXISTS hris_schedule_validity_${action.toLowerCase()}_v1
    BEFORE ${operation} ON schedules
    WHEN NEW.unit IN ${academicUnits} AND (
      (NEW.active_from IS NOT NULL AND NOT ${validDate('NEW.active_from')}) OR
      (NEW.active_until IS NOT NULL AND NOT ${validDate('NEW.active_until')}) OR
      (NEW.active_from IS NOT NULL AND NEW.active_until IS NOT NULL AND NEW.active_from >= NEW.active_until)
    ) BEGIN SELECT RAISE(ABORT, 'HRIS_SCHEDULE_INVALID_PERIOD'); END;

    CREATE TRIGGER IF NOT EXISTS hris_schedule_collision_${action.toLowerCase()}_v1
    BEFORE ${operation} ON schedules
    WHEN NEW.unit IN ${academicUnits} ${narrowing}
    BEGIN
      SELECT RAISE(ABORT, 'HRIS_SCHEDULE_INVALID_TIME') WHERE NOT (${twoClocks('NEW')}) OR ${dayNumber('NEW.day_of_week')} IS NULL;
      SELECT RAISE(ABORT, 'HRIS_SCHEDULE_CONFLICT')
      WHERE EXISTS (SELECT 1 FROM schedules s WHERE s.id <> NEW.id AND s.unit IN ${academicUnits}
        AND ${day('s.day_of_week')} = ${day('NEW.day_of_week')}
        AND (s.unit <> NEW.unit OR COALESCE(s.schedule_type,'REGULER') = COALESCE(NEW.schedule_type,'REGULER'))
        AND ${overlaps('s','NEW')}
        AND (s.active_from IS NULL OR NEW.active_until IS NULL OR s.active_from < NEW.active_until)
        AND (NEW.active_from IS NULL OR s.active_until IS NULL OR NEW.active_from < s.active_until)
        AND (s.teacher_id = NEW.teacher_id OR (s.unit = NEW.unit AND ${norm('s.class_name')} = ${norm('NEW.class_name')})
          OR (${knownRoom('NEW.room')} AND ${norm('s.room')} = ${norm('NEW.room')})));
      SELECT RAISE(ABORT, 'HRIS_EXAM_KBM_CONFLICT') WHERE EXISTS (
        SELECT 1 FROM exam_sessions es JOIN exam_events ee ON ee.id=es.event_id
        WHERE ee.unit <> NEW.unit AND ${dayNumber('NEW.day_of_week')} = CAST(strftime('%w',es.date) AS INTEGER)
        AND (NEW.active_from IS NULL OR NEW.active_from <= es.date) AND (NEW.active_until IS NULL OR es.date < NEW.active_until)
        AND ${overlaps('es','NEW')}
        AND ((${knownRoom('NEW.room')} AND ${norm('es.room_name')} = ${norm('NEW.room')})
          OR EXISTS (SELECT 1 FROM exam_proctors p WHERE p.session_id=es.id AND COALESCE(p.replacement_teacher_id,p.teacher_id)=NEW.teacher_id)));

    END;
  `;
}

function examTriggers(action: 'INSERT' | 'UPDATE') {
  const operation = action === 'INSERT' ? action : 'UPDATE OF event_id, date, start_time, end_time, target_class, room_name';
  return `
    CREATE TRIGGER IF NOT EXISTS hris_exam_collision_${action.toLowerCase()}_v1
    BEFORE ${operation} ON exam_sessions BEGIN
      SELECT RAISE(ABORT, 'HRIS_EXAM_INVALID_SESSION') WHERE NOT (${validDate('NEW.date')} AND ${twoClocks('NEW')})
        OR NOT EXISTS(SELECT 1 FROM exam_events e WHERE e.id = NEW.event_id AND NEW.date BETWEEN e.start_date AND e.end_date);
      SELECT RAISE(ABORT, 'HRIS_EXAM_CONFLICT')
      WHERE EXISTS (SELECT 1 FROM exam_sessions s JOIN exam_events e ON e.id=s.event_id
        JOIN exam_events n ON n.id=NEW.event_id
        WHERE s.id <> NEW.id AND s.date = NEW.date AND ${overlaps('s','NEW')}
        AND ((e.unit = n.unit AND ${norm('NEW.target_class')} NOT IN ('','-','—') AND ${norm('s.target_class')} = ${norm('NEW.target_class')})
          OR (${knownRoom('NEW.room_name')} AND ${norm('s.room_name')} = ${norm('NEW.room_name')})));
      SELECT RAISE(ABORT, 'HRIS_EXAM_KBM_CONFLICT') WHERE EXISTS (
        SELECT 1 FROM schedules s JOIN exam_events e ON e.id=NEW.event_id
        WHERE s.unit IN ${academicUnits} AND s.unit <> e.unit
        AND ${dayNumber('s.day_of_week')} = CAST(strftime('%w',NEW.date) AS INTEGER)
        AND (s.active_from IS NULL OR s.active_from <= NEW.date) AND (s.active_until IS NULL OR NEW.date < s.active_until)
        AND ${overlaps('s','NEW')}
        AND ((${knownRoom('NEW.room_name')} AND ${norm('NEW.room_name')} = ${norm('s.room')})
          OR EXISTS (SELECT 1 FROM exam_proctors p WHERE p.session_id=NEW.id AND COALESCE(p.replacement_teacher_id,p.teacher_id)=s.teacher_id)));
      SELECT RAISE(ABORT, 'HRIS_EXAM_PROCTOR_CONFLICT')
      WHERE EXISTS (SELECT 1 FROM exam_proctors n JOIN exam_proctors p ON p.session_id <> n.session_id
        JOIN exam_sessions s ON s.id=p.session_id
        WHERE n.session_id=NEW.id AND s.date=NEW.date AND ${overlaps('s','NEW')}
        AND COALESCE(p.replacement_teacher_id,p.teacher_id)=COALESCE(n.replacement_teacher_id,n.teacher_id));
    END;

    CREATE TRIGGER IF NOT EXISTS hris_exam_proctor_collision_${action.toLowerCase()}_v1
    BEFORE ${action === 'UPDATE' ? 'UPDATE OF session_id, teacher_id, replacement_teacher_id' : action} ON exam_proctors BEGIN
      SELECT RAISE(ABORT, 'HRIS_EXAM_INVALID_PROCTOR')
      WHERE NOT EXISTS(SELECT 1 FROM teachers WHERE id=COALESCE(NEW.replacement_teacher_id,NEW.teacher_id) AND is_active=1 AND role <> 'STAFF');
      SELECT RAISE(ABORT, 'HRIS_EXAM_PROCTOR_CONFLICT')
      WHERE EXISTS (SELECT 1 FROM exam_sessions n JOIN exam_sessions s ON s.date=n.date AND ${overlaps('s','n')}
        JOIN exam_proctors p ON p.session_id=s.id WHERE n.id=NEW.session_id AND p.id <> NEW.id
        AND COALESCE(p.replacement_teacher_id,p.teacher_id)=COALESCE(NEW.replacement_teacher_id,NEW.teacher_id));
      SELECT RAISE(ABORT, 'HRIS_EXAM_KBM_CONFLICT') WHERE EXISTS (
        SELECT 1 FROM exam_sessions n JOIN exam_events e ON e.id=n.event_id JOIN schedules s ON s.unit<>e.unit
        WHERE n.id=NEW.session_id AND s.unit IN ${academicUnits}
        AND s.teacher_id=COALESCE(NEW.replacement_teacher_id,NEW.teacher_id)
        AND ${dayNumber('s.day_of_week')} = CAST(strftime('%w',n.date) AS INTEGER)
        AND (s.active_from IS NULL OR s.active_from <= n.date) AND (s.active_until IS NULL OR n.date < s.active_until)
        AND ${overlaps('s','n')});
    END;
  `;
}

export function installScheduleGuards(sqlite: Database.Database) {
  sqlite.transaction(() => {
    const columns = new Set((sqlite.pragma('table_info(schedules)') as { name: string }[]).map(c => c.name));
    if (!columns.has('active_from')) sqlite.exec('ALTER TABLE schedules ADD COLUMN active_from TEXT');
    if (!columns.has('active_until')) sqlite.exec('ALTER TABLE schedules ADD COLUMN active_until TEXT');
    sqlite.exec(`
      CREATE INDEX IF NOT EXISTS hris_schedules_unit_period ON schedules(unit, schedule_type, active_from, active_until);
      CREATE INDEX IF NOT EXISTS hris_schedules_weekday ON schedules(day_of_week, start_time, end_time);
      CREATE INDEX IF NOT EXISTS hris_schedules_norm_weekday ON schedules(${day('day_of_week')});
      CREATE INDEX IF NOT EXISTS hris_exams_date_time ON exam_sessions(date, start_time, end_time);
      CREATE INDEX IF NOT EXISTS hris_exams_event ON exam_sessions(event_id, date);
      CREATE INDEX IF NOT EXISTS hris_exam_proctors_session ON exam_proctors(session_id);
      CREATE INDEX IF NOT EXISTS hris_schedule_attendance_ref ON attendances(schedule_id, date);
      CREATE INDEX IF NOT EXISTS hris_schedule_journal_ref ON journals(schedule_id, date);
      CREATE INDEX IF NOT EXISTS hris_schedule_badal_ref ON badal_assignments(schedule_id, date);
      CREATE TRIGGER IF NOT EXISTS hris_schedule_history_fields_v1
      BEFORE UPDATE OF teacher_id,subject,class_name,unit,day_of_week,start_time,end_time,hours,room,custom_rate,schedule_type,active_from ON schedules
      WHEN OLD.unit IN ${academicUnits}
        AND (NEW.teacher_id IS NOT OLD.teacher_id OR NEW.subject IS NOT OLD.subject OR NEW.class_name IS NOT OLD.class_name
          OR NEW.unit IS NOT OLD.unit OR NEW.day_of_week IS NOT OLD.day_of_week OR NEW.start_time IS NOT OLD.start_time
          OR NEW.end_time IS NOT OLD.end_time OR NEW.hours IS NOT OLD.hours OR NEW.room IS NOT OLD.room
          OR NEW.custom_rate IS NOT OLD.custom_rate OR NEW.schedule_type IS NOT OLD.schedule_type OR NEW.active_from IS NOT OLD.active_from)
        AND (OLD.active_from IS NULL OR OLD.active_from <= date('now','+7 hours')
          OR EXISTS(SELECT 1 FROM attendances WHERE schedule_id=OLD.id)
          OR EXISTS(SELECT 1 FROM journals WHERE schedule_id=OLD.id)
          OR EXISTS(SELECT 1 FROM badal_assignments WHERE schedule_id=OLD.id))
      BEGIN SELECT RAISE(ABORT, 'HRIS_SCHEDULE_HAS_HISTORY'); END;
      CREATE TRIGGER IF NOT EXISTS hris_schedule_history_close_v1
      BEFORE UPDATE OF active_until ON schedules
      WHEN OLD.unit IN ${academicUnits} AND NEW.active_until IS NOT NULL AND NEW.active_until IS NOT OLD.active_until
        AND (NEW.active_until <= date('now','+7 hours')
          OR EXISTS(SELECT 1 FROM attendances WHERE schedule_id=OLD.id AND date>=NEW.active_until)
          OR EXISTS(SELECT 1 FROM journals WHERE schedule_id=OLD.id AND date>=NEW.active_until)
          OR EXISTS(SELECT 1 FROM badal_assignments WHERE schedule_id=OLD.id AND date>=NEW.active_until))
      BEGIN SELECT RAISE(ABORT, 'HRIS_SCHEDULE_HAS_HISTORY'); END;
      CREATE TRIGGER IF NOT EXISTS hris_schedule_history_delete_v1
      BEFORE DELETE ON schedules
      WHEN OLD.unit IN ${academicUnits}
        AND (EXISTS(SELECT 1 FROM attendances WHERE schedule_id=OLD.id)
          OR EXISTS(SELECT 1 FROM journals WHERE schedule_id=OLD.id)
          OR EXISTS(SELECT 1 FROM badal_assignments WHERE schedule_id=OLD.id))
      BEGIN SELECT RAISE(ABORT, 'HRIS_SCHEDULE_HAS_HISTORY'); END;
      ${recurringTriggers('INSERT')}
      ${recurringTriggers('UPDATE')}
      ${examTriggers('INSERT')}
      ${examTriggers('UPDATE')}
      CREATE TRIGGER IF NOT EXISTS hris_exam_event_session_guard_v1
      BEFORE UPDATE OF unit,start_date,end_date ON exam_events
      WHEN EXISTS (SELECT 1 FROM exam_sessions s WHERE s.event_id=OLD.id
        AND (NEW.unit IS NOT OLD.unit OR s.date NOT BETWEEN NEW.start_date AND NEW.end_date))
      BEGIN SELECT RAISE(ABORT, 'HRIS_EXAM_EVENT_HAS_SESSIONS'); END;
    `);
  }).immediate();
}

const scheduleErrors: Record<string, [number, string]> = {
  HRIS_SCHEDULE_CONFLICT: [409, 'Jadwal bentrok: guru, kelas, atau ruangan sudah terpakai pada jam yang bertumpang tindih.'],
  HRIS_SCHEDULE_INVALID_TIME: [400, 'Hari atau jam jadwal tidak valid.'],
  HRIS_SCHEDULE_HAS_HISTORY: [409, 'Jadwal memiliki riwayat. Jadwalkan perubahan ke depan tanpa menimpa catatan lama.'],
  HRIS_SCHEDULE_INVALID_PERIOD: [400, 'Tanggal berlaku jadwal tidak valid.'],
  HRIS_EXAM_KBM_CONFLICT: [409, 'Jadwal ujian dan pelajaran di unit berbeda memakai guru atau ruangan yang sama.'],
  HRIS_EXAM_CONFLICT: [409, 'Ujian bentrok: kelas atau ruangan sudah terpakai pada tanggal dan jam tersebut.'],
  HRIS_EXAM_PROCTOR_CONFLICT: [409, 'Pengawas sudah ditugaskan pada ujian lain yang bertumpang tindih, atau tercantum dua kali.'],
  HRIS_EXAM_INVALID_SESSION: [400, 'Tanggal sesi harus di dalam periode kegiatan dan jam selesai harus setelah jam mulai.'],
  HRIS_EXAM_INVALID_PROCTOR: [400, 'Pengawas tidak ditemukan, tidak aktif, atau bukan guru.'],
  HRIS_EXAM_EVENT_HAS_SESSIONS: [409, 'Unit atau tanggal kegiatan tidak bisa diubah jika bertentangan dengan sesi yang sudah tersimpan.'],
};

export function scheduleConstraintError(error: unknown) {
  if (!(error instanceof Error)) return null;
  return scheduleErrors[error.message] ?? null;
}
