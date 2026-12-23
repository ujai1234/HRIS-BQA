import assert from 'node:assert/strict';
import test from 'node:test';
import { examWeekday } from './exam-weekday';

test('uses the exam date, not the local browser day, to compute the weekday', () => {
  assert.equal(examWeekday('2027-01-01'), 'JUMAT');
  assert.equal(examWeekday('2027-01-03'), 'AHAD');
  assert.equal(examWeekday('2028-02-29'), 'SELASA');
});

test('rejects missing, malformed and normalized impossible dates', () => {
  for (const value of ['', '2027-1-1', '2027-02-29', '2027-04-31', '2027-13-10']) {
    assert.equal(examWeekday(value), undefined);
  }
});
