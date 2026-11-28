import type { QuizAnswers } from './quiz';
import type { Business } from './business';
import type { Goal } from './goal';
import { DEFAULT_TOOLS, type Tools } from './toolsData';
import { DEFAULT_STREAK, type StreakState } from './streakData';
import { DEFAULT_NOTIFY, type NotifyPrefs } from './notifyData';
import { DEFAULT_PORTFOLIO, type Portfolio } from './portfolioData';
import type { Category } from './categories';
import { debtBills } from './debts';
import { householdView, myShare, type Household } from './householdData';

/** How often money comes in. Income and savings are amounts per paycheck. */
export type PaySchedule =
  | { kind: 'monthly'; day: number } // 31 means the last day of the month
  | { kind: 'semimonthly' } // the 15th and the last day of the month
  | { kind: 'biweekly'; anchor: number }; // any one payday, as a timestamp

export type Settings = {
  currency: string;
  incomeCents: number; // take-home per paycheck
  pay: PaySchedule;
  savingsCents: number; // paid to yourself first, per paycheck
  investCents: number; // set aside to invest, per paycheck
  shareCents: number; // set aside for giving, per paycheck
  cushionCents: number; // savings already in the bank
  onboarded: boolean;
  startedAt: number;
  lastCategory: string;
  checkins: number[]; // start-of-week timestamps of finished weekly check-ins
  otherIncome: IncomeSource[]; // side jobs, owner's pay, benefits: each lands on its own paydays
  smoothBills: boolean; // a lighter paycheck holds money back for a paycheck its bills would sink
  snoozed?: Record<string, number>; // suggestion key -> hidden until this time
  /** "varies": incomeCents is a baseline to budget on; extra goes to a buffer that tops up short paychecks. */
  incomeKind?: 'steady' | 'varies';
  /** When a shared budget was deleted by the other phone, to say so once. */
  householdEndedAt?: number;
  /** An invite code from a link, kept until you join or dismiss it. */
  pendingInvite?: string;
  /** One-tap buttons you saved for things you buy often. */
  quickAdds?: { id: string; label: string; amountCents: number; category: string; note: string }[];
  /** Learned quick adds you removed, by their key, so they do not come back. */
  hiddenQuickAdds?: string[];
  /** The newest partner note you have seen on Today. */
  notesSeenAt?: number;
  /** What actually came in, for paychecks that were different, keyed by the start of the pay cycle. */
  paychecks?: Record<string, number>;
  /** What you want help with. Missing means everything, for people who set up before this existed. */
  features?: Features;
  customCategories?: Category[];
  hiddenCategories?: string[]; // built-in categories the user does not use
  /** The last payment the bank showed for each bill: bill id -> when and how much. */
  billsPaid?: Record<string, { at: number; cents: number }>;
  /** Get set up items done or dismissed on Today. */
  setupDone?: string[];
  /** A bank was connected at least once. */
  bankConnected?: boolean;
  /** Answers to the first-run questions, used to order suggestions. */
  quiz?: QuizAnswers;
};
/** Money that comes in besides the main paycheck. */
export type IncomeSource = { id: string; name: string; amountCents: number; pay: PaySchedule; business?: boolean };
/** What to do with what was left when a paycheck ended. */
export type Rollover = { choice: 'goal' | 'cushion' | 'spend' | 'keep'; amountCents: number; at: number };
export type BillKind = 'bill' | 'subscription';
export type Bill = {
  id: string;
  name: string;
  amountCents: number;
  day: number; // day of the month it is due (29-31 fall back to the last day)
  /** Months between due dates: 1 monthly (the default), 3 quarterly, 6 twice a year, 12 yearly. */
  every?: BillEvery;
  /** Weekly bills: due every 1 or 2 weeks from `anchor`, one of its due dates. */
  everyWeeks?: 1 | 2;
  anchor?: number;
  /** For bills not due every month: a month (0-11) it is due in. */
  month?: number;
  kind: BillKind;
  updatedAt: number; // last time the amount changed
  reviewedAt?: number; // last subscription check
  /** Made from a debt with a payment day; edited on the Debts screen, not as a bill. */
  debt?: boolean;
};
export type Features = { business: boolean; investing: boolean; travel: boolean; together: boolean };
export const ALL_FEATURES: Features = { business: true, investing: true, travel: true, together: true };
export const FEATURE_LIST: { id: keyof Features; title: string; body: string; icon: 'briefcase-outline' | 'trending-up-outline' | 'airplane-outline' | 'people-outline' }[] = [
  { id: 'business', title: 'A side business', body: 'A simple pipeline from marketing to repeat customers, profit and taxes.', icon: 'briefcase-outline' },
  { id: 'investing', title: 'Investing and FIRE', body: 'Crypto with live prices, stocks, your 401(k), and when work becomes optional.', icon: 'trending-up-outline' },
  { id: 'travel', title: 'Travel', body: 'Save up for trips, then spend from a trip budget while you are away.', icon: 'airplane-outline' },
  { id: 'together', title: 'Budgeting with a partner', body: 'Share spending with one person, see who owes who, settle up.', icon: 'people-outline' },
];
export const featuresOf = (s: Settings): Features => ({ ...ALL_FEATURES, ...(s.features ?? {}) });

