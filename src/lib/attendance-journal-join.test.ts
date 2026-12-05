import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAttendanceJournalLookup } from './attendance-journal-join';

const a = { id: 'first', scheduleId: 'schedule', date: '2026-12-02', teacherId: 'org', actualTeacherId: 'sub' };
const b = { ...a, id: 'second', actualTeacherId: 'org' };
const journals = [
  { attendanceId: 'second', scheduleId: 'schedule', date: '2026-12-02', teacherId: 'org' },
  { attendanceId: 'first', scheduleId: 'schedule', date: '2026-12-02', teacherId: 'sub' },
];
test('exact attendance ids outrank another journal for the same class and date', () => {
  const lookup = makeAttendanceJournalLookup(journals, new Set([a.id, b.id]));
  assert.equal(lookup(a), journals[1]);
  assert.equal(lookup(b), journals[0]);
  assert.equal(lookup({ ...a, id: 'third' }), undefined);
  assert.equal(lookup({ ...b, date: '2026-12-03' }), undefined);
});
test('legacy linkage must match the actual teacher and uses no unrelated journal', () => {
  const lookup = makeAttendanceJournalLookup([journals[1]], new Set([b.id]));
  assert.equal(lookup(b), undefined);
  assert.equal(lookup({ ...a, id: 'new' }), journals[1]);
});
