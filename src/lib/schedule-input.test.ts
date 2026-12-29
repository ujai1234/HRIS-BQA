import { scheduleWorkbook, templateUnits } from './schedule-template';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { SCHEDULE_HEADERS, addLessonHour, parseScheduleSheet, validateSchedule } from './schedule-input';
import { readFileSync } from 'node:fs';

const t=[{id:'FICT-1',nip:'00123',name:'Guru Uji'}];
const line=['00123','Matematika','VII (SMP)','SMP','Senin',7.5/24,8.5/24,1,'Kelas Uji','','REGULER'];

test('template that ships has the exact first sheet layout; three units survive Excel round trip',()=>{
 const file=process.env.SCHEDULE_TEMPLATE;
 const w=file?XLSX.read(readFileSync(file),{type:'buffer'}):XLSX.utils.book_new();
 if(!file) XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([SCHEDULE_HEADERS]),'Jadwal');
 const name=w.SheetNames[0];
 const sheet=w.Sheets[name];
 assert.equal(name,'Jadwal');
 assert.deepEqual(XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:''})[0],SCHEDULE_HEADERS);
 XLSX.utils.sheet_add_aoa(sheet,[line,[...line.slice(0,2),'X (MA)','MA','Selasa',...line.slice(5)],[...line.slice(0,2),'AWWAL','PESANTREN','Rabu',...line.slice(5)]],{origin:'A2'});
 const again=XLSX.read(XLSX.write(w,{type:'buffer',bookType:'xlsx'}),{type:'buffer'});
 const parsed=parseScheduleSheet(XLSX.utils.sheet_to_json(again.Sheets[name],{header:1,raw:true,defval:''}),t,[]);
 assert.equal(parsed.length,3);
 assert.ok(parsed.every(r=>r.isValid && r.teacherId==='FICT-1' && r.startTime==='07:30' && r.endTime==='08:30' && r.hours===1));
 assert.deepEqual(parsed.map(r=>r.unit),['SMP','MA','PESANTREN']);
});
test('blank or invalid day, unit, time and JP are not silently substituted',()=>{
 const row=[...line]; row[3]='UMUM'; row[4]='X';row[5]='25:00';row[7]='';
 const [invalid]=parseScheduleSheet([SCHEDULE_HEADERS,row],t,[]);
 assert.equal(invalid.isValid,false);
 assert.equal(invalid.errors.length,4);
 assert.throws(()=>parseScheduleSheet([['wrong'],line],t,[]),/Baris pertama/);
});
test('same subject and class conflict even for another teacher, parallel classes are allowed',()=>{
 const [saved]=parseScheduleSheet([SCHEDULE_HEADERS,line],t,[]);
 const t2=[...t,{id:'FICT-2',nip:'00124',name:'Guru Uji 2'}];
 const [existing,other]=parseScheduleSheet([SCHEDULE_HEADERS,line,['00124',...line.slice(1)]],t2,[{...saved,id:'S1'}]);
 assert.equal(existing.isValid,false);
 assert.equal(other.isValid,false);
 const [parallel]=parseScheduleSheet([SCHEDULE_HEADERS,['00124',line[1],'VII B',...line.slice(3)]],t2,[{...saved,id:'S1'}]);
 assert.equal(parallel.isValid,true);
 const parts=parseScheduleSheet([SCHEDULE_HEADERS,line,line],t,[]);
 assert.deepEqual(parts.map(x=>x.isValid),[true,false]);
});
test('manual regular validation requires 60 minutes and 1 JP but does not impose exam rate policy',()=>{
 const [row]=parseScheduleSheet([SCHEDULE_HEADERS,line],t,[]);
 assert.equal(addLessonHour('07:30'),'08:30');
 assert.equal(addLessonHour('23:30'),'');
 assert.match(validateSchedule({...row,endTime:'08:10',hours:2}).errors.join(' '),/60 menit.*1 JP/);
 assert.deepEqual(validateSchedule({...row,scheduleType:'UTS',endTime:'09:00',hours:2}).errors,[]);
});

test('Excel per unit preserves NIP, ignores empty stubs and checks partially filled lessons', () => {
 const units = Object.keys(templateUnits) as (keyof typeof templateUnits)[];
 const teachers = units.map((unit,i) => ({id:String(i),nip:'000'+i,name:'Guru '+i,unit,role:'GURU' as const,isActive:true}));
 for (const unit of units) {
  const teacher = teachers.find(t => t.unit === unit)!;
  const book = scheduleWorkbook(unit, teachers, []);
  const excel = XLSX.read(XLSX.write(book,{type:'buffer',bookType:'xlsx'}),{type:'buffer',sheets:0});
  assert.equal(excel.SheetNames[0], 'Jadwal ' + templateUnits[unit]);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(excel.Sheets[excel.SheetNames[0]],{header:1,raw:true,defval:''});
  assert.equal(rows.length,2);
  assert.equal(rows[1][0],teacher.nip);
  assert.equal(rows[1][11],teacher.name);
  assert.deepEqual(parseScheduleSheet(rows,teachers,[],unit),[]);
  rows[1][1]='IPA';
  assert.equal(parseScheduleSheet(rows,teachers,[],unit)[0].isValid,false);
  rows[1]=[teacher.nip,'IPA','A',unit,...line.slice(4),teacher.name];
  assert.equal(parseScheduleSheet(rows,teachers,[],unit)[0].isValid,true);
  assert.equal(parseScheduleSheet(rows,teachers,[],'different')[0].isValid,false);
 }
});

test('preview offers replacement only on an exact match and detects duplicate file rows',()=>{
 const [saved]=parseScheduleSheet([SCHEDULE_HEADERS,line],t,[]);
 const [same,duplicate,conflict]=parseScheduleSheet([SCHEDULE_HEADERS,line,line,[...line.slice(0,2),'VII B',...line.slice(3)]],t,[{...saved,id:'one'}],'SMP',true);
 assert.equal(same.existingId,'one');
 assert.ok(same.isValid);
 assert.ok(!duplicate.isValid && !conflict.isValid);
});
