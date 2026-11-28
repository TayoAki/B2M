import type { AppState } from './budget';
import { CATEGORY_WORDS } from './ask';
import { activeCategories } from './categories';

/** Where in the note a word or phrase first appears, as a whole word; -1 if not at all. */
function at(note: string, word: string) {
  const m = new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).exec(note);
  return m ? m.index + m[1].length : -1;
}

/**
 * The category a note most likely means: whatever this person used before for the same note;
 * else the category of the first word that names one ("uber home" is Transport, not Home);
 * else nothing (keep the current choice).
 */
export function guessCategory(note: string, state: AppState): string | null {
  const n = note.trim().toLowerCase();
  if (n.length < 2) return null;
  const counts = new Map<string, number>();
  for (const e of state.expenses) {
    if (e.note.trim().toLowerCase() === n) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  }
  if (counts.size) return [...counts.entries()].sort((a, z) => z[1] - a[1])[0][0];
  let best: { id: string; pos: number } | null = null;
  const consider = (id: string, word: string) => {
    const pos = at(n, word);
    if (pos >= 0 && (!best || pos < best.pos)) best = { id, pos };
  };
  for (const c of activeCategories()) if (c.id !== 'other') consider(c.id, c.label.toLowerCase());
  for (const [id, words] of Object.entries(CATEGORY_WORDS)) for (const w of words) consider(id, w);
  return (best as { id: string; pos: number } | null)?.id ?? null;
}
