import { allBills, type AppState, type Bill, type Expense, startOfDay } from './budget';

/**
 * Bank transactions from Plaid become suggestions, not spending: Leftover's number is built from
 * what you log, so a purchase you already logged must not count twice, and rent or a card
 * payment is already in the plan as a bill. Each one is matched first; what is left waits in
 * the bank inbox for one tap.
 */
export type BankTxn = {
  id: string; // Plaid transaction_id
  itemId: string;
  account: string; // "Chase Checking ••1234"
  amountCents: number; // positive: money out
  date: string; // YYYY-MM-DD, the day it happened
  name: string; // merchant name, or the bank's description
  primary: string | null; // personal_finance_category.primary
  detailed: string | null;
  pending: boolean;
  currency: string | null;
};

export type BankKind = 'spend' | 'bill' | 'not-spending';

/** Money in, moving money between your own accounts, and loan payments are not spending. */
const NOT_SPENDING = new Set(['INCOME', 'TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_PAYMENTS', 'LOAN_DISBURSEMENTS']);

export function kindOf(t: BankTxn): BankKind {
  if (t.amountCents <= 0) return 'not-spending'; // refunds and deposits
  if (t.primary && NOT_SPENDING.has(t.primary)) return 'not-spending';
  if (t.primary === 'RENT_AND_UTILITIES') return 'bill';
  return 'spend';
}

/** Plaid's categories to Leftover's built-in ones. */
export function categoryFor(t: BankTxn): string {
  const d = t.detailed ?? '';
  switch (t.primary) {
    case 'FOOD_AND_DRINK':
      if (d.includes('GROCERIES')) return 'groceries';
      if (d.includes('COFFEE')) return 'coffee';
      return 'food';
    case 'TRANSPORTATION':
    case 'TRAVEL':
      return 'transport';
    case 'GENERAL_MERCHANDISE':
      if (d.includes('SUPERSTORES') || d.includes('DISCOUNT')) return 'shopping';
      return 'shopping';
    case 'ENTERTAINMENT':
      return 'fun';
    case 'MEDICAL':
    case 'PERSONAL_CARE':
      return 'health';
    case 'HOME_IMPROVEMENT':
    case 'RENT_AND_UTILITIES':
      return 'home';
    case 'GOVERNMENT_AND_NON_PROFIT':
      return d.includes('DONATIONS') ? 'giving' : 'other';
    default:
      return 'other';
  }
}

/** The bank's date as local noon, so it lands on the right day in every time zone. */
export const txnTime = (t: BankTxn) => {
  const [y, m, d] = t.date.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};

const DAY = 864e5;

/**
 * A logged purchase that is this bank transaction: same amount (tips and card holds can move it a
 * little, so within 20% when the bank's is bigger, as with a tip), within 3 days before or 1 after.
 */
export function findLogged(t: BankTxn, expenses: Expense[], taken: Set<string>): Expense | null {
  const when = startOfDay(txnTime(t)).getTime();
  let best: Expense | null = null;
  let bestScore = Infinity;
  for (const e of expenses) {
    if (taken.has(e.id) || e.bankId) continue;
    const days = (when - startOfDay(e.ts).getTime()) / DAY; // bank posts on or after the purchase
    if (days < -1 || days > 3) continue;
    const diff = t.amountCents - e.amountCents;
    const exact = diff === 0;
    const tipped = diff > 0 && diff <= e.amountCents * 0.2;
    if (!exact && !tipped) continue;
    const score = Math.abs(days) + (exact ? 0 : 2);
    if (score < bestScore) {
      best = e;
      bestScore = score;
    }
  }
  return best;
}

/** A bill in the plan that this payment is, by amount (within 10%) and a word of the name. */
export function findBill(t: BankTxn, bills: Bill[]): Bill | null {
  const words = t.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  let amountOnly: Bill | null = null;
  for (const b of bills) {
    const close = Math.abs(b.amountCents - t.amountCents) <= b.amountCents * 0.1;
    if (!close) continue;
    const name = b.name.toLowerCase();
    if (words.some((w) => name.includes(w)) || name.split(/[^a-z0-9]+/).some((w) => w.length >= 4 && t.name.toLowerCase().includes(w))) return b;
    if (Math.abs(b.amountCents - t.amountCents) <= 1) amountOnly = b;
  }
  return amountOnly;
}

export type Suggestion = {
  txn: BankTxn;
  kind: BankKind;
  category: string;
  /** Already logged by hand: link them instead of adding. */
  logged: Expense | null;
  /** Already in the plan as a bill. */
  bill: Bill | null;
};

/**
 * Sort new bank transactions: already logged, a bill in the plan, not spending, or new spending
 * to add. Transactions already handled (added, linked or skipped) are not passed in.
 */
export function suggest(state: AppState, txns: BankTxn[]): Suggestion[] {
  const taken = new Set<string>();
  const bills = allBills(state);
  return [...txns]
    .sort((a, z) => a.date.localeCompare(z.date))
    .map((txn) => {
      const kind = kindOf(txn);
      const logged = kind === 'not-spending' ? null : findLogged(txn, state.expenses, taken);
      if (logged) taken.add(logged.id);
      const bill = !logged && kind !== 'not-spending' ? findBill(txn, bills) : null;
      return { txn, kind: bill ? 'bill' : kind, category: categoryFor(txn), logged, bill };
    })
    .reverse();
}

/** What adding a bank transaction logs. */
export const expenseFrom = (s: Suggestion, category = s.category): Omit<Expense, 'id'> => ({
  amountCents: s.txn.amountCents,
  category,
  note: s.txn.name.slice(0, 40),
  ts: txnTime(s.txn),
  bankId: s.txn.id,
});
