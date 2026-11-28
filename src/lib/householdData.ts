/**
 * A shared budget for two people. Each change is an event; both phones keep the full list and
 * build the same picture from it. Events travel end-to-end encrypted, so the server only ever
 * holds data it cannot read. No imports here, so the budget math can use it anywhere.
 */
export type HouseholdEvent = { eid: string; at: number; by: string } & (
  | { k: 'member'; name: string }
  | { k: 'expense'; id: string; amountCents: number; category: string; note: string; ts: number; paidBy: string; split: number } // split: % the payer covers
  | { k: 'delete'; id: string }
  | { k: 'settle'; amountCents: number; from: string; to: string }
  | { k: 'budget'; cents: number }
  | { k: 'note'; id: string; text: string; list: boolean; done: boolean } // a note, or a checklist item; later ones with the same id replace it
);

export type Household = {
  id: string; // 32 hex characters
  keyHex: string; // 256-bit AES key; never leaves the phones except inside the invite code
  token: string; // lets these two phones write; derived from the key
  me: string; // my member id
  seq: number; // last server sequence number received
  events: HouseholdEvent[]; // confirmed by the server, oldest first
  pending: HouseholdEvent[]; // made here, not yet sent
  syncedAt: number | null;
  error: string | null;
  joinedAt: number;
};

export type SharedExpense = Extract<HouseholdEvent, { k: 'expense' }>;
export type SharedNote = Extract<HouseholdEvent, { k: 'note' }> & { createdBy: string; createdAt: number };

/** Everything both phones agree on, built from the events. */
export function householdView(h: Household) {
  const all = [...h.events, ...h.pending.filter((p) => !h.events.some((e) => e.eid === p.eid))];
  const members = new Map<string, string>();
  const expenses = new Map<string, SharedExpense>();
  const settles: Extract<HouseholdEvent, { k: 'settle' }>[] = [];
  const notes = new Map<string, SharedNote>();
  let budgetCents = 0;
  for (const e of all) {
    if (e.k === 'member') members.set(e.by, e.name);
    else if (e.k === 'expense') expenses.set(e.id, e);
    else if (e.k === 'delete') {
      expenses.delete(e.id);
      notes.delete(e.id);
    } else if (e.k === 'note') {
      // Keep who wrote it first and when, even after it is ticked off or edited.
      const first = notes.get(e.id);
      notes.set(e.id, { ...e, createdBy: first?.createdBy ?? e.by, createdAt: first?.createdAt ?? e.at });
    }
    else if (e.k === 'settle') settles.push(e);
    else if (e.k === 'budget') budgetCents = e.cents;
  }
  const partnerId = [...members.keys()].find((id) => id !== h.me) ?? null;
  const list = [...expenses.values()].sort((a, z) => z.ts - a.ts);

  // Balance from my side: positive means my partner owes me.
  let balance = 0;
  for (const x of list) {
    const payerShare = Math.round((x.amountCents * x.split) / 100);
    if (x.paidBy === h.me) balance += x.amountCents - payerShare;
    else balance -= x.amountCents - payerShare;
  }
  for (const s of settles) {
    if (s.from === h.me) balance += s.amountCents;
    else if (s.to === h.me) balance -= s.amountCents;
  }
  return {
    members,
    myName: members.get(h.me) ?? 'You',
    partnerId,
    partnerName: partnerId ? members.get(partnerId)! : null,
    expenses: list,
    settles,
    budgetCents,
    balance,
    // Open list items first, then notes and done items, newest first in each group.
    notes: [...notes.values()].sort((a, z) => Number(a.list && a.done) - Number(z.list && z.done) || z.createdAt - a.createdAt),
    pendingCount: h.pending.length,
  };
}

/** My part of a shared expense: what it really costs me, whoever paid at the till. */
export const myShare = (x: SharedExpense, me: string) => {
  const payerShare = Math.round((x.amountCents * x.split) / 100);
  return x.paidBy === me ? payerShare : x.amountCents - payerShare;
};
