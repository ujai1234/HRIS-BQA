import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('manual and bulk writes validate against the same isolated SQLite database', async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bqa-schedule-test-'));
 const savedDb=process.env.DATABASE_URL;
 process.env.DATABASE_URL=join(dir,'fixture.db');
 const { sqliteDb }=await import('../db');
 const { saveScheduleBatch }=await import('./schedule-store');
 try {
  sqliteDb.prepare("INSERT INTO teachers (id,nip,name,position,unit,base_salary) VALUES ('G1','00123','Guru Uji','Guru','SMP',0)").run();
  sqliteDb.prepare("INSERT INTO teachers (id,nip,name,position,unit,base_salary,role) VALUES ('S1','00124','Staf Uji','Staf','UMUM',0,'STAFF')").run();
  sqliteDb.prepare("INSERT INTO schedules (id,teacher_id,subject,class_name,unit,day_of_week,start_time,end_time,hours,room) VALUES ('SCHED-STAFF-S1','S1','Tugas Staf','Staf','UMUM','Senin','07:00','16:00',8,'Kantor')").run();
  const row={teacherId:'G1',subject:'Matematika',className:'VII (SMP)',unit:'SMP',dayOfWeek:'Senin',startTime:'07:30',endTime:'08:30',room:'Ruang Uji',hours:1,scheduleType:'REGULER'};
  const count=()=>Number((sqliteDb.prepare("SELECT COUNT(*) AS n FROM schedules WHERE unit != 'UMUM'").get() as {n:number}).n);
  assert.equal(saveScheduleBatch([{...row,teacherId:'S1'}]).status,400);
  assert.equal(saveScheduleBatch([row],'SCHED-STAFF-S1').status,404);
  assert.equal((sqliteDb.prepare("SELECT unit FROM schedules WHERE id='SCHED-STAFF-S1'").get() as {unit:string}).unit,'UMUM');
  const single=saveScheduleBatch([row]);
  assert.equal(single.status,200);
  assert.equal(count(),1);
  assert.equal(saveScheduleBatch([{...row,unit:'MA',className:'X',startTime:'08:00',endTime:'09:00'}]).status,409);
  assert.equal(saveScheduleBatch([{...row,dayOfWeek:'Selasa'}, {...row,dayOfWeek:'Selasa',className:'VII B'}]).status,409);
  assert.equal(count(),1);
  assert.equal(saveScheduleBatch([{...row,subject:' matematika '}]).status,409);
  assert.equal(saveScheduleBatch([{...row,subject:'Baru'},{...row,subject:'Keliru',hours:2}]).status,400);
  assert.equal(saveScheduleBatch([{...row,subject:'Baru'},{...row,subject:'Baru'}]).status,409);
  assert.equal(count(),1);
  assert.ok('rows' in single && single.rows[0]);
  const id=single.rows[0]!.id;
  assert.equal(saveScheduleBatch([{...row,replaceId:id,subject:'salah'}]).status,409);
  assert.equal(saveScheduleBatch([{...row,replaceId:id,room:'B'}]).status,200);
  assert.equal(count(),1);
  sqliteDb.prepare("INSERT INTO attendances(id,schedule_id,teacher_id,actual_teacher_id,date,status) VALUES ('A',?,'G1','G1','2026-11-02','SELESAI')").run(id);
  assert.equal(saveScheduleBatch([{...row,replaceId:id,customRate:50000}]).status,409);
  assert.equal(saveScheduleBatch([{...row,replaceId:id,room:'C'}]).status,200);
  assert.equal(sqliteDb.prepare("SELECT schedule_id FROM attendances WHERE id='A'").pluck().get(),id);
  assert.equal(sqliteDb.prepare("SELECT room FROM schedules WHERE id=?").pluck().get(id),'C');
  const other=saveScheduleBatch([{...row,subject:'Bahasa Arab'}]);
  assert.equal(other.status,200);
  assert.equal(saveScheduleBatch([{subject:'Bahasa Arab'}],id).status,409);
  assert.equal(saveScheduleBatch([{room:'Ruang Baru'}],id).status,200);
  assert.equal(count(),2);
  assert.equal((sqliteDb.prepare('SELECT room FROM schedules WHERE id=?').get(id) as {room:string}).room,'Ruang Baru');
  assert.equal(saveScheduleBatch([{...row,teacherId:'TIDAK-ADA',subject:'Lain'}]).status,400);
  sqliteDb.exec("CREATE TRIGGER fixture_fail BEFORE INSERT ON schedules WHEN NEW.subject = 'GAGAL' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END;");
  const bulk=Array.from({length:61},(_,i)=>({...row,subject:i===60?'GAGAL':'Uji '+i}));
  assert.throws(()=>saveScheduleBatch(bulk),/synthetic failure/);
  assert.equal(count(),2,'SQLite must roll back the first chunk too');
 } finally {
  sqliteDb.close();
  if (savedDb===undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL=savedDb;
  rmSync(dir,{recursive:true,force:true});
 }
});
