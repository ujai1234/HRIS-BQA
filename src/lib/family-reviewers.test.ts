import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { canReview, setReviewer, setupReviewers } from './family-reviewers';

test('review is opt-in, audited and lost after deactivation or role change', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE teachers(id TEXT PRIMARY KEY, role TEXT, is_active INTEGER);
    INSERT INTO teachers VALUES ('a','ADMIN',1),('b','ADMIN',1),('c','GURU',1);`);
  setupReviewers(db);
  assert.equal(canReview(db,'a'),false);
  assert.equal(setReviewer(db,'a','a',true),false);
  assert.equal(setReviewer(db,'c','b',true),false);
  assert.equal(setReviewer(db,'a','c',true),false);
  assert.equal(setReviewer(db,'a','b',true),true);
  assert.equal(canReview(db,'b'),true);
  assert.equal(setReviewer(db,'a','b',false),true);
  assert.equal(canReview(db,'b'),false);
  assert.equal(db.prepare('SELECT count(*) FROM family_permission_log').pluck().get(),2);
  for (const change of ["role='GURU'",'is_active=0']) {
    setReviewer(db,'a','b',true);
    db.exec("UPDATE teachers SET "+change+" WHERE id='b'; UPDATE teachers SET role='ADMIN',is_active=1 WHERE id='b'");
    assert.equal(canReview(db,'b'),false);
  }
  db.close();
});
