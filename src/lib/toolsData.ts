/** Types and defaults for the money tools. No imports, so any module can load it first. */
export type Debt = { id: string; name: string; balanceCents: number; originalCents: number; apr: number; minCents: number };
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
export type Tools = {
  giving: { yearLimitCents: number; requests: GiveRequest[] };
  debts: Debt[];
  credit: { done: string[]; limitCents: number; balanceCents: number; scores: { score: number; ts: number }[]; reportCheckedAt?: number };
  year: { startedAt: number; done: string[] } | null;
  windfalls: Windfall[];
  taxRate: number;
  includeDebtMins: boolean;
};

export const DEFAULT_TOOLS: Tools = {
  giving: { yearLimitCents: 0, requests: [] },
  debts: [],
  credit: { done: [], limitCents: 0, balanceCents: 0, scores: [] },
  year: null,
  windfalls: [],
  taxRate: 22,
  includeDebtMins: true,
};

