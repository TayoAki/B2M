import type { AppState, Expense } from './budget';

/**
 * What counts as a change worth syncing: what the person entered. Things the app updates on
 * its own when it opens (live prices, the streak settling, which notes were seen) do not, so
 * opening the app on one device never overwrites edits made on another.
 */
export function contentKey(s: AppState): string {
  const { snoozed, notesSeenAt, pendingInvite, householdEndedAt, ...settings } = s.settings;
  void snoozed;
  void notesSeenAt;
  void pendingInvite;
  void householdEndedAt;
  const { netWorthHistory, ...tools } = s.tools;
  void netWorthHistory;
  return JSON.stringify([
    settings,
    s.bills,
    s.expenses,
    s.wishlist,
    s.rollovers,
    s.goal,
    s.business,
    tools,
    s.trips,
    s.funds,
    s.portfolio.holdings,
    s.notify,
  ]);
}

/** A short fingerprint of the content, to tell whether anything changed since the last sync. */
export function fingerprint(s: AppState): string {
  const text = contentKey(s);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return `${text.length}:${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/**
 * Both this device and another one changed the budget since the last sync. Spending is merged
 * one purchase at a time: new ones from either side are kept, and one deleted on either side is
 * gone. For everything else (plan, bills, goals) this device's version wins.
 * `lastIds` are the expense ids both sides had at the last sync.
 */
export function mergeBudgets(local: AppState, remote: AppState, lastIds: string[]): AppState {
  const before = new Set(lastIds);
  const localIds = new Set(local.expenses.map((e) => e.id));
  const remoteIds = new Set(remote.expenses.map((e) => e.id));
  const kept = local.expenses.filter((e) => !before.has(e.id) || remoteIds.has(e.id)); // drop ones deleted elsewhere
  const added = remote.expenses.filter((e) => !localIds.has(e.id) && !before.has(e.id)); // new elsewhere
  const expenses: Expense[] = [...kept, ...added].sort((a, z) => z.ts - a.ts);
  return { ...local, expenses };
}
