import { type AppState, cycleBounds, fundBalance, paycheckIn } from './budget';
import { debtNow } from './debts';
import { portfolioSummary } from './portfolio';
import type { Asset } from './toolsData';

export const ASSET_KINDS: { id: Asset['kind']; label: string; icon: 'home-outline' | 'car-outline' | 'storefront-outline' | 'cash-outline' | 'cube-outline' }[] = [
  { id: 'cash', label: 'Cash or checking', icon: 'cash-outline' },
  { id: 'home', label: 'Home', icon: 'home-outline' },
  { id: 'car', label: 'Car', icon: 'car-outline' },
  { id: 'business', label: 'Business', icon: 'storefront-outline' },
  { id: 'other', label: 'Other', icon: 'cube-outline' },
];

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** What you own minus what you owe, from what the app already knows. */
export function netWorth(state: AppState, now: Date = new Date()) {
  const inv = portfolioSummary(state, now);
  const savings = state.settings.cushionCents;
  // Money held in sinking funds is yours, set aside for something coming.
  const funds = (state.funds ?? []).filter((f) => !f.closedAt).reduce((t, f) => t + Math.max(0, fundBalance(state, f, now).balance), 0);
  const other = state.tools.assets.reduce((t, a) => t + a.valueCents, 0);
  const debts = state.tools.debts.reduce((t, d) => t + debtNow(state, d, now).balance, 0);
  // The income buffer, for people whose pay varies, is savings too.
  const buffer = state.settings.incomeKind === 'varies' ? paycheckIn(state.settings, cycleBounds(now, state.settings.pay).start).bufferAfter : 0;
  const assets = savings + funds + buffer + inv.total + other;
  const history = state.tools.netWorthHistory;
  const thisMonth = monthKey(now);
  const prev = [...history].reverse().find((h) => h.month < thisMonth) ?? null;
  return {
    assets,
    debts,
    net: assets - debts,
    savings,
    funds,
    buffer,
    investments: inv.total,
    investmentsLoading: inv.missing.length > 0,
    other,
    prev,
    change: prev ? assets - debts - prev.cents : null,
    empty: assets === 0 && debts === 0,
  };
}

/** Keep the latest value of each month, about three years of them. */
export function recordMonth(history: { month: string; cents: number }[], cents: number, now: Date = new Date()) {
  const month = monthKey(now);
  const last = history[history.length - 1];
  if (last?.month === month && last.cents === cents) return history;
  const next = last?.month === month ? [...history.slice(0, -1), { month, cents }] : [...history, { month, cents }];
  return next.slice(-36);
}

export const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  try {
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long' });
  } catch {
    return key;
  }
};
