import { lazy, Suspense } from 'react';
import type { ActivityResponse } from '@bank-piggy/contracts';
import { ChartBoundary } from '../../components/ChartBoundary';
import { abovePace } from './reporting';
import { money } from '../plan/format';
import type { ActivityDashboardProps } from './activityTypes';
import { hasActivityHistory } from './presentation';
import styles from './ActivitySummary.module.css';
import formStyles from '../plan/Editors.module.css';

const ActualMoneyFlow = lazy(() =>
  import('../../components/ActualMoneyFlow').then((module) => ({
    default: module.ActualMoneyFlow,
  })),
);

/** Compares net purchases against the full month, including refunds and zero budgets.
 * @param props Current bank history.
 * @param props.data Authorized monthly totals.
 * @returns Spending progress and a text warning when the budget is exceeded.
 */
function Spending({ data }: { readonly data: ActivityResponse }) {
  const { expenseBudgetCents: budget, expenseRemainingCents: left } = data.comparison;
  const spent = data.totals.spendingCents;
  const pace = abovePace(data, new Date());
  const complete = data.coverage === 'ready';
  return (
    <section className={styles.spending} data-over={left < 0}>
      <div className={styles.heading}>
        <p>
          <strong>{money(spent)}</strong> spent of {money(budget)} planned
        </p>
        <p role="status" className={left < 0 ? styles.over : undefined}>
          {left < 0 ? `${money(-left)} over plan` : complete ? `${money(left)} left` : null}
        </p>
      </div>
      {pace > 0 && (
        <p className={styles.note} role="status">
          {money(pace)} above an even daily pace. Bills paid early can explain the difference.
        </p>
      )}
      {budget > 0 && (
        <progress
          aria-label="Monthly spending"
          max={budget}
          value={Math.min(budget, Math.max(0, spent))}
        />
      )}
      <p className={styles.note}>
        Purchases minus refunds. Transfers and card payments are excluded.
      </p>
    </section>
  );
}

/** Keeps unavailable history distinct from zero and exposes details only on request.
 * @param props Current snapshot and navigation actions.
 * @param props.data Authorized monthly activity.
 * @param props.dashboard Selected month and scope.
 * @returns A single action to check bank coverage.
 */
function MissingHistory({
  data,
  dashboard,
}: {
  readonly data: ActivityResponse;
  readonly dashboard: ActivityDashboardProps;
}) {
  const linked = data.sources.some((source) => source.kind === 'depository');
  return (
    <div className={styles.spending}>
      <p>
        Monthly plan · <strong>{money(data.comparison.expenseBudgetCents)}</strong>
      </p>
      <p className={styles.note}>
        {linked ? coverageMessage(data) : 'Connect a bank and enable history to track spending.'}
      </p>
      <button
        type="button"
        className={formStyles.secondary}
        onClick={
          linked
            ? () => {
                dashboard.onSection('sources');
              }
            : dashboard.onAccounts
        }
      >
        {linked ? 'Review history settings' : 'Open Accounts'}
      </button>
    </div>
  );
}

/** Keeps unavailable history distinct from zero and exposes details only on request.
 * @param props Current snapshot and navigation actions.
 * @param props.data Authorized monthly activity.
 * @param props.dashboard Selected month and scope.
 * @returns One spending comparison with supporting income and contribution totals.
 */
export function ActivityTotals({
  data,
  dashboard,
}: {
  readonly data: ActivityResponse;
  readonly dashboard: ActivityDashboardProps;
}) {
  const bank = hasActivityHistory(data, 'depository');
  const invested = hasActivityHistory(data, 'investment');

  return (
    <>
      {bank ? <Spending data={data} /> : <MissingHistory data={data} dashboard={dashboard} />}
      {(bank || invested) && (
        <dl className={styles.amounts}>
          {bank && (
            <div>
              <dt>Income</dt>
              <dd>{money(data.totals.incomeCents)}</dd>
            </div>
          )}
          {invested && (
            <div>
              <dt>Net invested</dt>
              <dd>
                {money(data.totals.netInvestmentContributionsCents)} of{' '}
                {money(data.comparison.investmentBudgetCents)} planned
              </dd>
            </div>
          )}
        </dl>
      )}
      {bank && (
        <details className={styles.detail}>
          <summary>Bank cash flow</summary>
          <ChartBoundary>
            <Suspense fallback={<p>Loading cash flow…</p>}>
              <ActualMoneyFlow data={data} />
            </Suspense>
          </ChartBoundary>
        </details>
      )}
    </>
  );
}

/** Explains the next step when the bank has yet to supply spending history.
 * @param data Current month and authorized source status.
 * @returns A summary notice with the next step or the server coverage message.
 */
function coverageMessage(data: ActivityResponse): string {
  if (data.coverage === 'disabled') return 'Open History settings to set up monthly totals.';
  const banks = data.sources.filter((source) => source.kind === 'depository' && source.enabled);
  if (banks.some((source) => source.state === 'consent_required'))
    return 'Spending is waiting for bank approval. Open History settings to continue in Plaid.';
  if (banks.some((source) => source.state === 'initializing'))
    return 'The first spending import is in progress. Totals appear when history is available.';
  return 'No spending history for this month. Check account access or choose another month.';
}
