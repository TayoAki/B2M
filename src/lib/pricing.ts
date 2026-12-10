// Custom suit price, from server/catalog/pricing.json: one flat price for any suit the
// customer builds (any cloth, two- or three-piece, every style option, monogram).
import table from '../../server/catalog/pricing.json';
import type { SuitDesign } from './types';

export const pricesConfirmed = table.confirmed;
export const FLAT_PRICE = table.flat;
export const DEPOSIT = table.deposit;

export type PriceLine = { label: string; amount: number };

const garmentName = { suit: 'suit', tuxedo: 'tuxedo', dinner: 'velvet dinner suit' } as const;

/** The price of a design: always the one flat price. */
export function priceLines(d: SuitDesign): PriceLine[] {
  const g = d.fabric?.look ?? 'suit';
  const what = `Made-to-measure ${d.vest ? 'three-piece ' : 'two-piece '}${garmentName[g]}`.replace('two-piece velvet', 'velvet');
  return [{ label: what, amount: FLAT_PRICE }];
}

export const priceOf = (d: SuitDesign) => priceLines(d).reduce((a, l) => a + l.amount, 0);

/** Nothing changes the price, so no choice adds to it. */
export const deltaFor = (_d: SuitDesign, _change: Partial<SuitDesign>) => 0;
export const clothExtra = (_kind: string) => 0;

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const money = (cents: number) => usd.format(cents / 100);
export const plus = (cents: number) => (cents > 0 ? `+${money(cents)}` : cents < 0 ? `−${money(-cents)}` : '');