export type BillEvery = 1 | 3 | 6 | 12;
export const BILL_EVERY: { id: BillEvery; label: string; short: string }[] = [
  { id: 1, label: 'Every month', short: 'a month' },
  { id: 3, label: 'Every 3 months', short: 'a quarter' },
  { id: 6, label: 'Twice a year', short: 'every 6 months' },
  { id: 12, label: 'Once a year', short: 'a year' },
];
export const everyOf = (b: Bill): BillEvery => (b.every && b.every > 1 ? b.every : 1);
/** What a bill costs a month on average: a $1,200 yearly bill is $100 a month. */
export const monthlyCost = (b: Bill) => (b.everyWeeks ? Math.round((b.amountCents * 52) / 12 / b.everyWeeks) : Math.round(b.amountCents / everyOf(b)));
const dueMonth = (b: Bill, y: number, m: number) => {
  const every = everyOf(b);
  return every === 1 || (((y * 12 + m - (b.month ?? 0)) % every) + every) % every === 0;
};

export type Expense = { id: string; amountCents: number; category: string; note: string; ts: number; tripId?: string; fundId?: string; shared?: boolean; /** The bank transaction this is, once matched or added from the bank inbox. */ bankId?: string };

/**
 * A sinking fund: money set aside a little each paycheck for something you know is coming.
 * "By a date" spreads a target over the paychecks before it; "every paycheck" puts in a fixed
 * amount, optionally until a cap. Spending from a fund comes out of it, not the daily number.
 */
export type Fund = {
  id: string;
  name: string;
  icon: string;
  mode: 'date' | 'steady';
  targetCents: number; // date: what you need by then; steady: a cap, 0 for none
  dueDate?: number; // date mode
  perPaycheckCents: number; // steady mode
  createdAt: number;
  moves: { id: string; amountCents: number; ts: number; note: string }[]; // money added (+) or taken out (-) by hand
  paused?: boolean;
  /** Closed funds stop saving after this time but keep their history, so past paychecks never change. */
  closedAt?: number;
};

/** A trip: saved up over the paychecks before it, then spent from its own budget. */
export type Trip = {
  id: string;
  name: string;
  start: number; // first day, midnight
  end: number; // last day, midnight
  budgetCents: number;
  createdAt: number;
};
/** Something you want to buy, parked for 48 or 72 hours before you decide. */
export type WishItem = {
  id: string;
  name: string;
  amountCents: number;
  category: string;
  addedAt: number;
  waitHours: number;
  status: 'waiting' | 'bought' | 'skipped';
  decidedAt?: number;
  toGoal?: boolean;
};
export type AppState = {
  portfolio: Portfolio;
  trips: Trip[];
  funds: Fund[];
  household: Household | null;
  settings: Settings;
  bills: Bill[];
  expenses: Expense[];
  wishlist: WishItem[];
  rollovers: Record<string, Rollover>; // keyed by the start of the paycheck that ended
  goal: Goal | null;
  business: Business | null;
  tools: Tools;
  streak: StreakState;
  notify: NotifyPrefs;
};

