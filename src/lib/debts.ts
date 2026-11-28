import { addDays, AppState, Bill, dayIn, startOfDay } from './budget';
import type { Debt } from './toolsData';

/** Payment dates of a debt after `from` up to and including `to`. */
function paymentDates(d: Debt, from: number, to: Date) {
  const out: Date[] = [];
  const start = new Date(from);
  for (let y = start.getFullYear(), m = start.getMonth(); new Date(y, m, 1) <= to && out.length < 600; m++) {
    const date = dayIn(y, m, d.dueDay ?? 1);
    if (date.getTime() > from && date <= to) out.push(date);
  }
  return out;
}

/** Who gets the extra this month: the highest interest debt still owing. */
export function extraTarget(debts: Debt[]) {
  return [...debts].filter((d) => d.balanceCents > 0 && d.dueDay).sort((a, z) => z.apr - a.apr)[0]?.id ?? null;
}

/**
 * Where a debt stands today. Each payment date since the balance was last set takes the payment
 * off, after a month of interest. Correct it any time from a statement and it starts again from there.
 */
export function debtNow(state: AppState, d: Debt, now: Date = new Date()) {
  if (!d.dueDay || !d.asOf) return { balance: d.balanceCents, payments: 0, paidSince: 0, payment: paymentFor(state, d) };
  let bal = d.balanceCents;
  let paid = 0;
  const dates = paymentDates(d, d.asOf, startOfDay(now));
  for (let i = 0; i < dates.length && bal > 0; i++) {
    bal += Math.round((bal * d.apr) / 100 / 12);
    const pay = Math.min(bal, paymentFor(state, d));
    bal -= pay;
    paid += pay;
  }
  return { balance: Math.max(0, bal), payments: dates.length, paidSince: paid, payment: paymentFor(state, d) };
}

/** This month's payment: the minimum, plus the extra if this is the debt the extra goes to. */
export function paymentFor(state: AppState, d: Debt) {
  const extra = extraTarget(state.tools.debts) === d.id ? state.tools.debtExtraCents : 0;
  return d.minCents + extra;
}

/** Debt payments as monthly bills, so they come out of the paycheck they fall in. */
export function debtBills(state: AppState, now: Date = new Date()): Bill[] {
  return (state.tools?.debts ?? [])
    .filter((d) => d.dueDay && d.balanceCents > 0)
    .map((d) => {
      const left = debtNow(state, d, now).balance;
      return { id: `debt-${d.id}`, name: `${d.name} payment`, amountCents: Math.min(left, paymentFor(state, d)), day: d.dueDay!, kind: 'bill' as const, updatedAt: 0, debt: true };
    })
    .filter((b) => b.amountCents > 0);
}

/**
 * When every debt is paid off, paying the minimums plus `extra` a month to the highest interest
 * first, and rolling each paid-off payment into the next. Returns months and total interest.
 */
export function debtFree(debts: Debt[], extra: number) {
  const list = debts.filter((d) => d.balanceCents > 0).map((d) => ({ ...d, bal: d.balanceCents }));
  if (!list.length) return { months: 0, interest: 0 };
  const budget = list.reduce((t, d) => t + d.minCents, 0) + extra;
  let interest = 0;
  for (let m = 1; m <= 600; m++) {
    for (const d of list) {
      const i = Math.round((d.bal * d.apr) / 100 / 12);
      d.bal += i;
      interest += i;
    }
    let money = budget;
    for (const d of list) {
      const pay = Math.min(d.bal, d.minCents, money);
      d.bal -= pay;
      money -= pay;
    }
    for (const d of [...list].sort((a, z) => z.apr - a.apr)) {
      const pay = Math.min(d.bal, money);
      d.bal -= pay;
      money -= pay;
    }
    if (list.every((d) => d.bal <= 0)) return { months: m, interest };
  }
  return { months: Infinity, interest: Infinity };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const monthsLabel = (m: number) =>
  m === Infinity ? 'never at this pace' : m < 12 ? plural(m, 'month') : `${plural(Math.floor(m / 12), 'year')}${m % 12 ? ` ${plural(m % 12, 'month')}` : ''}`;
export const debtFreeDate = (m: number, now: Date = new Date()) => addDays(new Date(now.getFullYear(), now.getMonth() + m, 1), 0);
