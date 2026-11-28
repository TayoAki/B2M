import { allBills, AppState, diffDays, monthlyCost, paychecksPerMonth, startOfDay } from './budget';

/** Spending you cannot skip for long. Everything else is what makes life yours. */
export const ESSENTIAL = new Set(['groceries', 'transport', 'health', 'home']);
const WINDOW_DAYS = 90;
const MONTH_DAYS = 30.44;

export type CostLine = { label: string; cents: number };
export type Costs = {
  /** Bills, debt payments and the essentials: the least a month can cost. */
  getBy: number;
  getByLines: CostLine[];
  /** A month the way you live now, including what you save. */
  beYou: number;
  beYouLines: CostLine[];
  /** This calendar month at your current pace. */
  month: { name: string; spent: number; forecast: number; day: number; days: number; weekly: number };
  /** Days of logged spending behind the numbers (at most 90). Under 7 means spending is not counted yet. */
  days: number;
};

/**
 * What a month costs, from your own bills and logging: the least you can get by on, what your
 * life costs now, and where this month is heading. Trip and fund spending is left out, since it
 * comes from money already put away.
 */
export function monthlyCosts(state: AppState, now: Date = new Date()): Costs {
  const today = startOfDay(now);
  const first = state.expenses.reduce((m, e) => Math.min(m, e.ts), Infinity);
  const began = startOfDay(Math.min(state.settings.startedAt || now.getTime(), first));
  const days = Math.max(1, Math.min(WINDOW_DAYS, diffDays(began, today) + 1));
  const from = today.getTime() - (days - 1) * 864e5;
  const daily = (e: { tripId?: string; fundId?: string }) => !e.tripId && !e.fundId;

  let essential = 0;
  let other = 0;
  for (const e of state.expenses) {
    if (e.ts < from || !daily(e) || e.category === 'giving') continue;
    if (ESSENTIAL.has(e.category)) essential += e.amountCents;
    else other += e.amountCents;
  }
  const counted = days >= 7;
  const perMonth = (c: number) => (counted ? Math.round((c / days) * MONTH_DAYS) : 0);

  const bills = allBills(state);
  const needBills = bills.filter((b) => b.kind !== 'subscription').reduce((s, b) => s + monthlyCost(b), 0);
  const subs = bills.filter((b) => b.kind === 'subscription').reduce((s, b) => s + monthlyCost(b), 0);
  // Debts with no payment day still have a minimum to pay.
  const debtMins = state.tools.debts.filter((d) => d.balanceCents > 0 && !d.dueDay).reduce((s, d) => s + d.minCents, 0);
  const s = state.settings;
  const saved = Math.round((s.savingsCents + s.investCents + s.shareCents) * paychecksPerMonth(s.pay));

  const getByLines = [
    { label: 'Bills', cents: needBills },
    { label: 'Debt minimums', cents: debtMins },
    { label: 'Groceries, getting around, health, home', cents: perMonth(essential) },
  ].filter((l) => l.cents > 0);
  const getBy = getByLines.reduce((t, l) => t + l.cents, 0);
  const beYouLines = [
    { label: 'Getting by', cents: getBy },
    { label: 'Subscriptions', cents: subs },
    { label: 'Eating out, fun, shopping and the rest', cents: perMonth(other) },
    { label: 'Saved for you', cents: saved },
  ].filter((l) => l.cents > 0);
  const beYou = beYouLines.reduce((t, l) => t + l.cents, 0);

  // This month: logged spending so far plus every bill due in it, with spending kept at its pace.
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthDays = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const day = today.getDate();
  const spentMonth = state.expenses.filter((e) => e.ts >= monthStart.getTime() && daily(e)).reduce((t, e) => t + e.amountCents, 0);
  const sinceStart = Math.max(1, Math.min(day, diffDays(began, today) + 1));
  const pace = spentMonth / sinceStart;
  const forecast = Math.round(pace * monthDays + needBills + subs);
  return {
    getBy,
    getByLines,
    beYou,
    beYouLines,
    month: { name: today.toLocaleDateString(undefined, { month: 'long' }), spent: spentMonth, forecast, day, days: monthDays, weekly: Math.round(pace * 7) },
    days,
  };
}
