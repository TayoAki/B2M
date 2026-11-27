import { addDays, AppState, cycleBounds, diffDays, startOfDay } from './budget';
import { businessMetrics } from './business';

/** Save: put money aside from your paychecks. Make: earn it, mostly from business profit. */
export type GoalKind = 'save' | 'make';
export type Goal = {
  kind: GoalKind;
  targetCents: number;
  deadline: number;
  startedAt: number;
  startCents: number; // already saved, or already earned, when the goal was set
  deposits: { id: string; amountCents: number; ts: number; note: string }[];
};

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
    // Paychecks since the goal started, each one setting aside the "paid to you first" amount.
    let checks = 0;
    let at = now;
    const first = startOfDay(g.startedAt);
    for (let i = 0; i < 400; i++) {
      const { start, end } = cycleBounds(at, state.settings.pay);
      if (end <= first) break;
      checks++;
      at = addDays(start, -1);
    }
    fromPay = checks * state.settings.savingsCents;
  } else if (state.business) {
    fromBusiness = Math.max(0, businessMetrics(state.business, g.startedAt).profit);
  }
  const total = g.startCents + deposits + fromPay + fromBusiness;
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
    deposits,
    daysLeft,
    paychecksLeft,
    perPaycheck: Math.ceil(remaining / Math.max(1, paychecksLeft)),
    perMonth: Math.ceil(remaining / monthsLeft),
    onTrack: total >= expected,
    done: remaining === 0,
    salesNeeded: avgSale > 0 ? Math.ceil(remaining / avgSale) : 0,
    avgSale,
  };
}
