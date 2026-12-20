import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { calculateScheduleCompliance } from './teaching-schedule-compliance';
import { isScheduleEffective, wibScheduleDate } from './schedule-effective';

test('schedule and exam stores keep SQLite history, enforce conflicts and roll back whole imports', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bqa-schedule-test-'));
  const savedDb = process.env.DATABASE_URL;
  process.env.DATABASE_URL = join(dir, 'fixture.db');
  const { sqliteDb } = await import('../db');
  const { planSemesterImport, saveScheduleBatch, retireSchedule } = await import('./schedule-store');
  const { saveExamSessions, deleteUnrecordedExam } = await import('./exam-store');
  const addDay = (date: string, days: number) => new Date(Date.parse(date) + days*86400000).toISOString().slice(0,10);
  const today = wibScheduleDate();
  const future = addDay(today, 14 + (8 - new Date(today).getUTCDay()) % 7);
  try {
    sqliteDb.exec(`INSERT INTO teachers (id,nip,name,position,unit,base_salary,role) VALUES
      ('G1','00123','Guru Uji 1','Guru','SMP',0,'GURU'), ('G2','00125','Guru Uji 2','Guru','SMP',0,'GURU'),
      ('G3','00126','Guru Uji 3','Guru','MA',0,'GURU'), ('S1','00124','Staf Uji','Staf','UMUM',0,'STAFF')`);
    sqliteDb.exec("INSERT INTO schedules (id,teacher_id,subject,class_name,unit,day_of_week,start_time,end_time,hours,room) VALUES ('LEGACY','G1','Matematika','VII','SMP','Senin','07:30','08:30',1,'Ruang A'), ('SCHED-STAFF-S1','S1','Tugas Staf','Staf','UMUM','Senin','07:00','16:00',8,'Kantor')");
    sqliteDb.prepare("INSERT INTO attendances(id,schedule_id,teacher_id,actual_teacher_id,date,status) VALUES ('A','LEGACY','G1','G1',?,'SELESAI')").run(today);
    const row = { teacherId:'G1', subject:'Matematika', className:'VII', unit:'SMP', dayOfWeek:'Senin',
      startTime:'07:30', endTime:'08:30', room:'Ruang A', hours:1, scheduleType:'REGULER' };
    const count = () => (sqliteDb.prepare("SELECT COUNT(*) AS n FROM schedules WHERE unit != 'UMUM'").get() as {n:number}).n;
    assert.equal(saveScheduleBatch([{...row,teacherId:'S1'}]).status,400);
    assert.equal(saveScheduleBatch([row],'SCHED-STAFF-S1').status,404);
    assert.equal(saveScheduleBatch([{...row, teacherId:'G2', startTime:'08:00', endTime:'09:00', room:'B'}]).status,409,'same class');
    assert.equal(saveScheduleBatch([{...row, teacherId:'G2', className:'VIII', startTime:'08:00', endTime:'09:00'}]).status,409,'same room');
    assert.equal(saveScheduleBatch([{...row, className:'VIII', unit:'MA', startTime:'08:00', endTime:'09:00', room:'C'}]).status,409,'same teacher across units');
    assert.equal(saveScheduleBatch([{...row, teacherId:'G2', className:'VIII', startTime:'08:30', endTime:'09:30'}]).status,200,'exact boundary allowed');
    assert.equal(saveScheduleBatch([{ ...row, teacherId:'G2', className:'IX', dayOfWeek:'Selasa' }, row]).status,409);
    assert.equal(count(),2,'after a later-row collision the first row is rolled back');
    assert.equal(saveScheduleBatch([{ ...row, subject:'Bahasa' }], 'LEGACY').status,400,'historic row cannot be modified in place');
    assert.equal(retireSchedule('LEGACY', today).status,400,'no backdating a closing');
    assert.throws(() => sqliteDb.exec("INSERT INTO schedules (id,teacher_id,subject,class_name,unit,day_of_week,start_time,end_time,hours,room) VALUES ('DUP','G1','Lain','X','SMP','Senin','08:00','09:00',1,'Ruang C')"), /HRIS_SCHEDULE_CONFLICT/);

    assert.throws(() => sqliteDb.exec("UPDATE schedules SET custom_rate=50000 WHERE id='LEGACY'"), /HRIS_SCHEDULE_HAS_HISTORY/);
    assert.throws(() => sqliteDb.exec("DELETE FROM schedules WHERE id='LEGACY'"), /HRIS_SCHEDULE_HAS_HISTORY/);

    const complete = { unit:'SMP', effectiveDate:future, confirmation:'JADWAL_LENGKAP', rows:[row] };
    const draft = planSemesterImport(complete, true);
    assert.ok('plan' in draft);
    assert.equal(draft.plan.retained.length,1);
    assert.equal(draft.plan.ending.length,1);
    assert.equal(count(),2,'preview makes no changes');
    assert.equal(planSemesterImport({...complete, token:'stale'}, false).status,409);
    const activation = planSemesterImport({...complete, token:draft.plan.token}, false);
    assert.ok('rows' in activation && activation.rows?.length === 3);
    const old = sqliteDb.prepare("SELECT id, active_until AS activeUntil, subject FROM schedules WHERE id='LEGACY'").get() as {id:string;activeUntil:string;subject:string};
    const next = activation.rows.find(r => r.activeFrom === future)!;
    assert.notEqual(next.id, old.id);
    assert.equal(isScheduleEffective(old, future), false);
    assert.equal(isScheduleEffective(next, future), true);
    assert.equal((sqliteDb.prepare("SELECT schedule_id FROM attendances WHERE id='A'").get() as {schedule_id:string}).schedule_id, old.id);
    assert.equal(planSemesterImport({...complete, token:draft.plan.token}, false).status,409);
    const scheduled = { id:old.id, day:'Senin', start:'07:30', end:'08:30', teacherId:'G1', teacherName:'Guru Uji',
      unit:'SMP', subject:'Matematika', className:'VII' };
    const originalReport = { month:'2026-12', now:new Date('2027-02-01T00:00:00Z'),
      records:[], badal:[], teacherNames:new Map<string,string>() };
    assert.deepEqual(calculateScheduleCompliance({...originalReport, schedules:[scheduled]}),
      calculateScheduleCompliance({...originalReport, schedules:[{...scheduled, activeUntil:'2027-01-04'},{...scheduled,id:'NEXT',activeFrom:'2027-01-04'}]}));

    sqliteDb.prepare(`INSERT INTO exam_events(id,title,type,unit,start_date,end_date,status,created_at)
      VALUES('E1','Ujian uji','UTS','SMP',?,?,'ACTIVE',0),('E2','Ujian kedua','UTS','MA',?,?,'ACTIVE',0)`).run(future,addDay(future,2),future,addDay(future,2));
    const exam = {date:future, subject:'Fiqih', targetClass:'VII', roomName:'Lab', startTime:'07:30', endTime:'08:30', proctorTeacherIds:['G2']};
    assert.equal(saveExamSessions('E1',[exam]).length,1);
    assert.throws(() => saveExamSessions('E1',[{...exam,startTime:'08:00',endTime:'09:00',roomName:'Lab 2',proctorTeacherIds:['G3']}]),/kelas atau ruangan/);
    assert.throws(() => saveExamSessions('E1',[{...exam,day:'Senin',targetClass:'VIII',roomName:'Lab 2'}]),/Pengawas sudah/);
    assert.throws(() => saveExamSessions('E2',[{...exam,targetClass:'XI',roomName:'Ruang A',proctorTeacherIds:['G3']}]),/unit berbeda/);
    assert.throws(() => saveExamSessions('E2',[{...exam,targetClass:'XI',roomName:'Lab 2',proctorTeacherIds:['G1']}]),/unit berbeda/);
    assert.throws(() => saveExamSessions('E2',[{...exam,targetClass:'X',roomName:'Lab 2',proctorTeacherIds:['G3']}, {...exam,targetClass:'X',roomName:'Lab 3',proctorTeacherIds:['G3']}]),/bentrok/);
    assert.equal((sqliteDb.prepare('SELECT COUNT(*) AS n FROM exam_sessions WHERE event_id=?').get('E2') as {n:number}).n,0);
    assert.throws(() => saveExamSessions('',[
      {...exam,targetClass:'X',roomName:'Lab 2',proctorTeacherIds:['G3']},
      {...exam,targetClass:'X',roomName:'Lab 3',proctorTeacherIds:['G3']},
    ],{title:'Import gagal',unit:'MA',type:'UTS'}),/bentrok/);
    assert.equal(sqliteDb.prepare("SELECT id FROM exam_events WHERE title='Import gagal'").get(), undefined);

    const [substitute] = saveExamSessions('E2',[{...exam,targetClass:'X',roomName:'Ruang B',proctorTeacherIds:['G3']}]);
    assert.throws(() => sqliteDb.prepare("UPDATE exam_proctors SET replacement_teacher_id='G2' WHERE id=?").run(substitute.proctors[0].id), /HRIS_EXAM_PROCTOR_CONFLICT/);
    sqliteDb.prepare("INSERT INTO attendances(id,schedule_id,teacher_id,actual_teacher_id,date,status,exam_session_id) VALUES ('B','LEGACY','G1','G1',?,'SELESAI',?)").run(future,substitute.id);
    assert.throws(() => deleteUnrecordedExam('E2','event'), /tidak boleh dihapus/);
    assert.equal(sqliteDb.prepare("SELECT id FROM exam_events WHERE id='E2'").get() != null,true);
  } finally {
    sqliteDb.close();
    if (savedDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedDb;
    rmSync(dir,{recursive:true,force:true});
  }
});