export const DEFAULT_STATE: AppState = {
  portfolio: DEFAULT_PORTFOLIO,
  trips: [],
  funds: [],
  household: null,
  settings: {
    currency: '$',
    incomeCents: 0,
    pay: { kind: 'semimonthly' },
    savingsCents: 0,
    investCents: 0,
    shareCents: 0,
    cushionCents: 0,
    onboarded: false,
    startedAt: 0,
    lastCategory: 'food',
    checkins: [],
    otherIncome: [],
    smoothBills: true,
  },
  bills: [],
  expenses: [],
  wishlist: [],
  rollovers: {},
  goal: null,
  business: null,
  tools: DEFAULT_TOOLS,
  streak: DEFAULT_STREAK,
  notify: DEFAULT_NOTIFY,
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
export const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
/** A day of the month, falling back to the last day in shorter months. */
export const dayIn = (y: number, m: number, day: number) => new Date(y, m, Math.min(day, daysInMonth(y, m)));
export const sameDay = (a: Date, b: Date) => diffDays(a, b) === 0;

/** Monday of the week containing d. */
export const startOfWeek = (d: Date | number) => {
  const x = startOfDay(d);
  return addDays(x, -((x.getDay() + 6) % 7));
};

/** Current pay cycle as [start, end): from the last payday up to the next one. */
export function cycleBounds(now: Date, pay: PaySchedule) {
  const today = startOfDay(now);
  const y = today.getFullYear();
  const m = today.getMonth();
  if (pay.kind === 'semimonthly') {
    const mid = new Date(y, m, 15);
    const last = new Date(y, m, daysInMonth(y, m));
    if (today >= last) return { start: last, end: new Date(y, m + 1, 15) };
    if (today >= mid) return { start: mid, end: last };
    return { start: new Date(y, m, 0), end: mid };
  }
  if (pay.kind === 'biweekly') {
    const anchor = startOfDay(pay.anchor);
    const k = Math.floor(diffDays(anchor, today) / 14);
    const start = addDays(anchor, 14 * k);
    return { start, end: addDays(start, 14) };
  }
  const thisMonth = dayIn(y, m, pay.day);
  const start = today >= thisMonth ? thisMonth : dayIn(y, m - 1, pay.day);
  return { start, end: dayIn(start.getFullYear(), start.getMonth() + 1, pay.day) };
}

/** The next n paydays after today. */
export function nextPaydays(now: Date, pay: PaySchedule, n: number) {
  const out: Date[] = [];
  let d = cycleBounds(now, pay).end;
  while (out.length < n) {
    out.push(d);
    d = cycleBounds(d, pay).end;
  }
  return out;
}

export function describePay(pay: PaySchedule) {
  if (pay.kind === 'semimonthly') return 'Twice a month, on the 15th and last day';
  if (pay.kind === 'biweekly') return `Every other ${WEEKDAYS[new Date(pay.anchor).getDay()]}`;
  return pay.day >= 31 ? 'Monthly, on the last day' : `Monthly, on the ${ordinal(pay.day)}`;
}

/** Dates a bill falls due inside [start, end). */
/** Due dates of a weekly bill in [start, end). */
function weeklyDates(bill: Bill, start: Date, end: Date) {
  const step = 7 * (bill.everyWeeks ?? 1);
  const anchor = startOfDay(bill.anchor ?? start.getTime());
  const out: Date[] = [];
  // First due date on or after the start, counting in whole days so daylight saving cannot shift it.
  let k = Math.ceil(diffDays(anchor, startOfDay(start)) / step);
  for (let d = addDays(anchor, k * step); d < end; d = addDays(anchor, ++k * step)) if (d >= start) out.push(d);
  return out;
}

export function billDates(bill: Bill, start: Date, end: Date) {
  if (bill.everyWeeks) return weeklyDates(bill, start, end);
  const out: Date[] = [];
  for (let y = start.getFullYear(), m = start.getMonth(); new Date(y, m, 1) < end; m++) {
    if (!dueMonth(bill, y, m)) continue;
    const d = dayIn(y, m, bill.day);
    if (d >= start && d < end) out.push(d);
  }
  return out;
}

/** The next time a bill is due, today included. */
export function nextDue(bill: Bill, now: Date = new Date()) {
  const today = startOfDay(now);
  if (bill.everyWeeks) return weeklyDates(bill, today, addDays(today, 15))[0] ?? today;
  for (let i = 0; i <= 13; i++) {
    const y = today.getFullYear();
    const m = today.getMonth() + i;
    if (!dueMonth(bill, y, m)) continue;
    const d = dayIn(y, m, bill.day);
    if (d >= today) return d;
  }
  return dayIn(today.getFullYear(), today.getMonth() + 1, bill.day);
}

/**
 * Saving ahead for bills that are not monthly. Each pay cycle belongs to the next due date on or
 * after it starts, and every cycle in that stretch sets aside an equal share, so a yearly bill never
 * lands on one paycheck. Cycles before you started tracking could not save, so they do not count.
 */
export function plannedIn(state: AppState, start: Date, end: Date) {
  const pay = state.settings.pay;
  const beganCycle = cycleBounds(startOfDay(state.settings.startedAt || start.getTime()), pay).start;
  const items: { id: string; name: string; amountCents: number; totalCents: number; due: Date; kind: 'bill' | 'trip' | 'fund' }[] = [];
  for (const b of state.bills) {
    const every = everyOf(b);
    if (every === 1) continue;
    const due = nextDue(b, start);
    const prev = dayIn(due.getFullYear(), due.getMonth() - every, b.day);
    const lower = new Date(Math.max(addDays(prev, 1).getTime(), beganCycle.getTime()));
    const starts: number[] = [];
    let c = cycleBounds(lower, pay).start;
    if (c < lower) c = cycleBounds(lower, pay).end;
    for (let i = 0; c <= due && i < 60; i++) {
      starts.push(c.getTime());
      c = cycleBounds(c, pay).end;
    }
    const n = starts.length;
    const idx = starts.indexOf(start.getTime());
    let share: number;
    if (idx >= 0) share = Math.round((b.amountCents * (idx + 1)) / n) - Math.round((b.amountCents * idx) / n);
    else share = due < end ? b.amountCents : 0; // not one of the saving cycles: pay it when due
    if (share > 0) items.push({ id: b.id, name: b.name, amountCents: share, totalCents: b.amountCents, due, kind: 'bill' });
  }
  for (const f of state.funds ?? []) {
    const share = fundShare(state, f, start);
    if (share > 0) items.push({ id: f.id, name: f.name, amountCents: share, totalCents: f.targetCents, due: new Date(f.dueDate ?? end.getTime()), kind: 'fund' });
  }
  for (const t of state.trips ?? []) {
    const share = tripShare(state, t, start);
    if (share > 0) items.push({ id: t.id, name: t.name, amountCents: share, totalCents: t.budgetCents, due: new Date(t.start), kind: 'trip' });
  }
  return { items, total: items.reduce((t, x) => t + x.amountCents, 0) };
}

/** One cycle's share of saving up for a trip: equal parts over the cycles that start before it. */
export function tripShare(state: AppState, t: Trip, cycleStart: Date): number {
  const pay = state.settings.pay;
  const tripStart = startOfDay(t.start);
  const from = cycleBounds(startOfDay(Math.max(t.createdAt, state.settings.startedAt || t.createdAt)), pay).start;
  const starts: number[] = [];
  let c = from;
  for (let i = 0; c < tripStart && i < 120; i++) {
    starts.push(c.getTime());
    c = cycleBounds(c, pay).end;
  }
  const n = starts.length;
  const idx = starts.indexOf(cycleStart.getTime());
  if (n === 0) return cycleBounds(tripStart, pay).start.getTime() === cycleStart.getTime() ? t.budgetCents : 0;
  return idx < 0 ? 0 : Math.round((t.budgetCents * (idx + 1)) / n) - Math.round((t.budgetCents * idx) / n);
}

/**
 * A fund's saving schedule: the cycles it saves in (oldest first) and what each one puts in, with
 * running totals. It depends only on the fund's settings and the pay schedule, so it is worked
 * out once and reused; the budget asks for it many times per screen.
 */
type FundPlan = { starts: number[]; shares: number[]; running: number[]; index: Map<number, number> };
const fundPlans = new Map<string, FundPlan>();

function fundPlan(state: AppState, f: Fund): FundPlan {
  const pay = state.settings.pay;
  const key = [f.id, f.createdAt, f.mode, f.targetCents, f.dueDate, f.perPaycheckCents, f.paused, f.closedAt, JSON.stringify(pay), state.settings.startedAt].join('|');
  const hit = fundPlans.get(key);
  if (hit) return hit;
  const from = cycleBounds(startOfDay(Math.max(f.createdAt, state.settings.startedAt || f.createdAt)), pay).start;
  const due = f.mode === 'date' && f.dueDate ? startOfDay(f.dueDate).getTime() : Infinity;
  const closed = f.closedAt ? cycleBounds(new Date(f.closedAt), pay).end.getTime() : Infinity;
  const end = Math.min(due, closed);
  // Date funds save in the cycles that start before the due date; steady funds run about a year past today.
  const horizon = Number.isFinite(end) ? end : startOfDay(Math.max(Date.now(), f.createdAt)).getTime() + 400 * 86400000;
  const starts: number[] = [];
  for (let c = from, i = 0; c.getTime() < horizon && i < 400; i++) {
    starts.push(c.getTime());
    c = cycleBounds(c, pay).end;
  }
  const n = starts.length;
  const shares = starts.map((_, idx) => {
    if (f.paused) return 0;
    if (f.mode === 'date') {
      if (!f.targetCents || !f.dueDate) return 0;
      return Math.round((f.targetCents * (idx + 1)) / n) - Math.round((f.targetCents * idx) / n);
    }
    if (!f.targetCents) return f.perPaycheckCents;
    // Steady with a cap: the usual amount until the cap is reached, then nothing.
    return Math.max(0, Math.min(f.perPaycheckCents, f.targetCents - idx * f.perPaycheckCents));
  });
  // A dated fund made in the same paycheck it is due in: that paycheck covers it all.
  if (n === 0 && f.mode === 'date' && f.dueDate && f.targetCents && !f.paused) {
    starts.push(cycleBounds(startOfDay(f.dueDate), pay).start.getTime());
    shares.push(f.targetCents);
  }
  const running: number[] = [];
  shares.reduce((t, x, i) => (running[i] = t + x), 0);
  const plan = { starts, shares, running, index: new Map(starts.map((t, i) => [t, i])) };
  if (fundPlans.size > 500) fundPlans.clear();
  fundPlans.set(key, plan);
  return plan;
}

/**
 * One cycle's contribution to a fund. It depends only on the fund's settings, never on what was
 * spent or moved later, so a paycheck that has already happened never changes after the fact.
 */
export function fundShare(state: AppState, f: Fund, cycleStart: Date): number {
  const plan = fundPlan(state, f);
  const i = plan.index.get(cycleStart.getTime());
  return i === undefined ? 0 : plan.shares[i];
}

/** Everything a fund has saved from paychecks in cycles that start on or before `t`. */
function savedThrough(plan: FundPlan, t: number): number {
  let lo = 0;
  let hi = plan.starts.length - 1;
  let at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (plan.starts[mid] <= t) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at < 0 ? 0 : plan.running[at];
}

const fundMoves = (f: Fund, since = 0) => f.moves.filter((m) => m.ts >= since).reduce((t, m) => t + m.amountCents, 0);
const fundSpent = (state: AppState, id: string) => state.expenses.filter((e) => e.fundId === id).reduce((t, e) => t + e.amountCents, 0);

/** What a fund has built up so far: paycheck contributions through this one, plus moves, minus spending. */
export function fundBalance(state: AppState, f: Fund, now: Date = new Date()) {
  const current = cycleBounds(now, state.settings.pay).start.getTime();
  const plan = fundPlan(state, f);
  const fromPay = savedThrough(plan, current);
  const moves = fundMoves(f);
  const spent = fundSpent(state, f.id);
  return { fromPay, moves, spent, balance: fromPay + moves - spent, thisPaycheck: fundShare(state, f, new Date(current)) };
}

/**
 * Trip spending comes from the trip's own budget. Only what goes past that budget counts against
 * your paycheck, at the time it was spent. Returns how much of each trip expense counts.
 */
export function tripOverflow(state: AppState): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of state.trips ?? []) {
    let used = 0;
    const list = state.expenses.filter((e) => e.tripId === t.id).sort((a, z) => a.ts - z.ts);
    for (const e of list) {
      const room = Math.max(0, t.budgetCents - used);
      out.set(e.id, Math.max(0, e.amountCents - room));
      used += e.amountCents;
    }
  }
  // Fund spending: whatever goes past what the fund held at the time counts against the paycheck.
  for (const f of state.funds ?? []) {
    const list = state.expenses.filter((e) => e.fundId === f.id).sort((a, z) => a.ts - z.ts);
    if (!list.length) continue;
    const plan = fundPlan(state, f);
    let used = 0;
    for (const e of list) {
      const cycle = cycleBounds(new Date(e.ts), state.settings.pay).start.getTime();
      const held = f.moves.filter((m) => m.ts <= e.ts).reduce((t, m) => t + m.amountCents, 0) + savedThrough(plan, cycle);
      const room = Math.max(0, held - used);
      out.set(e.id, Math.max(0, e.amountCents - room));
      used += e.amountCents;
    }
  }
  return out;
}

