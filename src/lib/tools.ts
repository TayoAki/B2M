import { AppState, monthlyCost, paychecksPerMonth, runway } from './budget';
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

export type ChecklistStep = { id: string; title: string; why: string; href: string; group: 'start' | 'next' | 'grow'; manual?: boolean };

/**
 * The money checklist: the steps that make the biggest difference, in order. Most tick themselves
 * off from what is already in the app; the rest are ticked by hand. (Stored in tools.year, which
 * held the old twelve-month plan; its ticks carry over.)
 */
export const CHECKLIST: ChecklistStep[] = [
  { id: 'plan', group: 'start', title: 'Save part of every paycheck', why: 'Even 5% adds up, and it never touches your daily number.', href: '/plan' },
  { id: 'bills', group: 'start', title: 'Add your bills', why: 'So your number is only money you can really spend.', href: '/bills' },
  { id: 'goal', group: 'start', title: 'Pick a goal', why: 'Something to save for keeps the habit going.', href: '/goal' },
  { id: 'debts', group: 'next', title: 'List what you owe', why: 'See which debt to pay first, and when you will be debt-free.', href: '/debts' },
  { id: 'subs', group: 'next', title: 'Check your subscriptions', why: 'Most people find at least one they forgot about.', href: '/audit' },
  { id: 'cushion', group: 'next', title: 'Save one month of costs', why: 'So a surprise bill is an annoyance, not a crisis.', href: '/emergency' },
  { id: 'checkins', group: 'next', title: 'Do four weekly check-ins', why: 'Thirty seconds a week to look back at how it went.', href: '/checkin' },
  { id: 'credit', group: 'next', title: 'Check your credit report', why: 'It is free, and a mistake on it can cost you.', href: '/credit' },
  { id: 'invest', group: 'grow', title: 'Invest a little every paycheck', why: 'Over years, time does most of the work.', href: '/plan' },
  { id: 'review', group: 'grow', manual: true, title: 'Look back at your last three paychecks', why: 'Spot what changed, then adjust your plan.', href: '/insights' },
  { id: 'raise', group: 'grow', manual: true, title: 'Raise your savings once a year', why: 'After a raise or a paid-off debt, save some of the difference.', href: '/plan' },
];

/** Which steps are done: from the app's own data, or ticked by hand. */
export function checklist(state: AppState, now: Date = new Date()) {
  const s = state.settings;
  const ticked = state.tools.year?.done ?? [];
  const auto: Record<string, boolean> = {
    plan: s.savingsCents + s.investCents + s.shareCents > 0,
    bills: state.bills.length > 0,
    goal: !!state.goal,
    debts: state.tools.debts.length > 0,
    subs: state.bills.some((b) => !!b.reviewedAt),
    cushion: emergency(state, now).months >= 1,
    checkins: s.checkins.length >= 4,
    credit: !!state.tools.credit.reportCheckedAt,
    invest: s.investCents > 0,
  };
  const isAuto = (st: ChecklistStep) => !!auto[st.id];
  const isDone = (st: ChecklistStep) => isAuto(st) || ticked.includes(st.id);
  const done = CHECKLIST.filter(isDone).length;
  return { isDone, isAuto, done, total: CHECKLIST.length, next: CHECKLIST.find((st) => !isDone(st)) ?? null, started: !!state.tools.year };
}
