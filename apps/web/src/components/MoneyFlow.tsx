import { money } from '../features/plan/format';
import { useMemo } from 'react';

import { planRows, moneyFlowOption, type MoneyFlowProps } from './moneyFlowOption';
import { useMoneyFlowRenderer } from './useMoneyFlowRenderer';
import styles from './MoneyFlow.module.css';

/**
 * Offers the same financial totals as accessible text outside the visual chart.
 * @param props Component values and event handlers.
 * @returns Rendered interface.
 */
function FlowDescription(props: MoneyFlowProps) {
  const { payroll, cash } = planRows(props);
  const { monthlyTakeHomeCents, monthlyRemainingCents } = props.summary;
  const rows = [
    { id: 'gross', label: 'Gross pay', amount: payroll.gross },
    ...payroll.deductions,
    { id: 'take-home', label: 'Take-home pay', amount: monthlyTakeHomeCents },
    { id: 'gap', label: 'Plan shortfall', amount: -monthlyRemainingCents },
    ...cash,
  ];
  return (
    <>
      <dl className={styles.breakdown}>
        {rows
          .filter((row) => row.amount > 0)
          .map((row) => (
            <div key={row.id}>
              <dt>{row.label}</dt>
              <dd>{money(row.amount, props.factor)}</dd>
            </div>
          ))}
      </dl>
      <p className={styles.flowNote}>
        {payroll.gross > 0
          ? 'Taxes and other deductions are estimated from base salary, employee 401(k) contributions and take-home pay.'
          : 'Showing take-home pay. Check each salary, take-home amount and 401(k) contribution to see gross pay.'}
      </p>
    </>
  );
}

/**
 * Shows server-calculated income and allocations; shortfalls remain explicit.
 * @param props Component values and event handlers.
 * @returns Rendered interface.
 */
export function MoneyFlow(props: MoneyFlowProps) {
  const empty =
    props.summary.monthlyTakeHomeCents +
      props.summary.monthlyExpensesCents +
      props.summary.monthlyGoalsCents ===
    0;
  const { data, summary, scope, factor, yearly } = props;
  const input = useMemo(
    () => ({ data, summary, scope, factor, yearly }),
    [data, summary, scope, factor, yearly],
  );
  const ref = useMoneyFlowRenderer(input, moneyFlowOption, !empty);
  return (
    <div className={styles.wrap}>
      {empty ? (
        <div className={styles.empty}>
          Add your take-home pay and expenses to see your money flow.
        </div>
      ) : (
        <>
          <FlowDescription {...props} />
          <div className={styles.diagram}>
            <div ref={ref} className={styles.chart} aria-hidden="true" />
          </div>
        </>
      )}
    </div>
  );
}