/** How much of an expense comes out of the paycheck (all of it, unless it is trip spending). */
/** Your part of shared spending, as everyday expenses: it counts against your daily number. */
export function sharedSpending(state: AppState): Expense[] {
  const h = state.household;
  if (!h) return [];
  return householdView(h).expenses.map((x) => ({ id: `h-${x.id}`, amountCents: myShare(x, h.me), category: x.category, note: x.note, ts: x.ts, shared: true }));
}

/** Your own spending plus your part of shared spending. */
export const allSpending = (state: AppState): Expense[] => (state.household ? [...state.expenses, ...sharedSpending(state)] : state.expenses);

export const countedCents = (e: Expense, overflow: Map<string, number>) => (e.tripId || e.fundId ? (overflow.get(e.id) ?? 0) : e.amountCents);

/** Your bills plus debt payments that have a payment day, which count like monthly bills. */
export const allBills = (state: AppState): Bill[] => [...state.bills, ...debtBills(state)];

/** Everything that comes out of a cycle before spending: monthly bills due in it plus saving ahead. */
export function costIn(state: AppState, start: Date, end: Date) {
  const monthlyDue = billsIn(allBills(state).filter((b) => everyOf(b) === 1), start, end);
  const billsTotal = monthlyDue.reduce((t, d) => t + d.bill.amountCents, 0);
  const planned = plannedIn(state, start, end);
  return { billsTotal, planned, total: billsTotal + planned.total };
}

