export const STATES: string[];
export type Fulfilment = { type: 'pickup'; store: string } | { type: 'ship'; state: string; zip?: string };
export type Quote = { subtotal: number; shipping: number; shippingLabel: string; taxRate: number; tax: number; taxLabel: string; total: number; problem: string | null };
export function shippingFee(table: unknown, state: string): number;
export function taxRate(table: unknown, f: Fulfilment): number;
export function quote(table: unknown, subtotal: number, f: Fulfilment | null | undefined): Quote;
