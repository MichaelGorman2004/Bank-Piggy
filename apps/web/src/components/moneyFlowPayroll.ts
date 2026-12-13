import { HOUSEHOLD_SCOPE, goalAmount } from '../features/plan/format.ts';
import type { MoneyFlowProps } from './moneyFlowOption.ts';

const MONTHS = 12;

/** Uses gross pay only when every included salary covers net pay and employee contributions.
 * @param props Selected plan, scope and forecast period.
 * @returns Balanced sources and deductions, or the original take-home sources.
 */
export function flowPayroll(props: MoneyFlowProps) {
  const { data, scope, yearly } = props;
  const sources = data.household.members
    .filter((member) => scope === HOUSEHOLD_SCOPE || member.id === scope)
    .map((member) => {
      const pay = data.payrollSummaries.find((item) => item.memberId === member.id);
      const months = yearly ? MONTHS : 1;
      const traditional = (pay?.traditional401kMonthlyCents ?? 0) * months;
      const roth = (pay?.roth401kMonthlyCents ?? 0) * months;
      const net = data.summary.members[member.id].monthlyTakeHomeCents;
      const gross = yearly
        ? member.annualBaseSalaryCents
        : Math.round(member.annualBaseSalaryCents / MONTHS);
      return { member, net, gross, traditional, roth, other: gross - net - traditional - roth };
    });
  const gross = sources.reduce((sum, row) => sum + row.gross, 0);
  const valid =
    gross > 0 && sources.every((row) => row.other >= 0 && (row.net > 0 || row.gross === 0));
  const deductions = valid
    ? [
        {
          id: 'deductions',
          label: 'Taxes & other deductions',
          amount: sources.reduce((sum, row) => sum + row.other, 0),
          color: 'walnut-soft',
        },
        {
          id: 'traditional',
          label: 'Traditional 401(k)',
          amount: sources.reduce((sum, row) => sum + row.traditional, 0),
          color: 'sage',
        },
        {
          id: 'roth',
          label: 'Roth 401(k)',
          amount: sources.reduce((sum, row) => sum + row.roth, 0),
          color: 'gold',
        },
      ].filter((row) => row.amount > 0)
    : [];
  const ira = data.household.goals
    .filter((goal) => goal.contributionYear)
    .reduce((sum, goal) => sum + goalAmount(goal, data, scope), 0);
  return { sources, gross: valid ? gross : 0, deductions, ira };
}
