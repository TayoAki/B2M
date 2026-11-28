import type { BankTxn } from './bank';
import { kindOf } from './bank';
import type { BillKind, PaySchedule } from './budget';
import { startOfDay } from './budget';

/**
 * Setting up from the bank: find the paycheck (how much, how often, a real payday) and the bills
 * that come out every month, from the last two months of transactions. Only what repeats is
 * offered, and nothing is used until the person says so.
 */
export type FoundPay = { incomeCents: number; pay: PaySchedule; varies: boolean; name: string; count: number };
export type FoundBill = { name: string; amountCents: number; day: number; kind: BillKind };

const DAY = 864e5;
const parse = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd).getTime();
};
const key = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').slice(0, 2).join(' ');
const median = (xs: number[]) => {
  const s = [...xs].sort((a, z) => a - z);
  return s[Math.floor(s.length / 2)];
};

export function findPay(txns: BankTxn[]): FoundPay | null {
  const pay = txns.filter((t) => t.amountCents <= -10000 && (t.primary === 'INCOME' || /WAGES|SALARY|PAYROLL/i.test(t.detailed ?? '')));
  const groups = new Map<string, BankTxn[]>();
  for (const t of pay) groups.set(key(t.name), [...(groups.get(key(t.name)) ?? []), t]);
  const best = [...groups.values()].filter((g) => g.length >= 2).sort((a, z) => z.length - a.length || sum(z) - sum(a))[0];
  if (!best) return null;
  const dates = [...new Set(best.map((t) => parse(t.date)))].sort((a, z) => a - z);
  const gaps = dates.slice(1).map((d, i) => Math.round((d - dates[i]) / DAY));
  const gap = median(gaps);
  const amounts = best.map((t) => -t.amountCents);
  const typical = median(amounts);
  const varies = Math.max(...amounts) - Math.min(...amounts) > typical * 0.15;
  const last = new Date(dates[dates.length - 1]);
  let schedule: PaySchedule;
  const midOrEnd = (d: number) => {
    const x = new Date(d).getDate();
    return (x >= 13 && x <= 16) || x >= lastDay(d) - 3;
  };
  if (gap >= 12 && gap <= 17 && dates.length >= 3 && dates.every(midOrEnd)) {
    // The 15th and the last day of the month, give or take a weekend.
    schedule = { kind: 'semimonthly' };
  } else if (gap >= 12 && gap <= 16) {
    schedule = { kind: 'biweekly', anchor: startOfDay(last).getTime() };
  } else if (gap >= 26 && gap <= 33) {
    const d = last.getDate();
    schedule = { kind: 'monthly', day: d >= 28 ? 31 : d };
  } else return null; // weekly or irregular: ask instead of guessing
  return { incomeCents: Math.round(typical / 100) * 100, pay: schedule, varies, name: best[0].name, count: best.length };
}

const sum = (g: BankTxn[]) => g.reduce((s, t) => s - t.amountCents, 0);
const lastDay = (ts: number) => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};

/** Bills: rent, utilities, loans and subscriptions, one per payee, newest amount and day. */
export function findBills(txns: BankTxn[], have: string[] = []): FoundBill[] {
  const seen = new Map<string, BankTxn>();
  for (const t of [...txns].sort((a, z) => z.date.localeCompare(a.date))) {
    if (kindOf(t) !== 'bill' || t.amountCents < 300) continue;
    const k = key(t.name);
    if (!seen.has(k)) seen.set(k, t);
  }
  const taken = new Set(have.map(key));
  return [...seen.entries()]
    .filter(([k]) => !taken.has(k))
    .map(([, t]) => ({
      name: tidy(t.name),
      amountCents: t.amountCents,
      day: Number(t.date.slice(8, 10)),
      kind: (/TV_AND_MOVIES|MUSIC_AND_AUDIO|GYMS_AND_FITNESS|SUBSCRIPTION/.test(t.detailed ?? '') ? 'subscription' : 'bill') as BillKind,
    }))
    .sort((a, z) => z.amountCents - a.amountCents)
    .slice(0, 12);
}

/** "NETFLIX.COM 866-579" -> "Netflix" */
function tidy(name: string) {
  const w = name.replace(/\.(com|net|org)\b.*$/i, '').replace(/[#*0-9-]+.*$/, '').trim() || name;
  return w
    .toLowerCase()
    .split(/\s+/)
    .slice(0, 3)
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .join(' ')
    .slice(0, 40);
}
