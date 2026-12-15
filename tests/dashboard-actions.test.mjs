import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardActions } from '../src/lib/dashboard.ts';

for (const [base, marks] of [['dashboard', 'exams-marks'], ['staff', 'exams']]) {
  const items = [marks, 'reports', 'attendance', 'people', 'people?tab=teachers', 'announcements', 'assignments', 'fees?view=list']
    .map(page => ({ href: `/${base}/${page}` }));
  test(`${base} keeps destinations and order for enabled modules`, () => {
    assert.deepEqual(dashboardActions(items, () => true), items);
  });
  test(`${base} without attendance keeps marking and reports`, () => {
    assert.deepEqual(dashboardActions(items, key => key !== 'attendance'), items.filter((_, i) => i !== 2));
  });
  test(`${base} removes unavailable actions, including links with parameters`, () => {
    assert.deepEqual(dashboardActions(items, () => false), items.slice(3, 6));
  });
}
