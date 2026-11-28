// Custom suit prices, from server/catalog/pricing.json. Until Nyoni confirms them, every
// price shows as an estimate.
import table from '../../server/catalog/pricing.json';
import type { SuitDesign } from './types';

export const pricesConfirmed = table.confirmed;

type Table = Omit<typeof table, 'options' | 'cloth'> & { options: Record<string, Record<string, number>>; cloth: Record<string, number> };
const t = table as unknown as Table;

const garmentName = { suit: 'suit', tuxedo: 'tuxedo', dinner: 'velvet dinner suit' } as const;

export type PriceLine = { label: string; amount: number };

/** The price of a design, line by line. Older designs without a factory fabric are priced as a suit. */
export function priceLines(d: SuitDesign): PriceLine[] {
  const g = d.fabric?.look ?? 'suit';
  const lines: PriceLine[] = [{ label: `Made-to-measure ${d.vest ? 'three-piece ' : 'two-piece '}${garmentName[g]}`.replace('two-piece velvet', 'velvet'), amount: t.base[g] }];
  if (d.vest) lines.push({ label: 'Matching waistcoat', amount: t.waistcoat });
  const cloth = d.fabric ? t.cloth[d.fabric.kind] ?? 0 : 0;
  if (cloth) lines.push({ label: `${d.fabric!.kind.split(' /')[0]} cloth`, amount: cloth });
  const double = t.options.closure?.[d.closure] ?? 0;
  if (double) lines.push({ label: 'Double-breasted', amount: double });
  if (d.monogram.trim()) lines.push({ label: `Monogram “${d.monogram.trim()}”`, amount: t.monogram });
  return lines;
}

export const priceOf = (d: SuitDesign) => priceLines(d).reduce((a, l) => a + l.amount, 0);

/** What picking this would add to the price, compared with the design as it is now. */
export function deltaFor(d: SuitDesign, change: Partial<SuitDesign>) {
  return priceOf({ ...d, ...change }) - priceOf(d);
}

export const clothExtra = (kind: string) => t.cloth[kind] ?? 0;

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const money = (cents: number) => usd.format(cents / 100);
export const plus = (cents: number) => (cents > 0 ? `+${money(cents)}` : cents < 0 ? `−${money(-cents)}` : '');
