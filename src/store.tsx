import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Bill, DEFAULT_STATE, Expense, Settings, uid } from './lib/budget';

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
  saveBill: (b: Omit<Bill, 'id'> & { id?: string }) => void;
  deleteBill: (id: string) => void;
  setBills: (bills: Bill[]) => void;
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
          const saved = JSON.parse(raw) as Partial<AppState>;
          setState({
            settings: { ...DEFAULT_STATE.settings, ...saved.settings },
            bills: saved.bills ?? [],
            expenses: saved.expenses ?? [],
          });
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
    (patch: Partial<Settings>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } })),
    [],
  );
  const addExpense = useCallback(
    (e: Omit<Expense, 'id'>) => {
      setPulse((n) => n + 1);
      setState((s) => ({
        ...s,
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
    (b: Omit<Bill, 'id'> & { id?: string }) =>
      setState((s) => ({
        ...s,
        bills: b.id
          ? s.bills.map((x) => (x.id === b.id ? ({ ...b, id: b.id } as Bill) : x))
          : [...s.bills, { ...b, id: uid() }],
      })),
    [],
  );
  const deleteBill = useCallback(
    (id: string) => setState((s) => ({ ...s, bills: s.bills.filter((x) => x.id !== id) })),
    [],
  );
  const setBills = useCallback((bills: Bill[]) => setState((s) => ({ ...s, bills })), []);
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
      setBills,
      reset,
    }),
    [state, ready, pulse, updateSettings, addExpense, updateExpense, deleteExpense, saveBill, deleteBill, setBills, reset],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}