/** Bills that come out of one pay cycle. */
export function billsIn(bills: Bill[], start: Date, end: Date) {
  return bills
    .flatMap((bill) => billDates(bill, start, end).map((date) => ({ bill, date })))
    .sort((a, z) => a.date.getTime() - z.date.getTime());
}

/** Paydays of a schedule that fall in [start, end). */
export function paydaysIn(pay: PaySchedule, start: Date, end: Date) {
  const out: Date[] = [];
  let d = cycleBounds(start, pay).start;
  if (d < start) d = cycleBounds(start, pay).end;
  for (let i = 0; d < end && i < 60; i++) {
    out.push(d);
    d = cycleBounds(d, pay).end;
  }
  return out;
}

/** Income landing in one pay cycle: the main paycheck plus any other source paid inside it. */
/**
 * The main paycheck for a cycle. A steady paycheck is the usual amount unless you said this one was
 * different. When pay varies, the usual amount is a baseline: anything above it goes into an income
 * buffer, and a short paycheck is topped back up from the buffer as far as it can.
 */
export function paycheckIn(settings: Settings, start: Date) {
  const base = settings.incomeCents;
  const overrides = settings.paychecks ?? {};
  const actual = overrides[String(start.getTime())] ?? base;
  if (settings.incomeKind !== 'varies') return { actual, budgeted: actual, toBuffer: 0, fromBuffer: 0, bufferBefore: 0, bufferAfter: 0, different: actual !== base };
  // The buffer only changes in paychecks that were different, so fold over those, oldest first.
  let buffer = 0;
  for (const k of Object.keys(overrides).map(Number).filter((k) => k < start.getTime()).sort((a, z) => a - z)) {
    buffer = Math.max(0, buffer + overrides[String(k)] - base);
  }
  const toBuffer = Math.max(0, actual - base);
  const fromBuffer = actual < base ? Math.min(buffer, base - actual) : 0;
  return { actual, budgeted: Math.min(actual, base) + fromBuffer, toBuffer, fromBuffer, bufferBefore: buffer, bufferAfter: buffer + toBuffer - fromBuffer, different: actual !== base };
}

export function incomeIn(settings: Settings, start: Date, end: Date) {
  const others = settings.otherIncome.flatMap((src) =>
    paydaysIn(src.pay, start, end).map((date) => ({ source: src, date, amountCents: src.amountCents })),
  );
  const main = paycheckIn(settings, start);
  return { total: main.budgeted + others.reduce((t, o) => t + o.amountCents, 0), others, main };
}

