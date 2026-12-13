import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moneyFlowOption } from './moneyFlowOption.ts';

/** Creates canonical server shares for one-person and two-person chart inputs. */
function flowFixture(count) {
  const members = ['member-1', 'member-2']
    .slice(0, count)
    .map((id) => ({ id, name: id, annualBaseSalaryCents: 0 }));
  const summary = {
    monthlyTakeHomeCents: count * 400001,
    monthlyGoalsCents: 2501,
    monthlyRemainingCents: count * 400001 - 100001 - 2501,
  };
  const data = {
    household: {
      members,
      goals: [],
      expenses: [{ id: 'rent', category: 'Housing', ownerId: 'shared' }],
    },
    payrollSummaries: [],
    summary: {
      household: summary,
      members: Object.fromEntries(
        members.map((member) => [member.id, { monthlyTakeHomeCents: 400001 }]),
      ),
      expenseShares: [
        {
          expenseId: 'rent',
          firstMemberCents: count === 1 ? 100001 : 50001,
          secondMemberCents: count === 1 ? 0 : 50000,
        },
      ],
    },
  };
  return { data, summary, scope: 'household', factor: 1 };
}

test('a one-person chart uses one income source and retains every server-allocated cent', () => {
  const props = flowFixture(1);
  for (const scope of ['household', 'member-1']) {
    const chart = moneyFlowOption({ ...props, scope }, (token) => token, 600).series[0];
    const sources = chart.links.filter((link) => link.target === 'plan-hub');
    assert.deepEqual(sources, [{ source: 'member-1', target: 'plan-hub', value: 400001 }]);
    assert.equal(
      chart.data.find((node) => node.name === 'plan-hub').label.formatter,
      'Income\n$4,000.01',
    );
    assert.equal(
      chart.data.some((node) => node.name === 'member-2'),
      false,
    );
    assert.equal(chart.links.find((link) => link.target === 'category-Housing').value, 100001);
    assert.equal(
      chart.links
        .filter((link) => link.source === 'plan-hub')
        .reduce((sum, link) => sum + link.value, 0),
      400001,
    );
  }
});

test('a two-person chart retains its combined income label and both sources', () => {
  const props = flowFixture(2);
  const chart = moneyFlowOption(props, (token) => token, 600).series[0];
  assert.equal(
    chart.data.find((node) => node.name === 'plan-hub').label.formatter,
    'Combined income\n$8,000.02',
  );
  assert.deepEqual(
    chart.links.filter((link) => link.target === 'plan-hub').map((link) => link.source),
    ['member-1', 'member-2'],
  );
  assert.equal(chart.links.find((link) => link.target === 'category-Housing').value, 100001);
});

test('gross pay funds employee deductions once and Roth IRA comes from take-home goals', () => {
  const props = flowFixture(1);
  props.data.household.members[0].annualBaseSalaryCents = 7200005;
  props.data.payrollSummaries = [
    {
      memberId: 'member-1',
      traditional401kMonthlyCents: 40000,
      roth401kMonthlyCents: 20000,
      employerMonthlyCents: 30000,
    },
  ];
  props.data.household.goals = [{ id: 'ira', contributionYear: 2026 }];
  props.data.summary.goalShares = [{ goalId: 'ira', firstMemberCents: 1500, secondMemberCents: 0 }];
  const { links } = moneyFlowOption(props, (t) => t, 600).series[0];
  const amounts = Object.fromEntries(links.map((link) => [link.target, link.value]));
  assert.deepEqual(amounts, {
    'gross-pay': 600000,
    'plan-hub': 400001,
    deductions: 139999,
    traditional: 40000,
    roth: 20000,
    'category-Housing': 100001,
    'plan-ira': 1500,
    'plan-goals': 1001,
    'plan-remaining': 297499,
  });
  assert.equal(links.find((link) => link.target === 'plan-ira').source, 'plan-hub');
  assert.equal(links.find((link) => link.target === 'roth').source, 'gross-pay');
});

test('annual salary keeps odd cents and a missing salary only affects its selected scope', () => {
  const props = flowFixture(2);
  props.data.household.members[0].annualBaseSalaryCents = 7200005;
  const combined = moneyFlowOption(props, (t) => t, 600).series[0];
  assert.equal(
    combined.data.some((node) => node.name === 'gross-pay'),
    false,
  );
  const single = flowFixture(1);
  single.data.household.members[0].annualBaseSalaryCents = 7200005;
  single.data.summary.members['member-1'].monthlyTakeHomeCents = 4800012;
  single.summary.monthlyTakeHomeCents = 4800012;
  single.summary.monthlyRemainingCents = 4697510;
  single.data.payrollSummaries = [
    { memberId: 'member-1', traditional401kMonthlyCents: 40000, roth401kMonthlyCents: 0 },
  ];
  const { links } = moneyFlowOption({ ...single, yearly: true, scope: 'member-1' }, (t) => t, 600)
    .series[0];
  assert.equal(links.find((link) => link.target === 'gross-pay').value, 7200005);
  assert.equal(links.find((link) => link.target === 'traditional').value, 480000);
  assert.equal(links.find((link) => link.target === 'deductions').value, 1919993);
});

test('payroll centers one or two income sources against the destination rows on resize', () => {
  for (const count of [1, 2]) {
    const props = flowFixture(count);
    for (const member of props.data.household.members) member.annualBaseSalaryCents = 7200000;
    for (const height of [400, 700]) {
      const chart = moneyFlowOption(props, (t) => t, height).series[0];
      const plot = height - chart.top - chart.bottom;
      const income = chart.links.filter((link) => link.target === 'gross-pay');
      const destinations = chart.links.filter(
        (link) =>
          (link.source === 'gross-pay' && link.target !== 'plan-hub') || link.source === 'plan-hub',
      );
      const filled = plot - (destinations.length - 1) * chart.nodeGap;
      const start = (id) => chart.data.find((node) => node.name === id).localY * plot;
      const bottom = start(income.at(-1).source) + filled / count;
      assert.ok(Math.abs(start(income[0].source) + bottom - plot) < 0.01);
      assert.ok(Math.abs(start('gross-pay') + filled / 2 - plot / 2) < 0.01);
      assert.ok(start('plan-hub') < start('gross-pay'));
    }
  }
});
