import { addDays, AppState, diffDays, monthlyCost, paychecksPerMonth, runway, startOfDay } from './budget';
import { businessMetrics } from './business';
import { goalProgress } from './goal';
import type { Debt } from './toolsData';

export * from './toolsData';

export const HIGH_INTEREST = 10; // percent APR; above this, pay it down first

/** Monthly money in and out, used by the baseline, emergency fund and windfall tools. */
export function monthly(state: AppState, now: Date = new Date()) {
  const s = state.settings;
  const ppm = paychecksPerMonth(s.pay);
  const bills = state.bills.reduce((t, b) => t + monthlyCost(b), 0);
  const r = runway(state, now);
  const living = Math.round(r.dailyCost * 30.44); // bills plus everyday spending
  const debtMins = state.tools.debts.reduce((t, d) => t + d.minCents, 0);
  return {
    income: Math.round(s.incomeCents * ppm),
    bills,
    living,
    everyday: Math.max(0, living - bills),
    paidFirst: Math.round((s.savingsCents + s.investCents) * ppm),
    sharing: Math.round(s.shareCents * ppm),
    debtMins,
    ppm,
  };
}

/** EYL baseline: the yearly income your current life and goals need, worked backward. */
export function baseline(state: AppState, now: Date = new Date()) {
  const m = monthly(state, now);
  const g = goalProgress(state, now);
  const goalExtra = g && g.goal.kind === 'save' ? Math.max(0, g.perMonth - m.paidFirst) : 0;
  const rows = [
    { id: 'bills', label: 'Bills', amount: m.bills, color: '#8A877E' },
    { id: 'everyday', label: 'Everyday spending', amount: m.everyday, color: '#E8843E' },
    { id: 'first', label: 'Paid to you first', amount: m.paidFirst, color: '#2F6B4F' },
    { id: 'share', label: 'Sharing', amount: m.sharing, color: '#B7791F' },
    { id: 'debt', label: 'Debt payments', amount: state.tools.includeDebtMins ? m.debtMins : 0, color: '#E8543E' },
    { id: 'goal', label: 'Extra for your goal', amount: goalExtra, color: '#3E7BE8' },
  ].filter((r) => r.amount > 0);
  const takeHome = rows.reduce((t, r) => t + r.amount, 0);
  const t = state.tools.taxRate / 100;
  const beforeTaxYear = Math.round((takeHome * 12) / (1 - t));
  return { rows, takeHome, beforeTaxYear, current: m.income, gap: m.income - takeHome };
}

/** Emergency fund: months of living costs the cushion covers, with 1, 3 and 6 month milestones. */
export function emergency(state: AppState, now: Date = new Date()) {
  const m = monthly(state, now);
  const cushion = state.settings.cushionCents;
  const months = m.living > 0 ? cushion / m.living : 0;
  return {
    cushion,
    living: m.living,
    months,
    milestones: [1, 3, 6].map((n) => ({ months: n, target: m.living * n, reached: m.living > 0 && cushion >= m.living * n })),
  };
}

/** Months and interest to pay a debt off at a fixed monthly payment. Infinity if the payment never covers interest. */
export function payoff(balanceCents: number, apr: number, paymentCents: number) {
  if (balanceCents <= 0) return { months: 0, interest: 0 };
  const r = apr / 100 / 12;
  if (r === 0) return { months: Math.ceil(balanceCents / Math.max(1, paymentCents)), interest: 0 };
  if (paymentCents <= balanceCents * r) return { months: Infinity, interest: Infinity };
  const months = Math.ceil(-Math.log(1 - (r * balanceCents) / paymentCents) / Math.log(1 + r));
  return { months, interest: Math.max(0, Math.round(months * paymentCents - balanceCents)) };
}

/** Highest interest first: the order that costs the least overall. */
export const payoffOrder = (debts: Debt[]) => [...debts].filter((d) => d.balanceCents > 0).sort((a, z) => z.apr - a.apr);

/** Giving this calendar year, against the yearly limit (defaults to the sharing amount from every paycheck). */
export function givingYear(state: AppState, now: Date = new Date()) {
  const start = new Date(now.getFullYear(), 0, 1).getTime();
  const given = state.expenses.filter((e) => e.category === 'giving' && e.ts >= start).reduce((t, e) => t + e.amountCents, 0);
  const limit = state.tools.giving.yearLimitCents || Math.round(state.settings.shareCents * paychecksPerMonth(state.settings.pay) * 12);
  return { given, limit, left: limit - given };
}