/** Money free in a cycle before spending: income minus its bills and what is set aside. */
function freeIn(state: AppState, start: Date, end: Date) {
  const s = state.settings;
  return incomeIn(s, start, end).total - costIn(state, start, end).total - s.savingsCents - s.investCents - s.shareCents;
}

/**
 * Bill smoothing: when the next paycheck's bills are bigger than that paycheck, this one
 * holds back what it can to cover the gap, and the next one receives it.
 */
function smoothing(state: AppState, start: Date, end: Date) {
  if (!state.settings.smoothBills) return { holdBack: 0, received: 0 };
  const pay = state.settings.pay;
  const here = freeIn(state, start, end);
  const next = cycleBounds(end, pay);
  const nextFree = freeIn(state, next.start, next.end);
  const prev = cycleBounds(addDays(start, -1), pay);
  const prevFree = freeIn(state, prev.start, prev.end);
  // Split the two paychecks' money evenly, so the short one is not left at zero.
  const hold = (mine: number, theirs: number) => (theirs < 0 && mine > 0 ? Math.min(mine, Math.ceil((mine - theirs) / 2)) : 0);
  const holdBack = hold(here, nextFree);
  // Only received if the app was in use during the previous paycheck, so it really was held back.
  const began = startOfDay(state.settings.startedAt || Date.now());
  const received = prev.end > began ? hold(prevFree, here) : 0;
  return { holdBack, received };
}

const spentIn = (state: AppState, start: Date, end: Date) => {
  const overflow = tripOverflow(state);
  return allSpending(state)
    .filter((e) => e.ts >= start.getTime() && e.ts < end.getTime() && !(state.settings.shareCents > 0 && e.category === 'giving'))
    .reduce((t, e) => t + countedCents(e, overflow), 0);
};

