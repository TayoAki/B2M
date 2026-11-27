export type Settings = {
  currency: string;
  incomeCents: number;
  payday: number; // day of month the cycle starts on (1-31, clamped to month length)
  savingsCents: number;
  onboarded: boolean;
  lastCategory: string;
};
export type Bill = { id: string; name: string; amountCents: number; day: number };
export type Expense = { id: string; amountCents: number; category: string; note: string; ts: number };
export type AppState = { settings: Settings; bills: Bill[]; expenses: Expense[] };

export const DEFAULT_STATE: AppState = {
  settings: {
    currency: '$',
    incomeCents: 0,
    payday: 1,
    savingsCents: 0,
    onboarded: false,
    lastCategory: 'food',
  },
  bills: [],
  expenses: [],
};

const DAY = 86400000;

export const startOfDay = (d: Date | number) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
export const diffDays = (a: Date, b: Date) =>
  Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const paydayIn = (y: number, m: number, payday: number) =>
  new Date(y, m, Math.min(payday, daysInMonth(y, m)));

/** Current pay cycle as [start, end). */
export function cycleBounds(now: Date, payday: number) {
  const today = startOfDay(now);
  const y = today.getFullYear();
  const m = today.getMonth();
  const thisMonth = paydayIn(y, m, payday);
  const start = today >= thisMonth ? thisMonth : paydayIn(y, m - 1, payday);
  const end = paydayIn(start.getFullYear(), start.getMonth() + 1, payday);
  return { start, end };
}

export function computeBudget(state: AppState, now: Date = new Date()) {
  const { settings, bills, expenses } = state;
  const { start, end } = cycleBounds(now, settings.payday);
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const daysTotal = Math.max(1, diffDays(start, end));
  const daysLeft = Math.max(1, diffDays(today, end)); // includes today
  const billsTotal = bills.reduce((s, b) => s + b.amountCents, 0);
  const spendable = settings.incomeCents - billsTotal - settings.savingsCents;

  let spentCycle = 0;
  let spentToday = 0;
  for (const e of expenses) {
    if (e.ts >= start.getTime() && e.ts < end.getTime()) {
      spentCycle += e.amountCents;
      if (e.ts >= today.getTime() && e.ts < tomorrow.getTime()) spentToday += e.amountCents;
    }
  }
  // Today's allowance re-balances every morning: whatever is left, split over the days left.
  const allowanceToday = Math.floor((spendable - (spentCycle - spentToday)) / daysLeft);
  const leftToday = allowanceToday - spentToday;
  const leftCycle = spendable - spentCycle;
  const tomorrowAllowance = daysLeft > 1 ? Math.floor(leftCycle / (daysLeft - 1)) : 0;

  return {
    start,
    end,
    daysTotal,
    daysLeft,
    billsTotal,
    spendable,
    spentCycle,
    spentToday,
    allowanceToday,
    leftToday,
    leftCycle,
    tomorrowAllowance,
    baseDaily: Math.floor(spendable / daysTotal),
  };
}

export function fmtParts(cents: number, currency: string) {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = (abs % 100).toString().padStart(2, '0');
  return { sign: neg ? '-' : '', currency, whole, frac };
}
export function fmt(cents: number, currency: string, opts: { trim?: boolean } = {}) {
  const p = fmtParts(cents, currency);
  const tail = opts.trim && p.frac === '00' ? '' : `.${p.frac}`;
  return `${p.sign}${p.currency}${p.whole}${tail}`;
}

/** Parse user text like "12.5" or "1,200" into cents. Returns 0 for junk. */
export function parseCents(text: string) {
  const n = parseFloat(text.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
export const centsToInput = (cents: number) =>
  cents === 0 ? '' : (cents / 100).toFixed(2).replace(/\.00$/, '');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const shortDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
export const longDate = (d: Date) => `${WEEKDAYS[d.getDay()]}, ${shortDate(d)}`;
export function dayLabel(ts: number, now: Date = new Date()) {
  const n = diffDays(new Date(ts), now);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  return longDate(new Date(ts));
}
export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function toCsv(state: AppState) {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [...state.expenses]
    .sort((a, b) => a.ts - b.ts)
    .map((e) =>
      [new Date(e.ts).toISOString(), (e.amountCents / 100).toFixed(2), esc(e.category), esc(e.note)].join(','),
    );
  return ['date,amount,category,note', ...rows].join('\n');
}
