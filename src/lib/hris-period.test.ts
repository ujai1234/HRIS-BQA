import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentWibPeriod, parseHrisPeriod, periodLabel } from './hris-period';
import { scheduledPayrollPlan } from './payroll-plan';

test('WIB January changes at 17:00 UTC on 31 December', () => {
  assert.equal(periodLabel(currentWibPeriod(new Date('2026-12-31T16:59:59Z'))), 'Desember 2026');
  assert.equal(periodLabel(currentWibPeriod(new Date('2026-12-31T17:00:00Z'))), 'Januari 2027');
  assert.deepEqual(parseHrisPeriod('Januari 2027'), { year: 2027, month: 1 });
  for (const wrong of ['Jan 2027', 'Januari 2027xxx', 'Januari 2999', '', undefined]) assert.equal(parseHrisPeriod(wrong), null);
});

test('January import preserves December plan and counts the new schedule only within its effective window', () => {
  const old = { dayOfWeek: 'Selasa', hours: 1 };
  const next = { dayOfWeek: 'Senin', hours: 1, activeFrom: '2027-01-04', activeUntil: '2027-06-30' };
  const closed = { ...old, activeUntil: '2027-01-04' };
  assert.deepEqual(scheduledPayrollPlan([closed, next], '2026-12'), scheduledPayrollPlan([old], '2026-12'));
  assert.deepEqual(scheduledPayrollPlan([closed, next], '2027-01'), {baseMonthlyScheduledHours: 4, baseMonthlyCustomHonorarium: 0});
  assert.deepEqual(scheduledPayrollPlan([next], '2027-07'), {baseMonthlyScheduledHours: 0, baseMonthlyCustomHonorarium: 0});
});

test('mid-month switch does not count an old session on the exclusive end date', () => {
  const old = { dayOfWeek: 'Senin', customRate: 40000, activeUntil: '2027-01-18' };
  const next = { dayOfWeek: 'Senin', customRate: 50000, activeFrom: '2027-01-18' };
  assert.equal(scheduledPayrollPlan([old, next], '2027-01').baseMonthlyCustomHonorarium, 180000);
});