export function computeBudget(state: AppState, now: Date = new Date()) {
  const { settings } = state;
  const { start, end } = cycleBounds(now, settings.pay);
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const daysTotal = Math.max(1, diffDays(start, end));
  const daysLeft = Math.max(1, diffDays(today, end)); // includes today
  const due = billsIn(allBills(state), start, end); // every bill due this cycle, including saved-up ones and debt payments
  const cost = costIn(state, start, end);
  const billsTotal = cost.billsTotal; // monthly bills due this cycle
  const setAside = settings.savingsCents + settings.investCents + settings.shareCents;
  const income = incomeIn(settings, start, end);
  const free = income.total - cost.total - setAside;
  const { holdBack, received } = smoothing(state, start, end);

  // Carry-over from the paycheck that just ended: overspending always follows you;
  // money left over only joins this paycheck if the user chose that.
  const prev = cycleBounds(addDays(start, -1), settings.pay);
  const began = startOfDay(settings.startedAt || now.getTime());
  const prevTracked = prev.end > began && start > began;
  let prevLeft = 0;
  if (prevTracked) {
    const ps = smoothing(state, prev.start, prev.end);
    prevLeft = freeIn(state, prev.start, prev.end) - ps.holdBack + ps.received - spentIn(state, prev.start, prev.end);
    // Joined partway through: spending before that was never logged, so a "leftover" is not real.
    // Overspending still carries, since it can only come from what was logged.
    if (began > addDays(prev.start, 2)) prevLeft = Math.min(0, prevLeft);
  }
  const roll = state.rollovers?.[String(prev.start.getTime())];
  const carry = prevLeft < 0 ? prevLeft : roll?.choice === 'spend' ? prevLeft : 0;
  const spendable = free - holdBack + received + carry;

  let spentCycle = 0;
  let spentToday = 0;
  let sharingSpent = 0;
  const overflow = tripOverflow(state);
  for (const raw of allSpending(state)) {
    if (raw.ts >= start.getTime() && raw.ts < end.getTime()) {
      const e = { ...raw, amountCents: countedCents(raw, overflow) };
      if (!e.amountCents) continue;
      // Giving comes out of the sharing budget, not the daily number, once one is set.
      if (settings.shareCents > 0 && e.category === 'giving') {
        sharingSpent += e.amountCents;
        continue;
      }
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
    due,
    billsTotal,
    planned: cost.planned.items,
    plannedTotal: cost.planned.total,
    setAside,
    income: income.total,
    otherIncome: income.others,
    paycheck: income.main,
    free,
    holdBack,
    received,
    carry,
    prevStart: prev.start,
    prevLeft: prevTracked ? prevLeft : 0,
    /** Bills and set-asides are bigger than the money in this paycheck, before any spending. */
    shortfall: free - holdBack + received < 0 ? -(free - holdBack + received) : 0,
    sharingSpent,
    sharingLeft: settings.shareCents - sharingSpent,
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

const sumIn = (expenses: Expense[], start: Date, end: Date) => {
  let total = 0;
  const byCat = new Map<string, number>();
  for (const e of expenses) {
    if (e.ts < start.getTime() || e.ts >= end.getTime()) continue;
    total += e.amountCents;
    byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountCents);
  }
  return { total, byCat };
};

/** The current cycle and the ones before it, newest first. */
export function recentCycles(state: AppState, now: Date, n: number) {
  const out: { start: Date; end: Date; days: number; total: number; byCat: Map<string, number>; current: boolean }[] = [];
  let at = now;
  for (let i = 0; i < n; i++) {
    const { start, end } = cycleBounds(at, state.settings.pay);
    out.push({ start, end, days: Math.max(1, diffDays(start, end)), current: i === 0, ...sumIn(state.expenses, start, end) });
    at = addDays(start, -1);
  }
  return out;
}

/** Pay yourself first: how much has been set aside since the user started. */
export function paidToYou(state: AppState, now: Date = new Date()) {
  const { startedAt, pay } = state.settings;
  const savingsCents = state.settings.savingsCents + state.settings.investCents;
  if (savingsCents <= 0) return { perCheck: 0, total: 0, checks: 0 };
  const first = startOfDay(startedAt || now);
  let checks = 0;
  let at = now;
  // Count every cycle from the one the user started in up to today.
  for (let i = 0; i < 400; i++) {
    const { start, end } = cycleBounds(at, pay);
    if (end <= first) break;
    checks++;
    at = addDays(start, -1);
  }
  return { perCheck: savingsCents, total: checks * savingsCents, checks };
}

/** Days the cushion would cover at the current cost of living. */
export function runway(state: AppState, now: Date = new Date()) {
  const monthlyBills = state.bills.reduce((s, b) => s + monthlyCost(b), 0);
  // Only count days since tracking began, so paychecks before the user started don't read as $0 spent.
  const firstExpense = state.expenses.reduce((m, e) => Math.min(m, e.ts), Infinity);
  const began = startOfDay(Math.min(state.settings.startedAt || now.getTime(), firstExpense));
  const cycles = recentCycles(state, now, 3).filter((c) => c.end > began);
  // Giving is budgeted separately under sharing, so it is not a living cost.
  const spent = cycles.reduce((s, c) => s + c.total - (c.byCat.get('giving') ?? 0), 0);
  const days = cycles.reduce((s, c) => {
    const from = c.start > began ? c.start : began;
    return s + Math.max(1, c.current ? diffDays(from, now) + 1 : diffDays(from, c.end));
  }, 0);
  const b = computeBudget(state, now);
  const planned = Math.max(0, b.baseDaily);
  // Under a week of history is too little to trust, so blend it with the planned daily number.
  const dailySpend = spent <= 0 ? planned : days >= 7 ? spent / days : (spent + planned * (7 - days)) / 7;
  const dailyCost = monthlyBills / 30.44 + dailySpend;
  const covered = dailyCost > 0 ? Math.floor(state.settings.cushionCents / dailyCost) : 0;
  return { dailyCost: Math.round(dailyCost), days: covered, goal: 180 };
}

/** What the next few paychecks look like once their bills and savings are taken out. */
export function lookAhead(state: AppState, now: Date, n: number) {
  const { savingsCents, investCents, shareCents, pay } = state.settings;
  return nextPaydays(now, pay, n).map((start) => {
    const { end } = cycleBounds(start, pay);
    const due = billsIn(allBills(state), start, end);
    const cost = costIn(state, start, end);
    const billsTotal = cost.total;
    const income = incomeIn(state.settings, start, end);
    const raw = income.total - billsTotal - savingsCents - investCents - shareCents;
    const { holdBack, received } = smoothing(state, start, end);
    return { start, end, due, billsTotal, income: income.total, holdBack, received, raw, free: raw - holdBack + received };
  });
}

export type Leak = { id: string; title: string; body: string; kind: 'trend' | 'bill' };

/**
 * The leak check. A category is flagged only when its daily spend rose two
 * completed paychecks in a row: one bad cycle is noise, two is a pattern.
 */
export function findLeaks(state: AppState, now: Date, label: (id: string) => string): Leak[] {
  const leaks: Leak[] = [];
  const done = recentCycles(state, now, 4).slice(1).reverse(); // oldest first, completed only
  if (done.length === 3 && done.every((c) => c.total > 0)) {
    const ids = new Set(done.flatMap((c) => [...c.byCat.keys()]));
    for (const id of ids) {
      const r = done.map((c) => (c.byCat.get(id) ?? 0) / c.days);
      if (r[0] < r[1] && r[1] < r[2] && r[2] > r[0] * 1.15 && r[2] * done[2].days >= 1000) {
        const pct = r[0] > 0 ? Math.round((r[2] / r[0] - 1) * 100) : 100;
        leaks.push({
          id: `trend-${id}`,
          kind: 'trend',
          title: `${label(id)} is creeping up`,
          body: `Up two paychecks in a row, about ${pct}% more per day than three paychecks ago.`,
        });
      }
    }
  }
  const yearAgo = now.getTime() - 365 * DAY;
  for (const b of state.bills) {
    if (b.kind === 'bill' && b.updatedAt && b.updatedAt < yearAgo) {
      leaks.push({
        id: `bill-${b.id}`,
        kind: 'bill',
        title: `${b.name} hasn't changed in a year`,
        body: 'Worth a call to ask for a better rate, or to shop around.',
      });
    }
  }
  return leaks;
}

/** Summary of one week, Monday to Sunday, for the weekly check-in. */
export function weekSummary(state: AppState, now: Date = new Date()) {
  const ws = startOfWeek(now);
  const today = startOfDay(now);
  const b = computeBudget(state, now);
  const target = Math.max(0, b.baseDaily);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    return { date: d, total: sumIn(state.expenses, d, addDays(d, 1)).total, future: d > today };
  });
  const elapsed = days.filter((d) => !d.future);
  const { total, byCat } = sumIn(state.expenses, ws, addDays(ws, 7));
  const last = sumIn(state.expenses, addDays(ws, -7), ws).total;
  const top = [...byCat.entries()].sort((a, z) => z[1] - a[1])[0];
  return {
    weekStart: ws,
    days,
    total,
    lastWeek: last,
    target,
    plan: target * 7,
    daysUnder: elapsed.filter((d) => d.total <= target).length,
    daysElapsed: elapsed.length,
    top: top ? { id: top[0], total: top[1] } : null,
    done: state.settings.checkins.includes(ws.getTime()),
    streak: checkinStreak(state.settings.checkins, now),
  };
}

