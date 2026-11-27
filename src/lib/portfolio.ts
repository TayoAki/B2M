import { AppState, fmt, paidToYou } from './budget';
import { dayKey } from './streak';
import type { Holding, Portfolio, Price } from './portfolioData';

/** Stablecoins track a currency, so they count as cash, not as crypto risk. */
export const STABLECOINS = new Set(['tether', 'usd-coin', 'dai', 'first-digital-usd', 'paypal-usd', 'ethena-usde', 'true-usd', 'euro-coin']);

/** A few coins to pick from before typing anything. */
export const POPULAR_COINS = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  { id: 'solana', symbol: 'SOL', name: 'Solana' },
  { id: 'ripple', symbol: 'XRP', name: 'XRP' },
  { id: 'usd-coin', symbol: 'USDC', name: 'USDC' },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
];

/** Currency symbols in the app, as the codes price feeds use. */
const VS: Record<string, string> = { $: 'usd', '€': 'eur', '£': 'gbp', '¥': 'jpy', '₹': 'inr', kr: 'sek', R$: 'brl', A$: 'aud', C$: 'cad' };
export const vsCurrency = (symbol: string) => VS[symbol] ?? 'usd';

/** A live price older than this is shown as out of date. */
export const PRICE_FRESH_MS = 15 * 60 * 1000;
/** A typed stock price older than this gets a nudge to update it. */
export const TYPED_STALE_MS = 30 * 86400000;

/**
 * Reads amounts like "0.00042", "0,5" or "1,234.5". Unlike money, coins can have up to 8 decimals,
 * so a comma followed by three digits is a thousands mark only when another separator follows it.
 */
export function parseQuantity(text: string): number {
  const t = text.replace(/\s/g, '').replace(/[^0-9.,]/g, '');
  if (!t) return 0;
  const lastDot = t.lastIndexOf('.');
  const lastComma = t.lastIndexOf(',');
  let norm: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // Both present: the later one is the decimal mark.
    norm = lastDot > lastComma ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  } else if (lastComma >= 0) {
    const parts = t.split(',');
    norm = parts.length > 2 ? parts.join('') : t.replace(',', '.');
  } else {
    const parts = t.split('.');
    norm = parts.length > 2 ? parts.join('') : t;
  }
  const n = Number(norm);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1e8) / 1e8 : 0;
}

/** Up to 8 decimals with no trailing zeros, e.g. 0.00042 or 12.5. */
export function formatQuantity(n: number): string {
  if (!n) return '0';
  const s = n.toFixed(n >= 1000 ? 2 : 8).replace(/\.?0+$/, '');
  const [whole, frac] = s.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '');
}

export type Bucket = 'stocks' | 'crypto' | 'cash' | 'accounts';
export const BUCKET_LABEL: Record<Bucket, string> = { stocks: 'Stocks and funds', crypto: 'Crypto', cash: 'Stablecoins', accounts: 'Accounts' };

export const bucketOf = (h: Holding): Bucket =>
  h.kind === 'stock' ? 'stocks' : h.kind === 'account' ? 'accounts' : h.coinId && STABLECOINS.has(h.coinId) ? 'cash' : 'crypto';

/**
 * What one holding is worth now, or null when its live price has not loaded yet. A price fetched
 * in another currency (before a currency change) counts as not loaded, never as a wrong number.
 */
export function holdingValue(h: Holding, prices: Portfolio['prices'], vs?: string): number | null {
  if (h.kind === 'account') return h.valueCents ?? 0;
  if (h.kind === 'stock') return Math.round(h.quantity * (h.priceCents ?? 0));
  const p = h.coinId ? prices[h.coinId] : undefined;
  return p && (!vs || p.vs === vs) ? Math.round(h.quantity * p.cents) : null;
}