/** Credit card utilisation as a fraction of total limits. */
export const utilization = (state: AppState) =>
  state.tools.credit.limitCents > 0 ? state.tools.credit.balanceCents / state.tools.credit.limitCents : 0;

export type YearTask = { id: string; title: string; auto?: boolean };
export type YearPhase = { id: string; months: [number, number]; title: string; body: string; tasks: YearTask[] };

/** EYL in a year: twelve months that turn the lessons into habits. */
export const YEAR: YearPhase[] = [
  {
    id: 'p1',
    months: [1, 2],
    title: 'Set goals and habits',
    body: 'Decide what you are working toward and give every paycheck a job.',
    tasks: [
      { id: 'goal', title: 'Set a save or make goal', auto: true },
      { id: 'plan', title: 'Pick your money plan', auto: true },
      { id: 'checkins', title: 'Do four weekly check-ins', auto: true },
    ],
  },
  {
    id: 'p2',
    months: [3, 4],
    title: 'Clean up',
    body: 'Know exactly what you owe and what you pay for.',
    tasks: [
      { id: 'debts', title: 'List your debts', auto: true },
      { id: 'credit', title: 'Check your credit report', auto: true },
      { id: 'subs', title: 'Run the subscription check', auto: true },
      { id: 'change', title: 'Find one way to earn more or spend less' },
    ],
  },
  {
    id: 'p3',
    months: [5, 8],
    title: 'Execute',
    body: 'Put the plan to work, every paycheck.',
    tasks: [
      { id: 'invest', title: 'Invest something every paycheck', auto: true },
      { id: 'cushion', title: 'Build one month of cushion', auto: true },
      { id: 'income', title: 'Make your first side income', auto: true },
    ],
  },
  {
    id: 'p4',
    months: [9, 9],
    title: 'Formal review',
    body: 'Look at the last three paychecks side by side and be honest.',
    tasks: [
      { id: 'review', title: 'Review Insights for the last three paychecks' },
      { id: 'baseline', title: 'Check your baseline income' },
    ],
  },
  {
    id: 'p5',
    months: [10, 11],
    title: 'Adjust',
    body: 'Keep what works, change what does not.',
    tasks: [
      { id: 'adjust', title: 'Adjust your money plan' },
      { id: 'raise', title: 'Raise your savings, your prices or your pay' },
    ],
  },
  {
    id: 'p6',
    months: [12, 12],
    title: 'Reward and reset',
    body: 'Celebrate the wins, then set next year up.',
    tasks: [
      { id: 'celebrate', title: 'Celebrate one win with a planned treat' },
      { id: 'next', title: 'Set next year’s goal' },
    ],
  },
];

/** Which tasks are done, from the app's own data or ticked by hand. */
export function yearProgress(state: AppState, now: Date = new Date()) {
  const y = state.tools.year;
  if (!y) return null;
  const s = state.settings;
  const checkinsSince = s.checkins.filter((w) => w >= startOfDay(y.startedAt).getTime() - 7 * 86400000).length;
  const auto: Record<string, boolean> = {
    goal: !!state.goal,
    plan: s.savingsCents + s.investCents + s.shareCents > 0,
    checkins: checkinsSince >= 4,
    debts: state.tools.debts.length > 0,
    credit: !!state.tools.credit.reportCheckedAt,
    subs: state.bills.some((b) => !!b.reviewedAt),
    invest: s.investCents > 0,
    cushion: emergency(state, now).months >= 1,
    income: !!state.business && businessMetrics(state.business).revenue > 0,
  };
  const isDone = (t: YearTask) => (t.auto && auto[t.id]) || y.done.includes(t.id);
  const all = YEAR.flatMap((p) => p.tasks);
  const month = Math.min(12, Math.floor(diffDays(new Date(y.startedAt), now) / 30.44) + 1);
  const phaseOf = (p: YearPhase) => (month > p.months[1] ? 'past' : month >= p.months[0] ? 'now' : 'next');
  const current = YEAR.find((p) => phaseOf(p) === 'now') ?? YEAR[YEAR.length - 1];
  const startOfMonth = (n: number) => addDays(startOfDay(y.startedAt), Math.round((n - 1) * 30.44));
  return {
    month,
    isDone,
    phaseOf,
    current,
    nextTask: current.tasks.find((t) => !isDone(t)) ?? all.find((t) => !isDone(t)) ?? null,
    done: all.filter(isDone).length,
    total: all.length,
    startOfMonth,
    autoDone: (t: YearTask) => !!(t.auto && auto[t.id]),
  };
}
