// Tax and shipping for an order: the one rule set the app (to show the total) and the server
// (to charge it) both use. Settings live in server/catalog/charges.json.

export const STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'PR', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

/**
 * @typedef {{ type: 'pickup', store: string } | { type: 'ship', state: string, zip?: string }} Fulfilment
 * @typedef {{ subtotal: number, shipping: number, shippingLabel: string, taxRate: number, tax: number, taxLabel: string, total: number, problem: string | null }} Quote
 */

/** The shipping fee for a US state, in cents. */
export function shippingFee(table, state) {
  const s = String(state || '').toUpperCase();
  const z = table.shipping;
  if (z.far.states.includes(s)) return z.far.fee;
  if (z.near.states.includes(s)) return z.near.fee;
  return z.standard.fee;
}

/** Tax rate (percent) for a pickup store (matched by name) or a shipping state. */
export function taxRate(table, f) {
  if (f.type === 'pickup') {
    const hit = Object.entries(table.tax.pickup).find(([k]) => String(f.store || '').toLowerCase().includes(k.toLowerCase()));
    return hit ? hit[1] : table.tax.pickupDefault;
  }
  return table.tax.ship[String(f.state || '').toUpperCase()] ?? 0;
}

const pct = (n) => `${Number(n.toFixed(3))}%`;

/**
 * Totals for an order: subtotal (cents) plus shipping and sales tax.
 * @param {object} table charges.json
 * @param {number} subtotal cents
 * @param {Fulfilment | null | undefined} f
 * @returns {Quote}
 */
export function quote(table, subtotal, f) {
  const base = { subtotal, shipping: 0, shippingLabel: '', taxRate: 0, tax: 0, taxLabel: '', total: subtotal, problem: null };
  if (!f) return { ...base, problem: 'Choose pickup or shipping.' };
  if (f.type === 'ship') {
    const state = String(f.state || '').toUpperCase();
    if (!STATES.includes(state)) return { ...base, problem: 'Choose the state to ship to.' };
    if (f.zip && !/^\d{5}(-\d{4})?$/.test(f.zip)) return { ...base, problem: 'Enter a 5-digit ZIP code.' };
    const shipping = shippingFee(table, state);
    const rate = taxRate(table, f);
    const tax = Math.round(((subtotal + (table.tax.taxShipping ? shipping : 0)) * rate) / 100);
    return {
      ...base,
      shipping,
      shippingLabel: `Shipping to ${state}`,
      taxRate: rate,
      tax,
      taxLabel: rate ? `Sales tax (${state}, ${pct(rate)})` : `Sales tax (${state}: none collected)`,
      total: subtotal + shipping + tax,
    };
  }
  if (f.type === 'pickup') {
    if (!f.store) return { ...base, problem: 'Choose a store.' };
    const rate = taxRate(table, f);
    const tax = Math.round((subtotal * rate) / 100);
    return { ...base, shippingLabel: `Pickup at ${f.store}`, taxRate: rate, tax, taxLabel: `Sales tax (${pct(rate)})`, total: subtotal + tax };
  }
  return { ...base, problem: 'Choose pickup or shipping.' };
}