export function portfolioSummary(state: AppState, now: Date = new Date()) {
  const p = state.portfolio;
  const buckets: Record<Bucket, number> = { stocks: 0, crypto: 0, cash: 0, accounts: 0 };
  let total = 0;
  let costKnown = 0;
  let valueWithCost = 0;
  const missing: Holding[] = [];
  const staleTyped: Holding[] = [];
  let oldestLive: number | null = null;
  let change24h = 0; // money change over a day for live coins

  const vs = vsCurrency(state.settings.currency);
  for (const h of p.holdings) {
    const v = holdingValue(h, p.prices, vs);
    if (v === null) {
      missing.push(h);
      continue;
    }
    total += v;
    buckets[bucketOf(h)] += v;
    if (h.costCents && h.costCents > 0) {
      costKnown += h.costCents;
      valueWithCost += v;
    }
    if (h.kind === 'crypto' && h.coinId) {
      const price = p.prices[h.coinId];
      oldestLive = oldestLive === null ? price.at : Math.min(oldestLive, price.at);
      if (price.change24h !== null) change24h += v - v / (1 + price.change24h / 100);
    } else if (h.kind !== 'crypto' && now.getTime() - (h.priceAt ?? h.addedAt) > TYPED_STALE_MS) {
      staleTyped.push(h);
    }
  }

  const gain = costKnown > 0 ? valueWithCost - costKnown : null;
  const plan = paidToYou(state, now);
  const investCents = state.settings.investCents;
  return {
    total,
    buckets,
    gain,
    gainPct: gain !== null && costKnown > 0 ? gain / costKnown : null,
    costKnown,
    change24h: Math.round(change24h),
    /** What the plan has set aside to invest since you started, at today's amount per paycheck. */
    plannedFromPay: investCents > 0 ? plan.checks * investCents : 0,
    paychecks: plan.checks,
    cryptoShare: total > 0 ? buckets.crypto / total : 0,
    missing,
    staleTyped,
    livePricesAt: oldestLive,
    liveStale: oldestLive !== null && now.getTime() - oldestLive > PRICE_FRESH_MS,
  };
}

/** Coin ids that need a price, for one batched request. */
export const coinIds = (p: Portfolio) => [...new Set(p.holdings.filter((h) => h.kind === 'crypto' && h.coinId).map((h) => h.coinId!))];

/** Keep one value per day for the chart; the latest value of the day wins. About 13 months are kept. */
export function recordDay(p: Portfolio, cents: number, now: Date = new Date()): Portfolio {
  if (!p.holdings.length) return p;
  const day = dayKey(now);
  const last = p.history[p.history.length - 1];
  if (last?.day === day && last.cents === cents) return p;
  const history = last?.day === day ? [...p.history.slice(0, -1), { day, cents }] : [...p.history, { day, cents }];
  return { ...p, history: history.slice(-400) };
}

/** Merge fresh prices in without dropping ones the request did not return. */
export const withPrices = (p: Portfolio, fresh: Record<string, Price>): Portfolio => ({ ...p, prices: { ...p.prices, ...fresh } });

/** Chart points for a range, oldest first. */
export function historyFor(p: Portfolio, range: '1M' | '3M' | '1Y' | 'All', now: Date = new Date()) {
  if (range === 'All') return p.history;
  const days = range === '1M' ? 31 : range === '3M' ? 92 : 366;
  const from = dayKey(new Date(now.getTime() - days * 86400000));
  return p.history.filter((x) => x.day >= from);
}

/** A coin or share price; coins under a cent keep enough digits to be readable. */
export function fmtPrice(cents: number, currency: string): string {
  if (cents >= 100) return fmt(Math.round(cents), currency);
  if (cents <= 0) return fmt(0, currency);
  const units = cents / 100;
  const digits = units >= 0.01 ? 4 : Math.min(10, 2 - Math.floor(Math.log10(units)) + 1);
  return fmt(0, currency).replace(/0([.,]0+)?/, units.toFixed(digits).replace(/0+$/, ''));
}
