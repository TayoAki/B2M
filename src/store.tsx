import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Bill, cycleBounds, DEFAULT_STATE, Expense, Settings, uid, WishItem } from './lib/budget';
import type { Business } from './lib/business';
import { rebaseGoal, type Goal } from './lib/goal';
import { DEFAULT_TOOLS, type Tools } from './lib/toolsData';
import { DEFAULT_NOTIFY, type NotifyPrefs } from './lib/notifyData';
import { markActive, settle } from './lib/streak';
import { DEFAULT_STREAK } from './lib/streakData';

type BillInput = Pick<Bill, 'name' | 'amountCents' | 'day' | 'kind'> & { id?: string };

/** Brings data saved by older versions up to date. */
function migrate(saved: Partial<AppState> & { settings?: Partial<Settings> & { payday?: number } }): AppState {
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
    },
    bills: (saved.bills ?? []).map((b) => ({ ...b, kind: b.kind ?? 'bill', updatedAt: b.updatedAt ?? now })),
    expenses: saved.expenses ?? [],
    wishlist: saved.wishlist ?? [],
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
  };
}

const KEY = 'leftover/v1';

type Store = {
  state: AppState;
  ready: boolean;
  /** Bumps every time an expense is added, so screens can celebrate. Not persisted. */
  pulse: number;
  updateSettings: (patch: Partial<Settings>) => void;
  addExpense: (e: Omit<Expense, 'id'>) => void;
  updateExpense: (e: Expense) => void;
  deleteExpense: (id: string) => void;
  saveBill: (b: BillInput) => void;
  deleteBill: (id: string) => void;
  reviewBill: (id: string) => void;
  markCheckin: (weekStart: number) => void;
  setGoal: (goal: Goal | null) => void;
  /** Sets "paid to you first" to a goal's amount. `auto` marks it as a payday adjustment to tell the user about. */
  applyGoalPlan: (amountCents: number, auto: boolean) => void;
  updateWishlist: (change: (list: WishItem[]) => WishItem[]) => void;
  /** Changes the money tools (debts, credit, giving, year plan, windfalls). */
  updateTools: (change: (t: Tools) => Tools) => void;
  /** Marks today as a day you showed up, even if you spent nothing. */
  logNoSpend: () => void;
  updateNotify: (patch: Partial<NotifyPrefs>) => void;
  /** Records that a streak milestone has been celebrated. */
  celebrate: (milestone: number) => void;
  /** Changes the business with a function, or sets it (null turns business mode off). */
  updateBusiness: (change: Business | null | ((b: Business) => Business)) => void;
  reset: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(DEFAULT_STATE);
  const [ready, setReady] = useState(false);
  const [pulse, setPulse] = useState(0);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) {
          const m = migrate(JSON.parse(raw));
          setState({ ...m, streak: settle(m.streak) });
        }
      })
      .catch(() => {})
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
        // Bank goal progress at the old amount first, so past paychecks keep the value they really set aside.
        const goal = savingsChanged ? rebaseGoal(s) : s.goal;
        return { ...s, goal, settings: { ...s.settings, ...patch } };
      }),
    [],
  );
  const addExpense = useCallback(
    (e: Omit<Expense, 'id'>) => {
      setPulse((n) => n + 1);
      setState((s) => ({
        ...s,
        streak: markActive(s.streak),
        settings: { ...s.settings, lastCategory: e.category },
        expenses: [{ ...e, id: uid() }, ...s.expenses],
      }));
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
  const reset = useCallback(() => setState(DEFAULT_STATE), []);

  const value = useMemo(
    () => ({
      state,
      ready,
      pulse,
      updateSettings,
      addExpense,
      updateExpense,
      deleteExpense,
      saveBill,
      deleteBill,
      reviewBill,
      markCheckin,
      setGoal,
      applyGoalPlan,
      updateWishlist,
      updateTools,
      logNoSpend,
      updateNotify,
      celebrate,
      updateBusiness,
      reset,
    }),
    [state, ready, pulse, updateSettings, addExpense, updateExpense, deleteExpense, saveBill, deleteBill, reviewBill, markCheckin, setGoal, applyGoalPlan, updateWishlist, updateTools, logNoSpend, updateNotify, celebrate, updateBusiness, reset],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}
