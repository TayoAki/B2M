import { addDays, AppState, billsIn, computeBudget, cycleBounds, diffDays, startOfDay } from './budget';
import { businessMetrics } from './business';
import { portfolioSummary } from './portfolio';

/** Save: put money aside from your paychecks. Make: earn it, mostly from business profit. */
export type GoalKind = 'save' | 'make';
export type Goal = {
  kind: GoalKind;
  targetCents: number;
  deadline: number;
  startedAt: number;
  startCents: number; // already saved, or already earned, when the goal was set
  deposits: { id: string; amountCents: number; ts: number; note: string }[];
  /** Saved from paychecks at earlier "paid to you first" amounts, before the current one took over. */
  payBank?: number;
  /** When the current amount started counting (a payday). */
  payFrom?: number;
  /** Recalculate the amount each payday to stay on track. */
  autoAdjust?: boolean;
  /** Start of the pay cycle last adjusted, so it happens once per payday. */
  adjustedCycle?: number;
  lastAdjust?: { from: number; to: number; ts: number; seen: boolean };
  /** Save goals: add what your investments are worth today. */
  countInvestments?: boolean;
};

/** Pay cycles from the one containing `from` up to today's (included or not). */
function paychecksSince(state: AppState, from: number, now: Date, includeCurrent: boolean) {
  let checks = 0;
  let at = now;
  const first = startOfDay(from);
  for (let i = 0; i < 400; i++) {
    const { start, end } = cycleBounds(at, state.settings.pay);
    if (end <= first) break;
    if (i > 0 || includeCurrent) checks++;
    at = addDays(start, -1);
  }
  return checks;
}

/** Paydays from the one after `from` up to and including `until`. */
function paydaysBetween(state: AppState, from: Date, until: Date) {
  let n = 0;
  let d = cycleBounds(from, state.settings.pay).end;
  while (d <= until && n < 400) {
    n++;
    d = cycleBounds(d, state.settings.pay).end;
  }
  return n;
}

export function goalProgress(state: AppState, now: Date = new Date()) {
  const g = state.goal;
  if (!g) return null;
  const deposits = g.deposits.reduce((s, d) => s + d.amountCents, 0);
  let fromPay = 0;
  let fromBusiness = 0;
  if (g.kind === 'save') {
    // Earlier amounts are banked; the current amount counts for each paycheck since it took over.
    fromPay = (g.payBank ?? 0) + paychecksSince(state, Math.max(g.startedAt, g.payFrom ?? 0), now, true) * state.settings.savingsCents;
  } else if (state.business) {
    fromBusiness = Math.max(0, businessMetrics(state.business, g.startedAt).profit);
  }
  const fromInvesting = g.kind === 'save' && g.countInvestments ? portfolioSummary(state, now).total : 0;
  const total = g.startCents + deposits + fromPay + fromBusiness + fromInvesting;
  const remaining = Math.max(0, g.targetCents - total);
  const deadline = new Date(g.deadline);
  const daysLeft = Math.max(0, diffDays(now, deadline));
  const paychecksLeft = paydaysBetween(state, now, deadline);
  const monthsLeft = Math.max(1, daysLeft / 30.44);
  const span = Math.max(1, diffDays(new Date(g.startedAt), deadline));
  const elapsed = Math.min(span, Math.max(0, diffDays(new Date(g.startedAt), now)));
  const expected = g.startCents + ((g.targetCents - g.startCents) * elapsed) / span;
  const avgSale = state.business ? businessMetrics(state.business).avgSale : 0;
  return {
    goal: g,
    total,
    remaining,
    pct: Math.min(1, total / Math.max(1, g.targetCents)),
    fromPay,
    fromBusiness,
    fromInvesting,
    deposits,
    daysLeft,
    paychecksLeft,
    // This paycheck plus every one until the deadline; this paycheck's set-aside is not yet "earned" toward it.
    // Rounded up to whole dollars so every screen shows the same figure.
    perPaycheck:
      Math.ceil(
        Math.max(0, g.targetCents - (total - (g.kind === 'save' ? state.settings.savingsCents : 0))) / (paychecksLeft + 1) / 100,
      ) * 100,
    perMonth: Math.ceil(remaining / monthsLeft / 100) * 100,
    onTrack: total >= expected,
    done: remaining === 0,
    /** The date has passed and the target was not reached. */
    expired: remaining > 0 && startOfDay(deadline) <= startOfDay(now),
    salesNeeded: avgSale > 0 ? Math.ceil(remaining / avgSale) : 0,
    avgSale,
  };
}

/**
 * Banks what earlier paychecks set aside before the amount changes, so raising
 * or lowering it never rewrites past progress. The new amount counts from this paycheck.
 */
export function rebaseGoal(state: AppState, now: Date = new Date(), scheduleChange = false): Goal | null {
  const g = state.goal;
  if (!g || g.kind !== 'save') return g;
  const before = paychecksSince(state, Math.max(g.startedAt, g.payFrom ?? 0), now, false);
  const { start } = cycleBounds(now, state.settings.pay);
  return {
    ...g,
    payBank: (g.payBank ?? 0) + before * state.settings.savingsCents,
    // After a schedule change the new paydays count from today, so no paycheck is counted twice.
    payFrom: Math.max(scheduleChange ? startOfDay(now).getTime() : start.getTime(), g.startedAt),
  };
}

/** The most a goal may take from one paycheck: 70% of what is left after bills, investing and sharing. */
export function maxForGoal(state: AppState, now: Date = new Date()) {
  const s = state.settings;
  const { start, end } = cycleBounds(now, s.pay);
  const bills = billsIn(state.bills, start, end).reduce((t, d) => t + d.bill.amountCents, 0);
  const free = s.incomeCents - bills - s.investCents - s.shareCents;
  return Math.max(0, Math.floor((free * 0.7) / 100) * 100);
}

/** What "paid to you first" would be to finish on time, capped at what fits. */
export function goalPlan(state: AppState, now: Date = new Date()) {
  const p = goalProgress(state, now);
  if (!p || p.goal.kind !== 'save' || p.expired) return null;
  const needed = p.perPaycheck;
  const cap = maxForGoal(state, now);
  const amount = Math.min(needed, cap);
  const current = state.settings.savingsCents;
  const before = computeBudget(state, now);
  const after = computeBudget({ ...state, settings: { ...state.settings, savingsCents: amount } }, now);
  return { needed, cap, amount, capped: needed > cap, current, change: amount - current, before, after, done: p.done };
}
