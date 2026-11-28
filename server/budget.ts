import { addDays, type AppState, allBills, computeBudget, cycleBounds, type Expense, featuresOf, fmt, fundBalance, nextDue, shortDate, startOfDay, uid } from '../src/lib/budget';
import { activeCategories, categoryById, registerCategories } from '../src/lib/categories';
import { debtFree, debtNow, monthsLabel } from '../src/lib/debts';
import { fireSummary } from '../src/lib/fire';
import { goalProgress } from '../src/lib/goal';
import { migrate } from '../src/lib/migrate';
import { netWorth } from '../src/lib/networth';
import { portfolioSummary } from '../src/lib/portfolio';
import { streakInfo } from '../src/lib/streak';
import { emergency } from '../src/lib/tools';
import { tripSummary } from '../src/lib/trips';
import { businessMetrics, taxSummary } from '../src/lib/business';

/**
 * The app's own budget math, run on the server for a person's synced budget, so an AI sees
 * exactly the numbers the phone shows. Dates are worked out in the person's time zone.
 */

export type Synced = AppState & { _shared?: Expense[] };

export const validTz = (tz: unknown): string => {
  if (typeof tz !== 'string' || tz.length > 64) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
};

/**
 * Runs fn with local time set to the person's time zone. Node applies a change to TZ at once,
 * and fn is synchronous, so no other request can run in between.
 */
