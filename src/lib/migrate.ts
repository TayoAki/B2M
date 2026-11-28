import { AppState, DEFAULT_STATE, Settings } from './budget';
import { DEFAULT_NOTIFY } from './notifyData';
import { DEFAULT_PORTFOLIO } from './portfolioData';
import { DEFAULT_STREAK } from './streakData';
import { DEFAULT_TOOLS } from './toolsData';

/** Brings data saved by older versions up to date. */
export function migrate(saved: Partial<AppState> & { settings?: Partial<Settings> & { payday?: number } }): AppState {
  const old: Partial<Settings> & { payday?: number } = saved.settings ?? {};
  const { payday, ...rest } = old;
  const now = Date.now();
  return {
    settings: {
      ...DEFAULT_STATE.settings,
      ...rest,
      pay: rest.pay ?? (payday ? { kind: 'monthly', day: payday } : DEFAULT_STATE.settings.pay),
      startedAt: rest.startedAt || (rest.onboarded ? now : 0),
      checkins: rest.checkins ?? [],
      otherIncome: rest.otherIncome ?? [],
      smoothBills: rest.smoothBills ?? true,
    },
    bills: (saved.bills ?? []).map((b) => ({ ...b, kind: b.kind ?? 'bill', updatedAt: b.updatedAt ?? now })),
    expenses: saved.expenses ?? [],
    wishlist: saved.wishlist ?? [],
    rollovers: saved.rollovers ?? {},
    goal: saved.goal ?? null,
    business: saved.business ?? null,
    tools: {
      ...DEFAULT_TOOLS,
      ...saved.tools,
      giving: { ...DEFAULT_TOOLS.giving, ...saved.tools?.giving },
      credit: { ...DEFAULT_TOOLS.credit, ...saved.tools?.credit },
    },
    streak: { ...DEFAULT_STREAK, ...saved.streak },
    notify: { ...DEFAULT_NOTIFY, ...saved.notify },
    portfolio: { ...DEFAULT_PORTFOLIO, ...saved.portfolio },
    trips: saved.trips ?? [],
    funds: saved.funds ?? [],
    household: saved.household ?? null,
  };
}
