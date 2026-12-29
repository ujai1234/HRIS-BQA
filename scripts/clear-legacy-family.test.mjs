import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {clearLegacy} from './clear-legacy-family.cjs';

test('legacy cleanup is scoped, atomic and repeatable', t => {
  const db = new Database(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE parents(id TEXT,user_id TEXT,portal_link_nis TEXT,phone TEXT,address TEXT,nik TEXT,
    kk_number TEXT,job TEXT,income TEXT,vehicle TEXT,home_ownership TEXT,scholarship_type TEXT,
    ktp_url TEXT, kk_url TEXT,scholarship_doc_url TEXT);
    CREATE TABLE payments(amount INTEGER);
    INSERT INTO payments VALUES(100);
    INSERT INTO parents(id,user_id,portal_link_nis,phone,ktp_url,kk_url)
    VALUES('a','u','nis','test','data:image/test','bqa:v1:protected'),('b','v',NULL,'bqa:v2:protected',NULL,NULL);
    CREATE TRIGGER fail_update BEFORE UPDATE ON parents BEGIN SELECT RAISE(ABORT,'stop'); END;`);
  assert.deepEqual(clearLegacy(db),{profiles:1,fields:2});
  assert.throws(()=>clearLegacy(db,true));
  assert.equal(clearLegacy(db).fields,2);
  db.exec('DROP TRIGGER fail_update');
  assert.deepEqual(clearLegacy(db,true),{profiles:1,fields:2,remaining:0});
  assert.deepEqual(db.prepare('SELECT id,user_id,portal_link_nis,phone,ktp_url,kk_url FROM parents ORDER BY id').raw().all(),
    [['a','u','nis',null,null,'bqa:v1:protected'],['b','v',null,'bqa:v2:protected',null,null]]);
  assert.equal(db.prepare('SELECT amount FROM payments').get().amount,100);
  assert.equal(clearLegacy(db,true).fields,0);
});
