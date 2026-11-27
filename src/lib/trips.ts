import { addDays, AppState, cycleBounds, diffDays, startOfDay, Trip, tripShare } from './budget';

/** Where a trip stands: what is saved, what is spent, and the daily number while you are away. */
export function tripSummary(state: AppState, t: Trip, now: Date = new Date()) {
  const today = startOfDay(now);
  const start = startOfDay(t.start);
  const end = startOfDay(t.end);
  const days = Math.max(1, diffDays(start, end) + 1);
  const status: 'upcoming' | 'active' | 'past' = today < start ? 'upcoming' : today > end ? 'past' : 'active';
  const spent = state.expenses.filter((e) => e.tripId === t.id).reduce((s, e) => s + e.amountCents, 0);
  const left = t.budgetCents - spent;

  // Saved so far: the shares of every paycheck up to and including this one.
  const pay = state.settings.pay;
  let saved = 0;
  let paychecksLeft = 0;
  let c = cycleBounds(startOfDay(Math.max(t.createdAt, state.settings.startedAt || t.createdAt)), pay).start;
  const thisCycle = cycleBounds(now, pay).start.getTime();
  for (let i = 0; c < start && i < 120; i++) {
    const share = tripShare(state, t, c);
    if (c.getTime() <= thisCycle) saved += share;
    else if (share > 0) paychecksLeft++;
    c = cycleBounds(c, pay).end;
  }
  if (saved === 0 && status !== 'upcoming') saved = t.budgetCents; // the whole budget came from the paycheck it started in
  const perPaycheck = tripShare(state, t, cycleBounds(now, pay).start);

  const daysLeft = status === 'active' ? diffDays(today, end) + 1 : status === 'upcoming' ? days : 0;
  const spentBeforeToday = state.expenses
    .filter((e) => e.tripId === t.id && e.ts < today.getTime())
    .reduce((s, e) => s + e.amountCents, 0);
  const spentToday = spent - spentBeforeToday;
  const allowanceToday = status === 'active' ? Math.floor((t.budgetCents - spentBeforeToday) / Math.max(1, daysLeft)) : Math.floor(t.budgetCents / days);
  return {
    status,
    days,
    dayNumber: status === 'active' ? diffDays(start, today) + 1 : 0,
    daysLeft,
    daysUntil: status === 'upcoming' ? diffDays(today, start) : 0,
    spent,
    left,
    over: Math.max(0, -left),
    saved: Math.min(saved, t.budgetCents),
    perPaycheck,
    paychecksLeft,
    allowanceToday,
    leftToday: allowanceToday - spentToday,
    spentToday,
  };
}

/** The trip you are on today, if any; expenses logged today go to it by default. */
export const activeTrip = (state: AppState, now: Date = new Date()) =>
  (state.trips ?? []).find((t) => startOfDay(t.start) <= startOfDay(now) && startOfDay(now) <= startOfDay(t.end)) ?? null;

/** The trip a given day falls in. */
export const tripOn = (state: AppState, day: Date) =>
  (state.trips ?? []).find((t) => startOfDay(t.start) <= startOfDay(day) && startOfDay(day) <= startOfDay(t.end)) ?? null;

export const tripEnd = (start: Date, days: number) => addDays(startOfDay(start), Math.max(1, days) - 1);
