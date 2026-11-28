import { allBills, type AppState, type Bill, cycleBounds, type Expense, startOfDay } from './budget';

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

/**
 * spend: a purchase, added as spending. bill: rent, utilities, a loan or subscription, which the
 * plan already pays from the paycheck, so it is matched to a bill (or offered as a new one), never
 * added as spending. paycheck/income: money in. transfer: between your own accounts. card-payment:
 * paying off a card, whose purchases are counted one by one.
 */
export type BankKind = 'spend' | 'bill' | 'paycheck' | 'income' | 'transfer' | 'card-payment' | 'refund';

const BILL_DETAILED = /LOAN_PAYMENTS_(MORTGAGE|CAR|STUDENT|PERSONAL|OTHER)|INSURANCE|TV_AND_MOVIES|MUSIC_AND_AUDIO|GYMS_AND_FITNESS|TELECOMMUNICATION|INTERNET|PHONE|SUBSCRIPTION/;

export function kindOf(t: BankTxn): BankKind {
  const d = t.detailed ?? '';
  if (t.amountCents < 0) {
    if (t.primary === 'INCOME') return 'income';
    if (t.primary === 'TRANSFER_IN') return 'transfer';
    return 'refund';
  }
  if (t.primary === 'TRANSFER_OUT' || t.primary === 'TRANSFER_IN') return 'transfer';
  if (d.includes('CREDIT_CARD_PAYMENT')) return 'card-payment';
  if (t.primary === 'RENT_AND_UTILITIES' || t.primary === 'LOAN_PAYMENTS' || BILL_DETAILED.test(d)) return 'bill';
  if (t.primary === 'INCOME') return 'income';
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
const KIND_WORDS: [RegExp, RegExp][] = [
  [/\brent\b/, /RENT_AND_UTILITIES_RENT/],
  [/mortgage/, /LOAN_PAYMENTS_MORTGAGE/],
  [/internet|wifi|wi-fi|cable/, /INTERNET_AND_CABLE/],
  [/electric|power|gas & electric/, /GAS_AND_ELECTRICITY/],
  [/water|sewer/, /WATER/],
  [/phone|mobile|cell/, /TELEPHONE/],
  [/car payment|auto loan|car loan/, /LOAN_PAYMENTS_CAR/],
  [/student loan/, /LOAN_PAYMENTS_STUDENT/],
  [/insurance/, /INSURANCE/],
];

export function findBill(t: BankTxn, bills: Bill[]): Bill | null {
  const words = t.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  let amountOnly: Bill | null = null;
  for (const b of bills) {
    const close = Math.abs(b.amountCents - t.amountCents) <= b.amountCents * 0.1;
    if (!close) continue;
    const name = b.name.toLowerCase();
    if (words.some((w) => name.includes(w)) || name.split(/[^a-z0-9]+/).some((w) => w.length >= 4 && t.name.toLowerCase().includes(w))) return b;
    // Rent is often paid to a landlord or property name: match by the bank's category instead.
    if (KIND_WORDS.some(([re, cat]) => re.test(name) && cat.test(t.detailed ?? ''))) return b;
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
  /** The bill in the plan it pays. */
  bill: Bill | null;
  /** A paycheck: the start of the pay cycle it belongs to, and what the plan expected. */
  cycle?: number;
  planned?: number;
};

const DAY_MS = 864e5;
/** The pay cycle a deposit belongs to: the one starting on the payday nearest to it (deposits can land a day or two early). */
export function cycleFor(state: AppState, ts: number): number {
  const pay = state.settings.pay;
  const here = cycleBounds(new Date(ts), pay);
  const toNext = here.end.getTime() - startOfDay(ts).getTime();
  return (toNext <= 3 * DAY_MS ? here.end : here.start).getTime();
}

/**
 * Sort new bank transactions against the plan. Spending already logged is linked; bills are
 * matched to a bill (paid) or offered as new ones; paychecks are checked against the plan;
 * transfers and card payments are shown but never counted.
 */
export function suggest(state: AppState, txns: BankTxn[]): Suggestion[] {
  const taken = new Set<string>();
  const bills = allBills(state);
  return [...txns]
    .sort((a, z) => a.date.localeCompare(z.date))
    .map((txn): Suggestion => {
      let kind = kindOf(txn);
      const category = categoryFor(txn);
      if (kind === 'income' && Math.abs(txn.amountCents) >= state.settings.incomeCents * 0.5 && state.settings.incomeCents > 0) {
        const cycle = cycleFor(state, txnTime(txn));
        const planned = state.settings.paychecks?.[String(cycle)] ?? state.settings.incomeCents;
        return { txn, kind: 'paycheck', category, logged: null, bill: null, cycle, planned };
      }
      if (kind === 'spend' || kind === 'bill') {
        const logged = findLogged(txn, state.expenses, taken);
        if (logged) {
          taken.add(logged.id);
          return { txn, kind: 'spend', category, logged, bill: null };
        }
        const bill = findBill(txn, bills);
        if (bill) kind = 'bill';
        return { txn, kind, category, logged: null, bill };
      }
      return { txn, kind, category, logged: null, bill: null };
    })
    .reverse();
}

/**
 * Whether a person has to decide: new spending, a paycheck or bill that came in different from the
 * plan, or a payment that looks like a bill not in the plan. Everything else is confirmed quietly.
 */
export function needsDecision(x: Suggestion) {
  if (x.logged) return false;
  const amount = Math.abs(x.txn.amountCents);
  if (x.kind === 'spend') return true;
  if (x.kind === 'paycheck') return Math.abs(amount - (x.planned ?? 0)) > Math.max(100, (x.planned ?? 0) * 0.01);
  if (x.kind === 'bill') return !x.bill || Math.abs(x.bill.amountCents - amount) > 1;
  return false;
}

/**
 * What is waiting for the person, the same on Today and the bank screen: new purchases and paychecks
 * since they started with Leftover (from the start of that paycheck), and any payment that looks like a bill.
 */
export function toReview(state: AppState, all: Suggestion[]) {
  const since = cycleBounds(state.settings.startedAt ? new Date(state.settings.startedAt) : new Date(), state.settings.pay).start.getTime();
  const recent = (x: Suggestion) => new Date(x.txn.date + 'T12:00:00').getTime() >= since;
  const fresh = all.filter((x) => !x.logged && x.kind === 'spend' && recent(x));
  const plan = all.filter((x) => needsDecision(x) && (x.kind === 'bill' || (x.kind === 'paycheck' && recent(x))));
  return { fresh, plan, count: fresh.length + plan.length };
}

/** A new bill from a bank payment: due on the same day each month. */
export const billFrom = (s: Suggestion) => {
  const [, , d] = s.txn.date.split('-').map(Number);
  const subscription = /TV_AND_MOVIES|MUSIC_AND_AUDIO|GYMS_AND_FITNESS|SUBSCRIPTION/.test(s.txn.detailed ?? '');
  return { name: s.txn.name.slice(0, 40), amountCents: s.txn.amountCents, day: d, kind: (subscription ? 'subscription' : 'bill') as Bill['kind'] };
};

/** What adding a bank transaction logs. */
export const expenseFrom = (s: Suggestion, category = s.category): Omit<Expense, 'id'> => ({
  amountCents: Math.abs(s.txn.amountCents),
  category,
  note: s.txn.name.slice(0, 40),
  ts: txnTime(s.txn),
  bankId: s.txn.id,
});
