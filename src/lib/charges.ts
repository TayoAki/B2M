// Tax and shipping for an order, using the same rules the server charges with
// (server/charges.mjs and server/catalog/charges.json).
import table from '../../server/catalog/charges.json';
import { quote, STATES, type Fulfilment, type Quote } from '../../server/charges.mjs';

export { STATES };
export type { Fulfilment, Quote };

export const quoteFor = (subtotal: number, f: Fulfilment | null | undefined): Quote => quote(table, subtotal, f);
