import { test } from 'node:test';
import assert from 'node:assert/strict';
import { honorMessage } from './honor-status';

test('payroll errors distinguish HRIS session, keys, upstream, period and transport', () => {
  const reasons = ['missing_key','unauthorized','upstream_unavailable','invalid_url','invalid_response','timeout','unavailable'];
  assert.equal(new Set(reasons.map(reason => honorMessage(503,reason))).size,reasons.length);
  assert.match(honorMessage(403,'unauthorized'),/Admin HRIS/);
  assert.match(honorMessage(400),/bulan/);
  assert.equal(honorMessage(503,'private detail'),honorMessage(0));
  assert.equal(honorMessage(503,'constructor'),honorMessage(0));
});
