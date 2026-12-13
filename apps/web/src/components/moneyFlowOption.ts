import type { HouseholdResponse, Summary } from '@bank-piggy/contracts';
import type { EChartsOption } from 'echarts';
import {
  centerPayroll,
  flowCategoryCapacity,
  flowHub,
  flowNode,
  moneyFlowChartOption,
  type FlowColorReader,
  type FlowGraph,
  type FlowNode,
} from './moneyFlowChart.ts';
import { HOUSEHOLD_SCOPE, expenseAmount } from '../features/plan/format.ts';
import { flowPayroll } from './moneyFlowPayroll.ts';
import { compactFlowCategories } from './moneyFlowCategories.ts';

export interface MoneyFlowProps {
  readonly data: HouseholdResponse;
  readonly summary: Summary;
  readonly scope: string;
  readonly factor: number;
  readonly yearly: boolean;
}
const GROSS = 'gross-pay';
const HUB = 'plan-hub';
const FLOW_SERIES_ID = 'planned-money-flow';

/**
 * Names income separately from a plan total that also contains a shortfall source.
 * @param props Canonical selected summary and period scale.
 * @param gross Gross salary when available.
 * @param graph Sources already added to the graph.
 * @param color Chart color token reader.
 * @returns Central bar with a complete amount above its geometry.
 */
function incomeHub(
  props: MoneyFlowProps,
  gross: number,
  graph: FlowGraph,
  color: FlowColorReader,
): FlowNode {
  const shortfall = props.summary.monthlyRemainingCents < 0;
  const amount = shortfall
    ? graph.links.reduce((sum, link) => sum + (link.target === HUB ? link.value : 0), 0)
    : props.summary.monthlyTakeHomeCents;
  const label = shortfall
    ? 'Plan total'
    : gross
      ? 'Take-home pay'
      : props.scope === HOUSEHOLD_SCOPE && props.data.household.members.length > 1
        ? 'Combined income'
        : 'Income';
  return flowHub({ id: HUB, label }, amount, {
    factor: props.factor,
    color: color('taupe'),
  });
}

/**
 * Adds a terminal allocation with its exact cents and display label.
 * @param graph Mutable chart graph.
 * @param node Internal node identifier and visible label.
 * @param amount Amount in integer cents.
 * @param source Pay stage that funds this allocation.
 */
function addAllocation(graph: FlowGraph, node: FlowNode, amount: number, source: string) {
  graph.nodes.push(node);
  graph.links.push({ source, target: node.name, value: amount });
}

/**
 * Builds income sources, including an explicit funding gap when the plan is overallocated.
 * @param props Component values and event handlers.
 * @param payroll Selected pay sources and deductions.
 * @param graph Mutable chart graph.
 * @param color Chart color token reader.
 */
function addSources(
  props: MoneyFlowProps,
  payroll: ReturnType<typeof flowPayroll>,
  graph: FlowGraph,
  color: FlowColorReader,
) {
  const { sources, gross } = payroll;
  const target = gross ? GROSS : HUB;
  sources.forEach(({ member, net, gross: salary }, index) => {
    const amount = gross ? salary : net;
    if (amount <= 0) return;
    graph.nodes.push(
      flowNode({ id: member.id, label: member.name }, amount, {
        factor: props.factor,
        color: color(index === 0 ? 'orange' : 'gold'),
      }),
    );
    graph.links.push({ source: member.id, target, value: amount });
  });
  if (gross) {
    graph.nodes.push(
      flowHub({ id: GROSS, label: 'Gross pay' }, gross, {
        factor: props.factor,
        color: color('gold'),
      }),
    );
    graph.links.push({ source: GROSS, target: HUB, value: props.summary.monthlyTakeHomeCents });
  }
  if (props.summary.monthlyRemainingCents >= 0) return;
  const shortfall = -props.summary.monthlyRemainingCents;
  graph.nodes.push(
    flowNode({ id: 'plan-shortfall', label: 'Plan shortfall' }, shortfall, {
      factor: props.factor,
      color: color('danger'),
    }),
  );
  graph.links.push({ source: 'plan-shortfall', target: HUB, value: shortfall });
}

/**
 * Groups exact server-owned expense shares by category for a readable flow.
 * @param props Component values and event handlers.
 * @param capacity Number of rows available for expense categories.
 * @returns Expense rows for the diagram and its text equivalent.
 */
function expenseRows(props: MoneyFlowProps, capacity: number) {
  const categories = new Map<string, number>();
  props.data.household.expenses.forEach((expense) => {
    const amount = expenseAmount(expense, props.data, props.scope);
    if (amount > 0)
      categories.set(expense.category, (categories.get(expense.category) ?? 0) + amount);
  });
  const shades = ['orange', 'gold', 'taupe', 'pink'];
  const rows = compactFlowCategories(
    [...categories].map(([label, amount]) => ({ id: `category-${label}`, label, amount })),
    capacity,
  );
  return rows.map((row, index) => ({ ...row, color: shades[index % shades.length] ?? 'taupe' }));
}

/** Separates payroll and cash allocations before rendering either representation.
 * @param props Selected plan and period.
 * @param height Available height. The text breakdown keeps every category.
 * @returns Payroll and exact cash allocations.
 */
export function planRows(props: MoneyFlowProps, height = Number.POSITIVE_INFINITY) {
  const payroll = flowPayroll(props);
  const allocations = [
    { id: 'plan-ira', label: 'Roth IRA', amount: payroll.ira, color: 'sage' },
    {
      id: 'plan-goals',
      label: 'Goals',
      amount: props.summary.monthlyGoalsCents - payroll.ira,
      color: 'sage',
    },
    {
      id: 'plan-remaining',
      label: 'Left to plan',
      amount: props.summary.monthlyRemainingCents,
      color: 'walnut-soft',
    },
  ].filter((row) => row.amount > 0);
  const reserved = allocations.length + payroll.deductions.length;
  const capacity = flowCategoryCapacity(height, reserved);
  return { payroll, cash: [...expenseRows(props, capacity), ...allocations] };
}

/** Renders the same planned allocations as the narrow-screen breakdown.
 * @param props Selected plan.
 * @param color Theme token reader.
 * @param height Available chart height.
 * @returns Chart with payroll deductions grouped below take-home allocations.
 */
export function moneyFlowOption(
  props: MoneyFlowProps,
  color: FlowColorReader,
  height: number,
): EChartsOption {
  const graph: FlowGraph = { nodes: [], links: [] };
  const { payroll, cash } = planRows(props, height);
  addSources(props, payroll, graph, color);
  graph.nodes.push(incomeHub(props, payroll.gross, graph, color));
  for (const { source, rows } of [
    { source: HUB, rows: cash },
    { source: GROSS, rows: payroll.deductions },
  ]) {
    for (const row of rows) {
      addAllocation(
        graph,
        flowNode(row, row.amount, { factor: props.factor, color: color(row.color) }),
        row.amount,
        source,
      );
    }
  }
  const layout = payroll.gross ? centerPayroll(graph, height, cash.length) : graph;
  return moneyFlowChartOption(layout, color, props.factor, FLOW_SERIES_ID);
}
