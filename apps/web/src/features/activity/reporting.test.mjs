import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activityResponse } from './activityTestHelpers.mjs';
import { abovePace, currentReport } from './reporting.ts';

test('a changed month, share, plan, or accepted mutation withholds old comparisons', () => {
  const data = activityResponse({ month: '2026-11', scope: 'member-1', planRevision: 7 });
  const target = { month: '2026-11', scope: 'member-1', revision: 7 };
  assert.equal(currentReport(data, target, false), data);
  for (const patch of [{ month: '2026-12' }, { scope: 'household' }, { revision: 8 }]) {
    assert.equal(currentReport(data, { ...target, ...patch }, false), null);
  }
  assert.equal(currentReport(data, target, true), null);
  assert.equal(currentReport(null, target, false), null);
});

test('coherent incomplete history retains its server availability and recorded values', () => {
  const data = activityResponse({ coverage: 'incomplete' });
  data.comparison.bankAvailable = false;
  data.totals.spendingCents = 0;
  const current = currentReport(
    data,
    { month: data.month, scope: data.scope, revision: data.planRevision },
    false,
  );
  assert.equal(current, data);
  assert.equal(current.comparison.bankAvailable, false);
  assert.equal(current.coverage, 'incomplete');
});

test('even pace uses calendar days and never projects incomplete or past activity', () => {
  const data = activityResponse({ month: '2028-02', coverage: 'ready' });
  Object.assign(data.comparison, {
    bankAvailable: true,
    expenseBudgetCents: 290000,
    expenseRemainingCents: 169999,
  });
  data.totals.spendingCents = 120001;
  const today = new Date(2028, 1, 12);
  assert.equal(abovePace(data, today), 1);
  assert.equal(abovePace(data, new Date(2028, 1, 29)), 0);
  assert.equal(abovePace(data, new Date(2028, 2, 1)), 0);
  assert.equal(abovePace({ ...data, coverage: 'incomplete' }, today), 0);
  data.comparison.expenseRemainingCents = -1;
  assert.equal(abovePace(data, today), 0);
});