/** Consecutive weeks checked in, counting back from this week (or last week if this one is still open). */
export function checkinStreak(checkins: number[], now: Date = new Date()) {
  const set = new Set(checkins);
  let w = startOfWeek(now);
  if (!set.has(w.getTime())) w = addDays(w, -7);
  let n = 0;
  while (set.has(w.getTime())) {
    n++;
    w = addDays(w, -7);
  }
  return n;
}

/** How each currency is written: decimals and whether the symbol goes after the amount. */
const CURRENCY_META: Record<string, { decimals: number; suffix?: boolean }> = {
  '¥': { decimals: 0 },
  kr: { decimals: 2, suffix: true },
};
const metaFor = (currency: string) => CURRENCY_META[currency] ?? { decimals: 2 };

/** Digit grouping and decimal mark from the phone's locale, with a plain fallback. */
const groupNumber = (() => {
  try {
    const f = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0, useGrouping: true });
    return (n: number) => f.format(n);
  } catch {
    return (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
})();
const DECIMAL = (() => {
  try {
    return (1.5).toLocaleString().replace(/[0-9]/g, '').charAt(0) || '.';
  } catch {
    return '.';
  }
})();

export function fmtParts(cents: number, currency: string) {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const { decimals, suffix } = metaFor(currency);
  const units = decimals === 0 ? Math.round(abs / 100) : Math.floor(abs / 100);
  const whole = groupNumber(units);
  const frac = decimals === 0 ? '' : (abs % 100).toString().padStart(2, '0');
  return { sign: neg ? '-' : '', currency, whole, frac, dec: DECIMAL, suffix: !!suffix };
}
export function fmt(cents: number, currency: string, opts: { trim?: boolean } = {}) {
  const p = fmtParts(cents, currency);
  const tail = !p.frac || (opts.trim && p.frac === '00') ? '' : `${p.dec}${p.frac}`;
  return p.suffix ? `${p.sign}${p.whole}${tail} ${p.currency}` : `${p.sign}${p.currency}${p.whole}${tail}`;
}

/**
 * Parse what someone typed into cents. Accepts "12.50", "12,50", "1,200", "1.234,56" and "1 200".
 * The last separator is the decimal mark unless it is followed by exactly three digits
 * (then it groups thousands, as in "1,200" or "1.200").
 */
export function parseCents(text: string) {
  const t = text.replace(/[\s '’]/g, '').replace(/[^0-9.,]/g, '');
  if (!/[0-9]/.test(t)) return 0;
  const seps = t.match(/[.,]/g) ?? [];
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  let decimalAt = -1;
  if (last >= 0) {
    const after = t.length - last - 1;
    const mixed = t.includes('.') && t.includes(',');
    const sameSepRepeated = !mixed && seps.length > 1;
    if (mixed) decimalAt = last;
    else if (!sameSepRepeated && after !== 3) decimalAt = last;
  }
  const whole = (decimalAt >= 0 ? t.slice(0, decimalAt) : t).replace(/[.,]/g, '') || '0';
  const frac = decimalAt >= 0 ? t.slice(decimalAt + 1).replace(/[.,]/g, '') : '';
  const n = parseFloat(`${whole}.${frac || '0'}`);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
export const centsToInput = (cents: number) =>
  cents === 0 ? '' : (cents / 100).toFixed(2).replace(/\.00$/, '');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Dates in the phone's own style ("Nov 27", "27 Nov", "27. Nov."), falling back to US style. */
const dateFmt = (opts: Intl.DateTimeFormatOptions, fallback: (d: Date) => string) => {
  try {
    const f = new Intl.DateTimeFormat(undefined, opts);
    return (d: Date) => f.format(d);
  } catch {
    return fallback;
  }
};
export const shortDate = dateFmt({ month: 'short', day: 'numeric' }, (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}`);
export const longDate = dateFmt(
  { weekday: 'long', month: 'short', day: 'numeric' },
  (d) => `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`,
);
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

/** Roughly how many paychecks land in a month, for monthly comparisons. */
export const paychecksPerMonth = (pay: PaySchedule) => (pay.kind === 'biweekly' ? 26 / 12 : pay.kind === 'semimonthly' ? 2 : 1);
