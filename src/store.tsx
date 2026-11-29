import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Bill, cycleBounds, DEFAULT_STATE, Expense, Rollover, Settings, Fund, Trip, uid, WishItem } from './lib/budget';
import type { Business } from './lib/business';
import { rebaseGoal, type Goal } from './lib/goal';
import type { Tools } from './lib/toolsData';
import type { NotifyPrefs } from './lib/notifyData';
import { markActive, markActiveFor, settle } from './lib/streak';
import type { Portfolio } from './lib/portfolioData';
import { registerCategories } from './lib/categories';
import { migrate } from './lib/migrate';
import type { Household } from './lib/householdData';
import { track } from './lib/analytics';

type BillInput = Pick<Bill, 'name' | 'amountCents' | 'day' | 'kind' | 'every' | 'month' | 'everyWeeks' | 'anchor'> & { id?: string };

export { migrate };

const KEY = 'leftover/v1';

type Store = {
  state: AppState;
  ready: boolean;
  /** Bumps every time an expense is added, so screens can celebrate. Not persisted. */
  pulse: number;
  /** The expense just added, for the undo bar. Not persisted. */
  lastAdded: { id: string; amountCents: number; at: number } | null;
  updateSettings: (patch: Partial<Settings>) => void;
  /** Returns the new expense's id, so it can be undone. */
  addExpense: (e: Omit<Expense, 'id'>) => string;
  updateExpense: (e: Expense) => void;
  deleteExpense: (id: string) => void;
  saveBill: (b: BillInput) => void;
  deleteBill: (id: string) => void;
  reviewBill: (id: string) => void;
  markCheckin: (weekStart: number) => void;
  setGoal: (goal: Goal | null) => void;
  /** Decides what happens to what was left when a paycheck ended. */
  decideRollover: (prevStart: number, choice: Rollover['choice'], amountCents: number) => void;
  /** Sets "paid to you first" to a goal's amount. `auto` marks it as a payday adjustment to tell the user about. */
  applyGoalPlan: (amountCents: number, auto: boolean) => void;
  updateWishlist: (change: (list: WishItem[]) => WishItem[]) => void;
  /** Changes the money tools (debts, credit, giving, year plan, windfalls). */
  updateTools: (change: (t: Tools) => Tools) => void;
  updatePortfolio: (change: (p: Portfolio) => Portfolio) => void;
  updateTrips: (change: (t: Trip[]) => Trip[]) => void;
  updateFunds: (change: (f: Fund[]) => Fund[]) => void;
  /** Change the shared budget; null leaves it on this phone. */
  updateHousehold: (change: (h: Household | null) => Household | null) => void;
  /** Remove one of your own categories; its spending moves to Other. */
  deleteCategory: (id: string) => void;
  /** Marks today as a day you showed up, even if you spent nothing. */
  logNoSpend: () => void;
  updateNotify: (patch: Partial<NotifyPrefs>) => void;
  /** Records that a streak milestone has been celebrated. */
  celebrate: (milestone: number) => void;
  /** Changes the business with a function, or sets it (null turns business mode off). */
  updateBusiness: (change: Business | null | ((b: Business) => Business)) => void;
  reset: () => void;
  /** Replaces everything with data from a backup file. */
  restore: (data: Partial<AppState>) => void;
  /** Adds expenses made elsewhere (an AI app), skipping any already here. */
  importExpenses: (list: Expense[]) => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(DEFAULT_STATE);
  // Categories are looked up everywhere by id; keep the user's own ones in step before children render.
  registerCategories(state.settings.customCategories, state.settings.hiddenCategories);
  const [ready, setReady] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [lastAdded, setLastAdded] = useState<Store['lastAdded']>(null);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) {
          const m = migrate(JSON.parse(raw));
          setState({ ...m, streak: settle(m.streak) });
        }
      })
      .catch(async () => {
        // Unreadable save: keep a copy before the fresh state overwrites it.
        const raw = await AsyncStorage.getItem(KEY).catch(() => null);
        if (raw) await AsyncStorage.setItem(KEY + '.unreadable', raw).catch(() => {});
      })
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, [state]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) =>
      setState((s) => {
        const savingsChanged = patch.savingsCents !== undefined && patch.savingsCents !== s.settings.savingsCents;
        const payChanged = patch.pay !== undefined && JSON.stringify(patch.pay) !== JSON.stringify(s.settings.pay);
        // Bank goal progress under the old amount and schedule first, so past paychecks keep the value they really set aside.
        const goal = savingsChanged || payChanged ? rebaseGoal(s, new Date(), payChanged) : s.goal;
        return { ...s, goal, settings: { ...s.settings, ...patch } };
      }),
    [],
  );
  const addExpense = useCallback(
    (e: Omit<Expense, 'id'>) => {
      const id = uid();
      setPulse((n) => n + 1);
      setLastAdded({ id, amountCents: e.amountCents, at: Date.now() });
      setState((s) => {
        if (!s.expenses.length) track('first_purchase');
        return {
          ...s,
          streak: markActiveFor(s.streak, e.ts),
          settings: { ...s.settings, lastCategory: e.category },
          expenses: [{ ...e, id }, ...s.expenses],
        };
      });
      return id;
    },
    [],
  );
  const updateExpense = useCallback(
    (e: Expense) => setState((s) => ({ ...s, expenses: s.expenses.map((x) => (x.id === e.id ? e : x)) })),
    [],
  );
  const deleteExpense = useCallback(
    (id: string) => setState((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== id) })),
    [],
  );
  const saveBill = useCallback(
    (b: BillInput) =>
      setState((s) => {
        const now = Date.now();
        if (!b.id) return { ...s, bills: [...s.bills, { ...b, id: uid(), updatedAt: now }] };
        return {
          ...s,
          bills: s.bills.map((x) =>
            x.id === b.id ? { ...x, ...b, id: x.id, updatedAt: x.amountCents !== b.amountCents ? now : x.updatedAt } : x,
          ),
        };
      }),
    [],
  );
  const deleteBill = useCallback(
    (id: string) => setState((s) => ({ ...s, bills: s.bills.filter((x) => x.id !== id) })),
    [],
  );
  const reviewBill = useCallback(
    (id: string) =>
      setState((s) => ({ ...s, bills: s.bills.map((x) => (x.id === id ? { ...x, reviewedAt: Date.now() } : x)) })),
    [],
  );
  const markCheckin = useCallback(
    (weekStart: number) =>
      setState((s) =>
        s.settings.checkins.includes(weekStart)
          ? s
          : {
              ...s,
              streak: markActive(s.streak),
              settings: { ...s.settings, checkins: [...s.settings.checkins, weekStart] },
            },
      ),
    [],
  );
  const setGoal = useCallback((goal: Goal | null) => setState((s) => ({ ...s, goal })), []);
  const decideRollover = useCallback(
    (prevStart: number, choice: Rollover['choice'], amountCents: number) =>
      setState((s) => {
        const at = Date.now();
        const next = { ...s, rollovers: { ...s.rollovers, [String(prevStart)]: { choice, amountCents, at } } };
        if (choice === 'goal' && s.goal)
          return { ...next, goal: { ...s.goal, deposits: [...s.goal.deposits, { id: uid(), amountCents, ts: at, note: 'Left over from last paycheck' }] } };
        if (choice === 'cushion') return { ...next, settings: { ...s.settings, cushionCents: s.settings.cushionCents + amountCents } };
        return next;
      }),
    [],
  );
  const applyGoalPlan = useCallback(
    (amountCents: number, auto: boolean) =>
      setState((s) => {
        const rebased = s.goal && amountCents !== s.settings.savingsCents ? rebaseGoal(s) : s.goal;
        if (!rebased) return s;
        const from = s.settings.savingsCents;
        const cycle = cycleBounds(new Date(), s.settings.pay).start.getTime();
        return {
          ...s,
          goal: {
            ...rebased,
            adjustedCycle: cycle,
            lastAdjust: auto && from !== amountCents ? { from, to: amountCents, ts: Date.now(), seen: false } : rebased.lastAdjust,
          },
          settings: { ...s.settings, savingsCents: amountCents },
        };
      }),
    [],
  );
  const updateBusiness = useCallback(
    (change: Business | null | ((b: Business) => Business)) =>
      setState((s) => ({
        ...s,
        business: typeof change === 'function' ? (s.business ? change(s.business) : s.business) : change,
      })),
    [],
  );
  const updateWishlist = useCallback(
    (change: (list: WishItem[]) => WishItem[]) => setState((s) => ({ ...s, wishlist: change(s.wishlist) })),
    [],
  );
  const updateTools = useCallback(
    (change: (t: Tools) => Tools) => setState((s) => ({ ...s, tools: change(s.tools) })),
    [],
  );
  const updatePortfolio = useCallback(
    (change: (p: Portfolio) => Portfolio) => setState((s) => ({ ...s, portfolio: change(s.portfolio) })),
    [],
  );
  const deleteCategory = useCallback(
    (id: string) =>
      setState((s) => ({
        ...s,
        settings: { ...s.settings, customCategories: (s.settings.customCategories ?? []).filter((c) => c.id !== id), lastCategory: s.settings.lastCategory === id ? 'other' : s.settings.lastCategory },
        expenses: s.expenses.map((e) => (e.category === id ? { ...e, category: 'other' } : e)),
        wishlist: s.wishlist.map((w) => (w.category === id ? { ...w, category: 'other' } : w)),
      })),
    [],
  );
  const updateHousehold = useCallback((change: (h: Household | null) => Household | null) => setState((s) => ({ ...s, household: change(s.household) })), []);
  const updateFunds = useCallback((change: (f: Fund[]) => Fund[]) => setState((s) => ({ ...s, funds: change(s.funds) })), []);
  const updateTrips = useCallback((change: (t: Trip[]) => Trip[]) => setState((s) => ({ ...s, trips: change(s.trips) })), []);
  const logNoSpend = useCallback(() => {
    setPulse((n) => n + 1);
    setState((s) => ({ ...s, streak: markActive(s.streak) }));
  }, []);
  const updateNotify = useCallback(
    (patch: Partial<NotifyPrefs>) => setState((s) => ({ ...s, notify: { ...s.notify, ...patch } })),
    [],
  );
  const celebrate = useCallback(
    (milestone: number) => setState((s) => ({ ...s, streak: { ...s.streak, celebrated: milestone } })),
    [],
  );
  const restore = useCallback((data: Partial<AppState>) => {
    const m = migrate(data);
    setState({ ...m, streak: settle(m.streak) });
  }, []);
  const importExpenses = useCallback((list: Expense[]) => {
    setState((s) => {
      const have = new Set(s.expenses.map((e) => e.id));
      const fresh = list.filter((e) => e && typeof e.id === 'string' && !have.has(e.id) && e.amountCents > 0);
      if (!fresh.length) return s;
      let streak = s.streak;
      for (const e of fresh) streak = markActiveFor(streak, e.ts);
      return { ...s, streak, expenses: [...fresh, ...s.expenses].sort((a, z) => z.ts - a.ts) };
    });
  }, []);
  const reset = useCallback(() => setState(DEFAULT_STATE), []);

  const value = useMemo(
    () => ({
      state,
      ready,
      pulse,
      lastAdded,
      updateSettings,
      addExpense,
      updateExpense,
      deleteExpense,
      saveBill,
      deleteBill,
      reviewBill,
      markCheckin,
      setGoal,
      decideRollover,
      applyGoalPlan,
      updateWishlist,
      updateTools,
      updatePortfolio,
      updateTrips,
      updateFunds,
      updateHousehold,
      deleteCategory,
      logNoSpend,
      updateNotify,
      celebrate,
      updateBusiness,
      reset,
      restore,
      importExpenses,
    }),
    [state, ready, pulse, lastAdded, updateSettings, addExpense, updateExpense, deleteExpense, saveBill, deleteBill, reviewBill, markCheckin, setGoal, decideRollover, applyGoalPlan, updateWishlist, updateTools, updatePortfolio, updateTrips, updateFunds, updateHousehold, deleteCategory, logNoSpend, updateNotify, celebrate, updateBusiness, reset, restore, importExpenses],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}
