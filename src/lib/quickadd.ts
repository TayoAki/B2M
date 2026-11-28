import type { AppState, Expense } from './budget';
import { categoryById } from './categories';

export type QuickAdd = { id: string; label: string; amountCents: number; category: string; note: string; learned?: boolean };

const keyOf = (category: string, note: string, amountCents: number) => `${category}|${note.trim().toLowerCase()}|${amountCents}`;
export const quickKey = (q: Pick<QuickAdd, 'category' | 'note' | 'amountCents'>) => keyOf(q.category, q.note, q.amountCents);

/**
 * One-tap buttons for things you buy often: the ones you saved, then purchases you have logged at
 * least three times in the last 60 days at the same price, most frequent first.
 */
export function quickAdds(state: AppState, now: Date = new Date(), max = 6): QuickAdd[] {
  const saved = (state.settings.quickAdds ?? []).map((q) => ({ ...q, learned: false }));
  const hidden = new Set(state.settings.hiddenQuickAdds ?? []);
  const taken = new Set(saved.map(quickKey));
  const since = now.getTime() - 60 * 86400000;
  const groups = new Map<string, { e: Expense; n: number; last: number }>();
  for (const e of state.expenses) {
    if (e.ts < since || e.tripId || e.fundId) continue;
    const k = keyOf(e.category, e.note, e.amountCents);
    const g = groups.get(k);
    if (g) {
      g.n++;
      g.last = Math.max(g.last, e.ts);
    } else groups.set(k, { e, n: 1, last: e.ts });
  }
  const learned = [...groups.entries()]
    .filter(([k, g]) => g.n >= 3 && !taken.has(k) && !hidden.has(k))
    .sort((a, z) => z[1].n - a[1].n || z[1].last - a[1].last)
    .map(([k, g]) => ({
      id: `learned-${k}`,
      label: g.e.note.trim() || categoryById(g.e.category).label,
      amountCents: g.e.amountCents,
      category: g.e.category,
      note: g.e.note.trim(),
      learned: true,
    }));
  return [...saved, ...learned].slice(0, max);
}
