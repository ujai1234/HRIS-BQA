import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('separate SQLite menu records update in place, scope by staff and date, and do not count as staff journals', async()=>{
 const folder=mkdtempSync(join(tmpdir(),'hris-menu-fixture-'));
 process.env.DATABASE_URL=join(folder,'fixture.db');
 const {sqliteDb}=await import('../db');
 const {canSubmitKitchenMenu,kitchenMenuValues,listKitchenMenus,saveKitchenMenu}=await import('./kitchen-menu-store');
 try {
  const insert=sqliteDb.prepare('INSERT INTO teachers (id,nip,name,position,unit,base_salary,role) VALUES (?,?,?,?,?,?,?)');
  insert.run('STA-1','D-1','Petugas Uji','Staff Dapur','UMUM',0,'STAFF');
  insert.run('STA-2','D-2','Petugas Uji B','Staff Dapur','UMUM',0,'STAFF');
  assert.equal(canSubmitKitchenMenu('KETUA_SARPRAS','Staff Dapur'),false);
  assert.equal(canSubmitKitchenMenu('STAFF','Staff Dapur'),true);
  assert.equal(canSubmitKitchenMenu('STAFF','Sarpras'),false);
  assert.equal(kitchenMenuValues({menuToday:'   ',menuTomorrow:' '}),null);
  assert.deepEqual(kitchenMenuValues({menuToday:' Makan pagi ',menuTomorrow:''}),{menuToday:'Makan pagi',menuTomorrow:''});
  const a={id:'STA-1',name:'Petugas Uji'},b={id:'STA-2',name:'Petugas Uji B'};
  saveKitchenMenu(a,'2026-11-30',{menuToday:'Menu A',menuTomorrow:''});
  saveKitchenMenu(a,'2026-11-30',{menuToday:'Menu A revisi',menuTomorrow:'Menu B'});
  saveKitchenMenu(b,'2026-11-30',{menuToday:'Menu C',menuTomorrow:''});
  saveKitchenMenu(b,'2026-12-01',{menuToday:'Menu D',menuTomorrow:''});
  assert.equal(listKitchenMenus('2026-11').length,2);
  assert.equal(listKitchenMenus('2026-12').length,1);
  assert.equal(listKitchenMenus('2026-11','2026-11-30','STA-1')[0]?.menuToday,'Menu A revisi');
  assert.equal(listKitchenMenus('2026-11','2026-11-29').length,0);
  assert.throws(()=>listKitchenMenus('2026-11','2026-11-31'),/Periode/);
  assert.deepEqual(sqliteDb.prepare('SELECT count(*) as total FROM staff_tasks').get(),{total:0});
 } finally {sqliteDb.close();rmSync(folder,{recursive:true,force:true});}
});
