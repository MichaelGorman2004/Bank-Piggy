import type { ActivityResponse } from '@bank-piggy/contracts';
/** Rejects stale month, scope, plan, and mutation snapshots before displaying comparisons.
 * @param data Last accepted recorded activity.
 * @param target Current visible selection and saved plan.
 * @param target.month Selected calendar month.
 * @param target.scope Current household or personal scope.
 * @param target.revision Current saved plan revision.
 * @param stale Whether an accepted mutation still needs a reconciliation read.
 * @returns A coherent monthly snapshot, or null while replacement data is unavailable.
 */
export function currentReport(
  data: ActivityResponse | null,
  target: {
    readonly month: string;
    readonly scope: string;
    readonly revision: number;
  },
  stale: boolean,
): ActivityResponse | null {
  return !stale &&
    data?.month === target.month &&
    data.scope === target.scope &&
    data.planRevision === target.revision
    ? data
    : null;
}

/** Compares posted spending with a uniform daily budget for the current local month.
 * @param data Current monthly report.
 * @param today Local date of the comparison.
 * @returns Cents above even pace, or zero when no pace notice applies.
 */
export function abovePace(data: ActivityResponse, today: Date): number {
  const {
    bankAvailable,
    expenseBudgetCents: budget,
    expenseRemainingCents: left,
  } = data.comparison;
  if (!bankAvailable || data.coverage !== 'ready' || budget <= 0 || left < 0) return 0;
  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  if (data.month !== `${String(year)}-${String(month).padStart(2, '0')}`) return 0;
  const days = new Date(year, month, 0).getDate();
  return Math.max(0, data.totals.spendingCents - Math.round((budget * today.getDate()) / days));
}
