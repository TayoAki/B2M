import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setRequestTailorCode } from './api';
import { dropPhoto } from './photos';
import type { Account } from './account';
import type { NotifyPrefs } from './shop';
import type { Fit, Measurements, Profile, ScanRecord, Source, SuitDesign, Units } from './types';

const KEY = 'nyoni/v1';

type State = {
  onboarded: boolean;
  units: Units;
  profile: Profile;
  designs: SuitDesign[];
  /** Code a Nyoni tailor enters once to log tailor checks from this phone. */
  tailorCode: string;
  /** Random ID for this install. Links the phone to its orders and push token; not tied to a person. */
  installId: string;
  notify: NotifyPrefs;
  /** Whether the app has offered notifications yet, so it only asks once. */
  notifyAsked: boolean;
  /** The signed-in Nyoni Couture account, if any. The session token itself is in secure storage. */
  account: Account | null;
  /** The customer's usual Nyoni Couture store (Square location id), for pickup and local news. */
  preferredStore: string | null;
};

const initial: State = {
  onboarded: false,
  units: 'imperial',
  profile: {
    heightCm: 178,
    weightKg: 78,
    fit: 'regular',
    measurements: null,
    source: null,
    observations: [],
    updatedAt: null,
  },
  designs: [],
  tailorCode: '',
  installId: '',
  notify: { reminders: false, orders: false, offers: false },
  notifyAsked: false,
  account: null,
  preferredStore: null,
};

type Store = State & {
  ready: boolean;
  setUnits: (u: Units) => void;
  setBasics: (b: { heightCm: number; weightKg: number; fit: Fit }) => void;
  setMeasurements: (m: Measurements, source: Source, observations?: string[], scan?: ScanRecord | null) => void;
  setTailorCode: (code: string) => void;
  setNotify: (prefs: NotifyPrefs, asked?: boolean) => void;
  setAccount: (account: Account | null) => void;
  setPreferredStore: (id: string | null) => void;
  /** Replaces sizes, units and designs with a merged set from the account backup. */
  applySynced: (synced: { units: Units; profile: Profile; designs: SuitDesign[] }) => void;
  saveDesign: (d: SuitDesign) => void;
  deleteDesign: (id: string) => void;
  eraseEverything: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) {
          const saved = JSON.parse(raw) as Partial<State>;
          setState({ ...initial, ...saved, profile: { ...initial.profile, ...saved.profile } });
        }
      })
      .catch(() => {})
      .finally(() => {
        setState((s) => (s.installId ? s : { ...s, installId: randomUUID() }));
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (ready) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, [state, ready]);

  useEffect(() => {
    setRequestTailorCode(state.tailorCode);
  }, [state.tailorCode]);

  const setUnits = useCallback((units: Units) => setState((s) => ({ ...s, units })), []);
  const setBasics = useCallback(
    (b: { heightCm: number; weightKg: number; fit: Fit }) =>
      setState((s) => ({ ...s, profile: { ...s.profile, ...b } })),
    [],
  );
  const setMeasurements = useCallback(
    (measurements: Measurements, source: Source, observations: string[] = [], scan: ScanRecord | null = null) =>
      setState((s) => ({
        ...s,
        onboarded: true,
        profile: { ...s.profile, measurements, source, observations, updatedAt: Date.now(), lastScan: scan },
      })),
    [],
  );
  const setTailorCode = useCallback((tailorCode: string) => setState((s) => ({ ...s, tailorCode })), []);
  const setNotify = useCallback(
    (notify: NotifyPrefs, asked = true) => setState((s) => ({ ...s, notify, notifyAsked: s.notifyAsked || asked })),
    [],
  );
  const setAccount = useCallback((account: Account | null) => setState((s) => ({ ...s, account })), []);
  const setPreferredStore = useCallback((preferredStore: string | null) => setState((s) => ({ ...s, preferredStore })), []);
  const applySynced = useCallback(
    (synced: { units: Units; profile: Profile; designs: SuitDesign[] }) =>
      setState((s) => ({ ...s, ...synced, onboarded: s.onboarded || !!synced.profile.measurements })),
    [],
  );
  const saveDesign = useCallback(
    (d: SuitDesign) =>
      setState((s) => ({ ...s, designs: [d, ...s.designs.filter((x) => x.id !== d.id)] })),
    [],
  );
  const deleteDesign = useCallback(
    (id: string) =>
      setState((s) => {
        dropPhoto(s.designs.find((x) => x.id === id)?.photo);
        return { ...s, designs: s.designs.filter((x) => x.id !== id) };
      }),
    [],
  );
  const eraseEverything = useCallback(async () => {
    state.designs.forEach((d) => dropPhoto(d.photo));
    await AsyncStorage.removeItem(KEY).catch(() => {});
    // A fresh install ID, so nothing on the server can be linked to this phone any more.
    setState({ ...initial, installId: randomUUID() });
  }, [state.designs]);

  const value = useMemo(
    () => ({ ...state, ready, setUnits, setBasics, setMeasurements, setTailorCode, setNotify, setAccount, setPreferredStore, applySynced, saveDesign, deleteDesign, eraseEverything }),
    [state, ready, setUnits, setBasics, setMeasurements, setTailorCode, setNotify, setAccount, setPreferredStore, applySynced, saveDesign, deleteDesign, eraseEverything],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}
