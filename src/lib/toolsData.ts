/** Types and defaults for the money tools. No imports, so any module can load it first. */
/** `dueDay` puts the payment in the budget; the balance then moves from `asOf` with each payment and month of interest. */
export type Debt = { id: string; name: string; balanceCents: number; originalCents: number; apr: number; minCents: number; dueDay?: number; asOf?: number };
export type GiveRequest = {
  id: string;
  person: string;
  amountCents: number;
  reason: string;
  loan: boolean;
  askedAt: number;
  status: 'thinking' | 'gave' | 'declined' | 'repaid';
  decidedAt?: number;
};
export type Windfall = {
  id: string;
  kind: string;
  amountCents: number;
  ts: number;
  parts: { label: string; amountCents: number }[];
};
/** FIRE: enough invested that it pays for your life, so work becomes optional. */
export type FirePlan = {
  age: number;
  spendYearCents: number | null; // null: use what your life costs today, from the app
  returnPct: number; // yearly growth after inflation
  withdrawPct: number; // the share you can take out each year
  extraMonthlyCents: number; // trying out investing more (or less) than the plan
};
export const DEFAULT_FIRE: Omit<FirePlan, 'age'> = { spendYearCents: null, returnPct: 5, withdrawPct: 4, extraMonthlyCents: 0 };

/** Something you own that is not cash or investments: a home, a car, a business. */
export type Asset = { id: string; name: string; kind: 'home' | 'car' | 'business' | 'cash' | 'other'; valueCents: number; updatedAt: number };

export type Tools = {
  giving: { yearLimitCents: number; requests: GiveRequest[] };
  debts: Debt[];
  credit: { done: string[]; limitCents: number; balanceCents: number; scores: { score: number; ts: number }[]; reportCheckedAt?: number };
  year: { startedAt: number; done: string[] } | null;
  windfalls: Windfall[];
  taxRate: number;
  includeDebtMins: boolean;
  fire: FirePlan | null;
  /** Extra each month toward debt, on top of the minimums; goes to the highest interest first. */
  debtExtraCents: number;
  assets: Asset[];
  netWorthHistory: { month: string; cents: number }[]; // YYYY-MM, latest value that month
  protection: Record<string, number>; // checklist item id -> when it was done
};

export const DEFAULT_TOOLS: Tools = {
  giving: { yearLimitCents: 0, requests: [] },
  debts: [],
  credit: { done: [], limitCents: 0, balanceCents: 0, scores: [] },
  year: null,
  windfalls: [],
  taxRate: 22,
  includeDebtMins: true,
  fire: null,
  debtExtraCents: 0,
  assets: [],
  netWorthHistory: [],
  protection: {},
};

