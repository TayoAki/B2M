/** Types and defaults only, so budget.ts can include them without a circular import. */
export type HoldingKind = 'crypto' | 'stock' | 'account';

export type Holding = {
  id: string;
  kind: HoldingKind;
  name: string;
  symbol: string; // BTC, VOO; empty for accounts
  coinId?: string; // CoinGecko id, for crypto
  quantity: number; // coins or shares; 1 for accounts
  priceCents?: number; // stocks: the price per share you typed
  valueCents?: number; // accounts: what the account is worth
  costCents?: number; // what you paid in total, if you know it
  priceAt?: number; // when a typed price or value was last updated
  addedAt: number;
};

/** A live price. `cents` can be a fraction for coins worth less than a cent. */
export type Price = { cents: number; change24h: number | null; at: number; vs: string };

export type Portfolio = {
  holdings: Holding[];
  prices: Record<string, Price>; // live crypto prices by coin id
  history: { day: string; cents: number }[]; // one value a day, the days the app was opened
};

export const DEFAULT_PORTFOLIO: Portfolio = { holdings: [], prices: {}, history: [] };
