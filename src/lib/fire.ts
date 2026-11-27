import { AppState, paychecksPerMonth } from './budget';
import { portfolioSummary } from './portfolio';
import { monthly } from './tools';
import type { FirePlan } from './toolsData';

export const FIRE_KINDS = [
  { id: 'lean', label: 'Lean FIRE', mult: 0.75, body: 'A simpler life: the essentials, little extra' },
  { id: 'regular', label: 'FIRE', mult: 1, body: 'Your life as it costs today' },
  { id: 'fat', label: 'Fat FIRE', mult: 1.5, body: 'Room for travel, help for family, more freedom' },
] as const;

/** The usual age for retirement, used for Coast FIRE. */
export const COAST_AGE = 65;
const MAX_MONTHS = 100 * 12;

/** Months until `start` plus `monthlyIn` each month reaches `target`, growing at `yearPct` a year; null if never. */
export function monthsToTarget(start: number, monthlyIn: number, target: number, yearPct: number): number | null {
  if (start >= target) return 0;
  const r = Math.pow(1 + yearPct / 100, 1 / 12) - 1;
  let bal = start;
  for (let m = 1; m <= MAX_MONTHS; m++) {
    bal = bal * (1 + r) + monthlyIn;
    if (bal >= target) return m;
  }
  return null;
}

/** Balance at the end of each year, starting with today, for the chart. */
export function projection(start: number, monthlyIn: number, yearPct: number, years: number): number[] {
  const r = Math.pow(1 + yearPct / 100, 1 / 12) - 1;
  const out = [start];
  let bal = start;
  for (let y = 0; y < years; y++) {
    for (let m = 0; m < 12; m++) bal = bal * (1 + r) + monthlyIn;
    out.push(Math.round(bal));
  }
  return out;
}

/** What your life costs a year today: bills plus everyday spending, from what you have logged. */
// Rounded to $100: it is an estimate, and false precision reads as a promise.
export const spendingToday = (state: AppState, now: Date = new Date()) => Math.round((monthly(state, now).living * 12) / 10000) * 10000;

/**
 * The whole FIRE picture. `plan` can be a what-if copy of the saved plan, so the screen can show
 * how a change moves the date before anything is saved.
 */
export function fireSummary(state: AppState, plan: FirePlan, now: Date = new Date()) {
  const ppm = paychecksPerMonth(state.settings.pay);
  const estimate = spendingToday(state, now);
  const spendYear = plan.spendYearCents ?? estimate;
  const target = plan.withdrawPct > 0 ? Math.round(spendYear / (plan.withdrawPct / 100) / 100) * 100 : 0;
  const current = portfolioSummary(state, now).total;
  const fromPlan = Math.round(state.settings.investCents * ppm);
  const monthlyIn = Math.max(0, fromPlan + plan.extraMonthlyCents);
  const ageAt = (months: number | null) => (months === null ? null : plan.age + months / 12);

  const months = monthsToTarget(current, monthlyIn, target, plan.returnPct);
  const kinds = FIRE_KINDS.map((k) => {
    const t = Math.round(target * k.mult);
    const m = monthsToTarget(current, monthlyIn, t, plan.returnPct);
    return { ...k, target: t, months: m, age: ageAt(m) };
  });

  // Coast FIRE: invested enough that growth alone reaches the number by 65, even if you stop adding.
  const coastYears = Math.max(0, COAST_AGE - plan.age);
  const coastTarget = Math.round(target / Math.pow(1 + plan.returnPct / 100, coastYears));

  // The nudge: what a little more each month is worth.
  const step = 10000; // $100 a month
  const sooner = monthsToTarget(current, monthlyIn + step, target, plan.returnPct);
  const soonerBy = months !== null && sooner !== null ? months - sooner : null;

  const years = months === null ? null : months / 12;
  const chartYears = Math.min(60, Math.max(5, Math.ceil((years ?? 30) + 3)));
  return {
    estimate,
    spendYear,
    target,
    current,
    pct: target > 0 ? Math.min(1, current / target) : 0,
    fromPlan,
    monthlyIn,
    months,
    years,
    fiAge: ageAt(months),
    fiYear: months === null ? null : new Date(now.getFullYear(), now.getMonth() + months, 1).getFullYear(),
    reached: target > 0 && current >= target,
    kinds,
    coastTarget,
    coastReached: current >= coastTarget,
    soonerBy, // months sooner with $100 more a month
    /** A monthly amount as whole dollars a paycheck. */
    perPaycheck: (monthlyCents: number) => Math.round(monthlyCents / ppm / 100) * 100,
    chart: projection(current, monthlyIn, plan.returnPct, chartYears),
    chartYears,
  };
}

/** "18 years", "2 years and 3 months", "8 months". */
export function spanLabel(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (!y) return `${m} ${m === 1 ? 'month' : 'months'}`;
  if (!m || y >= 10) return `${y} ${y === 1 ? 'year' : 'years'}`;
  return `${y} ${y === 1 ? 'year' : 'years'} and ${m} ${m === 1 ? 'month' : 'months'}`;
}
