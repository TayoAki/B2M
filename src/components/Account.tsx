import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import * as A from '../lib/account';
import type { AppState } from '../lib/budget';
import { migrate } from '../lib/migrate';
import { fingerprint, mergeBudgets } from '../lib/syncMerge';
import { useStore } from '../store';

/**
 * The signed-in account and keeping the budget in sync with it.
 * This phone is where the budget lives; the account keeps a copy so other devices and AI apps
 * can read it. Changes here go up a few seconds later. A newer copy from another device comes
 * down only if nothing changed here since the last sync. Spending an AI logged comes down and is
 * added here, then confirmed.
 */
type Status = 'loading' | 'signed-out' | 'signed-in';
type Ctx = {
  status: Status;
  user: A.User | null;
  aiWrite: boolean;
  syncedAt: number | null;
  syncing: boolean;
  error: string | null;
  /** The server can send sign-in emails (accounts are switched on). */
  available: boolean | null;
  /** Bank connections (Plaid) are switched on on the server. */
  bank: boolean;
  /** Personalised insights (Claude) are switched on on the server. */
  insights: boolean;
  mcpUrl: string;
  /** Just signed in: decide what to do if both this phone and the account have a budget. */
  signedIn: (user: A.User) => Promise<'pushed' | 'pulled' | 'choose'>;
  choose: (keep: 'phone' | 'account') => Promise<void>;
  sync: () => Promise<void>;
  setAiWrite: (on: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
};

const AccountContext = createContext<Ctx | null>(null);
export const useAccount = () => {
  const c = useContext(AccountContext);
  if (!c) throw new Error('useAccount outside AccountProvider');
  return c;
};

const META = 'leftover/account';
/** rev: the account's revision last synced. print: fingerprint of what was synced. ids: its expenses. */
type Meta = { rev: number; print: string; ids: string[]; syncedAt: number | null };
const FRESH: Meta = { rev: 0, print: '', ids: [], syncedAt: null };
const PUSH_AFTER_MS = 4000;
const EVERY_MS = 60000;

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const { state, ready, restore, importExpenses } = useStore();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<A.User | null>(null);
  const [aiWrite, setAi] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [mcpUrl, setMcpUrl] = useState('');
  const [bank, setBank] = useState(false);
  const [insights, setInsights] = useState(false);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  const latest = useRef(state);
  const meta = useRef<Meta>(FRESH);
  const busy = useRef(false);
  const choosing = useRef<A.Remote | null>(null);

  const saveMeta = useCallback((m: Partial<Meta>) => {
    meta.current = { ...meta.current, ...m };
    AsyncStorage.setItem(META, JSON.stringify(meta.current)).catch(() => {});
    if (m.syncedAt !== undefined) setSyncedAt(m.syncedAt);
  }, []);

  const signedOutHere = useCallback(() => {
    setUser(null);
    setStatus('signed-out');
    setAi(false);
  }, []);

  /** Remember what both sides now have. */
  const settled = useCallback(
    (s: AppState, rev: number) => saveMeta({ rev, print: fingerprint(s), ids: s.expenses.map((e) => e.id), syncedAt: new Date().getTime() }),
    [saveMeta],
  );

  /**
   * Replace this phone's budget with the account's, as the store will hold it (brought up to date
   * by migrate), so its fingerprint matches and it is not uploaded straight back.
   */
  const take = useCallback(
    (remote: AppState): AppState => {
      // Keep this phone's shared budget: its key never goes to the account.
      const next = migrate({ ...remote, household: latest.current.household });
      restore(next);
      return next;
    },
    [restore],
  );

  const sync = useCallback(async () => {
    if (busy.current || choosing.current || !(await A.sessionToken())) return;
    busy.current = true;
    setSyncing(true);
    try {
      const remote = await A.pullState();
      setAi(remote.aiWrite);
      const cur = latest.current;
      const changedHere = fingerprint(cur) !== meta.current.print;
      const changedThere = !!remote.state && remote.rev !== meta.current.rev;
      const fresh = remote.pending.filter((p) => p.kind === 'expense').map((p) => p.payload);
      let next: AppState = cur;
      let upload = changedHere || !remote.state;
      if (changedThere && !changedHere) {
        // Changed on another device (or by an AI; the account already has that) and not here: take it.
        next = take(remote.state as AppState);
      } else if (changedThere && changedHere) {
        // Both changed: merge purchase by purchase, keep this device's plan.
        next = migrate(mergeBudgets(cur, migrate(remote.state as AppState), meta.current.ids));
        restore(next);
      } else if (fresh.length) {
        const have = new Set(cur.expenses.map((e) => e.id));
        const add = fresh.filter((e) => !have.has(e.id));
        if (add.length) {
          next = { ...cur, expenses: [...add, ...cur.expenses].sort((a, z) => z.ts - a.ts) };
          importExpenses(add);
          upload = true;
        }
      }
      const rev = upload ? (await A.pushState(next)).rev : remote.rev;
      if (remote.pending.length) await A.ackPending(remote.pending.map((p) => p.id));
      settled(next, rev);
      setError(null);
    } catch (e) {
      if (e instanceof A.SignedOut) signedOutHere();
      else setError(e instanceof Error ? e.message : 'Could not sync.');
    } finally {
      busy.current = false;
      setSyncing(false);
    }
  }, [importExpenses, restore, settled, signedOutHere, take]);

  // Start: who is signed in, and whether accounts are on.
  useEffect(() => {
    if (!ready) return;
    let live = true;
    (async () => {
      const saved = await AsyncStorage.getItem(META).catch(() => null);
      if (saved) {
        try {
          meta.current = { ...meta.current, ...JSON.parse(saved) };
          setSyncedAt(meta.current.syncedAt);
        } catch {
          // Unreadable: start over, which only means one extra upload.
        }
      }
      A.accountInfo()
        .then((i) => {
          if (!live) return;
          setAvailable(i.accounts && i.email);
          setBank(!!i.bank);
          setInsights(!!i.insights);
          setMcpUrl(i.mcpUrl);
        })
        .catch(() => live && setAvailable(false));
      if (!(await A.sessionToken())) return live && setStatus('signed-out');
      try {
        const me = await A.getMe();
        if (!live) return;
        setUser(me.user);
        setAi(me.aiWrite);
        setMcpUrl(me.mcpUrl);
        setStatus('signed-in');
      } catch (e) {
        if (!live) return;
        if (e instanceof A.SignedOut) setStatus('signed-out');
        else setStatus('signed-in'); // offline: stay signed in, sync later
      }
    })();
    return () => {
      live = false;
    };
  }, [ready]);

  // Local edits: upload shortly after (sync skips it when nothing really changed).
  useEffect(() => {
    latest.current = state;
    if (!ready || status !== 'signed-in') return;
    const t = setTimeout(sync, PUSH_AFTER_MS);
    return () => clearTimeout(t);
  }, [state, ready, status, sync]);

  // While signed in: now, every minute, and on coming back to the app.
  useEffect(() => {
    if (status !== 'signed-in') return;
    const first = setTimeout(sync, 0);
    const t = setInterval(sync, EVERY_MS);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => {
      clearTimeout(first);
      clearInterval(t);
      sub.remove();
    };
  }, [status, sync]);

  const signedIn = useCallback(
    async (u: A.User): Promise<'pushed' | 'pulled' | 'choose'> => {
      setUser(u);
      const remote = await A.pullState().catch(() => null);
      const here = latest.current.settings.onboarded;
      if (remote?.state && remote.state.settings?.onboarded && here) {
        choosing.current = remote;
        setStatus('signed-in');
        return 'choose';
      }
      if (remote?.state && remote.state.settings?.onboarded) {
        settled(take(remote.state), remote.rev);
        if (remote.pending.length) await A.ackPending(remote.pending.map((p) => p.id)).catch(() => {});
        setAi(remote.aiWrite);
        setStatus('signed-in');
        return 'pulled';
      }
      // Nothing in the account yet: this phone's budget goes up on the first sync.
      saveMeta({ ...FRESH, rev: remote?.rev ?? 0 });
      setStatus('signed-in');
      return 'pushed';
    },
    [saveMeta, settled, take],
  );

  const choose = useCallback(
    async (keep: 'phone' | 'account') => {
      const remote = choosing.current;
      choosing.current = null;
      if (keep === 'account' && remote?.state) {
        settled(take(remote.state), remote.rev);
        if (remote.pending.length) await A.ackPending(remote.pending.map((p) => p.id)).catch(() => {});
      } else {
        // Keep this phone's budget, plus anything an AI logged meanwhile.
        if (remote?.pending.length) importExpenses(remote.pending.map((p) => p.payload));
        // Treated as changed here, so this phone's budget replaces the account's.
        saveMeta({ ...FRESH, rev: remote?.rev ?? 0 });
      }
      await sync();
    },
    [importExpenses, saveMeta, settled, sync, take],
  );

  const setAiWrite = useCallback(
    async (on: boolean) => {
      setAi(on);
      try {
        if (meta.current.rev === 0) await sync();
        const r = await A.setAiWrite(on);
        setAi(r.aiWrite);
      } catch (e) {
        setAi(!on);
        throw e;
      }
    },
    [sync],
  );

  const signOut = useCallback(async () => {
    await A.signOut();
    saveMeta(FRESH);
    signedOutHere();
  }, [saveMeta, signedOutHere]);

  const deleteAccount = useCallback(async () => {
    await A.deleteAccount();
    saveMeta(FRESH);
    signedOutHere();
  }, [saveMeta, signedOutHere]);

  const value = useMemo(
    () => ({ status, user, aiWrite, syncedAt, syncing, error, available, bank, insights, mcpUrl, signedIn, choose, sync, setAiWrite, signOut, deleteAccount }),
    [status, user, aiWrite, syncedAt, syncing, error, available, bank, insights, mcpUrl, signedIn, choose, sync, setAiWrite, signOut, deleteAccount],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