export function inTz<T>(tz: string, fn: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = validTz(tz);
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

/** The saved budget as the app would load it, with the share of joint spending counted. */
export function load(raw: unknown): AppState {
  const saved = (raw ?? {}) as Synced;
  const s = migrate(saved);
  const shared = Array.isArray(saved._shared) ? saved._shared : [];
  registerCategories(s.settings.customCategories, s.settings.hiddenCategories);
  return shared.length ? { ...s, expenses: [...s.expenses, ...shared.map((e) => ({ ...e, shared: true }))] } : s;
}

const day = (d: Date | number) => shortDate(new Date(d));
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function money(state: AppState) {
  return (cents: number) => fmt(cents, state.settings.currency);
}

export function today(state: AppState, now = new Date()) {
  const m = money(state);
  const b = computeBudget(state, now);
  const s = streakInfo(state.streak, now);
  const tomorrow = startOfDay(addDays(now, 1));
  const dueSoon = b.due.filter((x) => x.date >= startOfDay(now)).slice(0, 8);
  return {
    left_today: m(b.leftToday),
    over_today: b.leftToday < 0,
    spent_today: m(b.spentToday),
    left_until_payday: m(b.leftCycle),
    days_until_payday: b.daysLeft,
    next_payday: day(b.end),
    tomorrow_if_nothing_more_spent: m(b.tomorrowAllowance),
    paycheck: m(b.paycheck.actual),
    paycheck_varies: state.settings.incomeKind === 'varies' || undefined,
    other_income_this_paycheck: b.otherIncome.length ? b.otherIncome.map((o) => ({ name: o.source.name, amount: m(o.amountCents), on: day(o.date) })) : undefined,
    bills_this_paycheck: m(b.billsTotal),
    saving_ahead_this_paycheck: m(b.plannedTotal),
    set_aside_first: { savings: m(state.settings.savingsCents), investing: m(state.settings.investCents), giving: m(state.settings.shareCents) },
    spent_this_paycheck: m(b.spentCycle),
    carried_from_last_paycheck: b.carry ? m(b.carry) : undefined,
    bills_still_due_before_payday: dueSoon.map((x) => ({ name: x.bill.name, amount: m(x.bill.amountCents), due: day(x.date) })),
    streak_days: s.current,
    note: b.shortfall > 0 ? `Bills and set-asides are ${m(b.shortfall)} more than this paycheck.` : undefined,
    is_tomorrow: tomorrow.getTime() === b.end.getTime() ? 'Payday is tomorrow.' : undefined,
  };
}

export function afford(state: AppState, cents: number, item: string, now = new Date()) {
  const m = money(state);
  const b = computeBudget(state, now);
  const what = item ? ` ${item}` : '';
  if (b.leftToday >= cents) return { verdict: 'yes', text: `Yes. ${m(cents)}${what} fits in today's number and leaves ${m(b.leftToday - cents)} for today.` };
  if (b.leftCycle >= cents) {
    const after = Math.floor((b.leftCycle - cents) / Math.max(1, b.daysLeft));
    return {
      verdict: 'fits_this_paycheck',
      text: `It fits this paycheck, but it is more than today's ${m(Math.max(0, b.leftToday))}. The daily number would drop to about ${m(after)} for the ${plural(b.daysLeft, 'day')} until payday (${day(b.end)}).`,
    };
  }
  return {
    verdict: 'no',
    text: `Not this paycheck. ${m(Math.max(0, b.leftCycle))} is left until payday on ${day(b.end)}, ${m(cents - Math.max(0, b.leftCycle))} short. Saving for it in Leftover's "Saving ahead" would have it ready without the stress.`,
  };
}

export function spending(state: AppState, opts: { days: number; category?: string; limit: number }, now = new Date()) {
  const m = money(state);
  const from = startOfDay(addDays(now, -(opts.days - 1))).getTime();
  const list = state.expenses
    .filter((e) => e.ts >= from && e.ts <= now.getTime() + 864e5 && (!opts.category || e.category === opts.category))
    .sort((a, z) => z.ts - a.ts);
  const total = list.reduce((t, e) => t + e.amountCents, 0);
  return {
    from: day(from),
    to: day(now),
    total: m(total),
    count: list.length,
    expenses: list.slice(0, opts.limit).map((e) => ({
      date: day(e.ts),
      amount: m(e.amountCents),
      category: categoryById(e.category).label,
      note: e.note || undefined,
      trip: e.tripId ? state.trips.find((t) => t.id === e.tripId)?.name : undefined,
      fund: e.fundId ? state.funds.find((f) => f.id === e.fundId)?.name : undefined,
      shared: e.shared ? true : undefined,
    })),
    more: list.length > opts.limit ? list.length - opts.limit : undefined,
  };
}

export function byCategory(state: AppState, period: 'this_paycheck' | 'last_paycheck' | 'last_30_days' | 'this_month', now = new Date()) {
  const m = money(state);
  let start: Date;
  let end: Date;
  if (period === 'this_paycheck') ({ start, end } = cycleBounds(now, state.settings.pay));
  else if (period === 'last_paycheck') ({ start, end } = cycleBounds(addDays(cycleBounds(now, state.settings.pay).start, -1), state.settings.pay));
  else if (period === 'this_month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  } else {
    start = startOfDay(addDays(now, -29));
    end = startOfDay(addDays(now, 1));
  }
  const sums = new Map<string, { cents: number; n: number }>();
  let total = 0;
  for (const e of state.expenses) {
    if (e.ts < start.getTime() || e.ts >= end.getTime()) continue;
    const x = sums.get(e.category) ?? { cents: 0, n: 0 };
    x.cents += e.amountCents;
    x.n++;
    sums.set(e.category, x);
    total += e.amountCents;
  }
  return {
    period,
    from: day(start),
    to: day(addDays(end, -1)),
    total: m(total),
    categories: [...sums.entries()]
      .sort((a, z) => z[1].cents - a[1].cents)
      .map(([id, x]) => ({ category: categoryById(id).label, amount: m(x.cents), purchases: x.n, share: total ? `${Math.round((x.cents / total) * 100)}%` : '0%' })),
  };
}

export function bills(state: AppState, days: number, now = new Date()) {
  const m = money(state);
  const until = addDays(startOfDay(now), days);
  const every = (b: AppState['bills'][number]) =>
    b.everyWeeks ? (b.everyWeeks === 1 ? 'weekly' : 'every 2 weeks') : ({ 1: 'monthly', 3: 'quarterly', 6: 'twice a year', 12: 'yearly' } as Record<number, string>)[b.every ?? 1] ?? 'monthly';
  const all = allBills(state).map((b) => ({ b, due: nextDue(b, now) }));
  return {
    upcoming: all
      .filter((x) => x.due < until)
      .sort((a, z) => a.due.getTime() - z.due.getTime())
      .map(({ b, due }) => ({ name: b.name, amount: m(b.amountCents), due: day(due), kind: b.debt ? 'debt payment' : b.kind, repeats: every(b) })),
    all_bills: all.map(({ b, due }) => ({ name: b.name, amount: m(b.amountCents), repeats: every(b), next_due: day(due), kind: b.debt ? 'debt payment' : b.kind })),
  };
}

export function savings(state: AppState, now = new Date()) {
  const m = money(state);
  const g = goalProgress(state, now);
  const e = emergency(state, now);
  return {
    goal: g
      ? {
          kind: g.goal.kind === 'save' ? 'save money' : 'make money from the business',
          target: m(g.goal.targetCents),
          saved: m(g.total),
          percent: `${Math.round(g.pct * 100)}%`,
          by: day(g.goal.deadline),
          per_paycheck_needed: m(g.perPaycheck),
          on_track: g.onTrack,
          done: g.done,
        }
      : null,
    emergency_fund: { in_the_bank: m(e.cushion), months_covered: Math.round(e.months * 10) / 10, monthly_living_cost: m(e.living) },
    saving_ahead_funds: state.funds
      .filter((f) => !f.closedAt)
      .map((f) => {
        const bal = fundBalance(state, f, now);
        return { name: f.name, balance: m(bal.balance), target: f.targetCents ? m(f.targetCents) : undefined, by: f.dueDate ? day(f.dueDate) : undefined, this_paycheck: m(bal.thisPaycheck), paused: f.paused || undefined };
      }),
    trips: state.trips
      .map((t) => ({ t, s: tripSummary(state, t, now) }))
      .filter((x) => x.s.status !== 'past')
      .map(({ t, s }) => ({ name: t.name, dates: `${day(t.start)} to ${day(t.end)}`, budget: m(t.budgetCents), saved: m(s.saved), spent: m(s.spent), status: s.status, left_today: s.status === 'active' ? m(s.leftToday) : undefined })),
  };
}

export function debts(state: AppState, now = new Date()) {
  const m = money(state);
  const list = state.tools.debts.filter((d) => d.balanceCents > 0);
  const free = debtFree(
    list.map((d) => ({ ...d, balanceCents: debtNow(state, d, now).balance })),
    state.tools.debtExtraCents,
  );
  return {
    total: m(list.reduce((t, d) => t + debtNow(state, d, now).balance, 0)),
    extra_each_month: m(state.tools.debtExtraCents),
    debt_free_in: list.length ? (Number.isFinite(free.months) ? monthsLabel(free.months) : 'never at these payments') : 'no debt',
    interest_still_to_pay: Number.isFinite(free.interest) ? m(free.interest) : undefined,
    debts: list
      .sort((a, z) => z.apr - a.apr)
      .map((d) => {
        const now_ = debtNow(state, d, now);
        return { name: d.name, balance: m(now_.balance), apr: `${d.apr}%`, minimum: m(d.minCents), this_month_payment: m(now_.payment), due_day: d.dueDay };
      }),
  };
}

export function worth(state: AppState, now = new Date()) {
  const m = money(state);
  const n = netWorth(state, now);
  return {
    net_worth: m(n.net),
    assets: m(n.assets),
    debts: m(n.debts),
    breakdown: { savings: m(n.savings), saving_ahead_funds: m(n.funds), income_buffer: n.buffer ? m(n.buffer) : undefined, investments: m(n.investments), other: m(n.other) },
    change_since_last_month: n.change !== null ? m(n.change) : undefined,
    things_owned: state.tools.assets.map((a) => ({ name: a.name, kind: a.kind, value: m(a.valueCents) })),
  };
}

export function investments(state: AppState, now = new Date()) {
  const m = money(state);
  const p = portfolioSummary(state, now);
  const fire = state.tools.fire ? fireSummary(state, state.tools.fire, now) : null;
  return {
    total: m(p.total),
    gain: p.gain !== null ? m(p.gain) : undefined,
    gain_percent: p.gainPct !== null ? `${Math.round(p.gainPct * 1000) / 10}%` : undefined,
    change_24h_crypto: p.change24h ? m(p.change24h) : undefined,
    by_type: Object.fromEntries(Object.entries(p.buckets).filter(([, v]) => v).map(([k, v]) => [k, m(v)])),
    holdings: state.portfolio.holdings.map((h) => ({ name: h.name, symbol: h.symbol || undefined, kind: h.kind, quantity: h.quantity })),
    prices_note: 'Crypto prices are live from CoinGecko as of the last time the app was open; stock prices are typed in by the person.',
    investing_each_paycheck: m(state.settings.investCents),
    fire_plan: fire
      ? {
          fire_number: m(fire.target),
          invested_now: m(fire.current),
          percent: `${Math.round(fire.pct * 100)}%`,
          monthly_investing: m(fire.monthlyIn),
          reach_it_in: fire.months === null ? 'not at this rate' : monthsLabel(fire.months),
          age_then: fire.fiAge !== null ? Math.floor(fire.fiAge) : undefined,
          coast_fire_number: m(fire.coastTarget),
          coast_reached: fire.coastReached,
        }
      : null,
  };
}

export function business(state: AppState, now = new Date()) {
  const m = money(state);
  const b = state.business;
  if (!b) return null;
  const month = businessMetrics(b, new Date(now.getFullYear(), now.getMonth(), 1).getTime());
  const all = businessMetrics(b);
  const tax = taxSummary(b, now);
  return {
    name: b.name,
    this_month: { revenue: m(month.revenue), ad_spend: m(month.spent), profit: m(month.profit), leads: month.leads, won: month.won },
    all_time: { revenue: m(all.revenue), profit: m(all.profit), close_rate: `${Math.round(all.closeRate * 100)}%`, cost_per_lead: m(all.costPerLead), average_sale: m(all.avgSale) },
    pipeline: all.stages,
    taxes: { year: tax.year, rate: `${tax.rate}%`, owed_so_far: m(tax.owed), paid: m(tax.paid), still_to_set_aside: m(tax.left), next_due: day(tax.next.date) },
  };
}

export function categoryList() {
  return activeCategories().map((c) => ({ id: c.id, label: c.label }));
}

/** Turns the AI's category (an id or a name) into one of the person's categories. */
export function pickCategory(state: AppState, wanted: string | undefined) {
  const list = activeCategories();
  const w = (wanted ?? '').trim().toLowerCase();
  const hit = w ? list.find((c) => c.id === w || c.label.toLowerCase() === w) ?? list.find((c) => c.label.toLowerCase().includes(w) || w.includes(c.label.toLowerCase())) : undefined;
  return hit?.id ?? (list.some((c) => c.id === state.settings.lastCategory) ? state.settings.lastCategory : 'other');
}

export function newExpense(state: AppState, cents: number, note: string, category: string | undefined, when: number) {
  return { id: uid(), amountCents: cents, category: pickCategory(state, category), note: note.trim().slice(0, 60), ts: when };
}

export const features = (state: AppState) => featuresOf(state.settings);
