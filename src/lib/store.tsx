import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setRequestTailorCode } from './api';
import calibration from '../../geometry/calibration.json';
import { fromBasics, refreshScan } from './body-model';
import { dropPhoto } from './photos';
import type { Account } from './account';
import type { NotifyPrefs } from './shop';
import type { Fit, Measurements, Profile, ScanRecord, Source, SuitDesign, Units } from './types';

const KEY = 'nyoni/v1';

type State = {
  onboarded: boolean;
  units: Units;
  /** The sizes of whoever the app is showing now (personId). */
  profile: Profile;
  /** Who the app is showing: 'me' is the phone's owner (and the signed-in account). */
  personId: string;
  personName: string;
  /** Everyone else measured on this phone, with their own sizes. */
  others: Person[];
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
  /** Items in the bag, waiting for one checkout. */
  bag: BagLine[];
  /** Product ids the customer saved for later. */
  saved: string[];
  /** When the inbox was last opened, for the unread dot. */
  inboxReadAt: string | null;
  /** Name and contact details for fitting bookings, remembered for next time. */
  contact: Contact;
};

export type BagLine = { variationId: string; itemId: string; quantity: number };
export type Person = { id: string; name: string; profile: Profile };
export const ME = 'me';
export type Contact = { givenName: string; familyName: string; email: string; phone: string };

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
  personId: ME,
  personName: 'You',
  others: [],
  designs: [],
  tailorCode: '',
  installId: '',
  notify: { reminders: false, orders: false, offers: false },
  notifyAsked: false,
  account: null,
  preferredStore: null,
  bag: [],
  saved: [],
  inboxReadAt: null,
  contact: { givenName: '', familyName: '', email: '', phone: '' },
};

type Store = State & {
  ready: boolean;
  /** The phone owner's own sizes, whoever is being shown: what the account backs up. */
  ownProfile: Profile;
  /** Measure someone else: keeps everyone's sizes and starts a fresh profile for them. */
  addPerson: (name: string) => void;
  switchPerson: (id: string) => void;
  renamePerson: (id: string, name: string) => void;
  removePerson: (id: string) => void;
  setUnits: (u: Units) => void;
  setBasics: (b: { heightCm: number; weightKg: number; fit: Fit; usualJacket?: number | null }) => void;
  setMeasurements: (m: Measurements, source: Source, observations?: string[], scan?: ScanRecord | null, extra?: Pick<Profile, 'lengths' | 'posture'>) => void;
  setTailorCode: (code: string) => void;
  setNotify: (prefs: NotifyPrefs, asked?: boolean) => void;
  setAccount: (account: Account | null) => void;
  setPreferredStore: (id: string | null) => void;
  addToBag: (line: Omit<BagLine, 'quantity'>) => void;
  setBagQuantity: (variationId: string, quantity: number) => void;
  clearBag: () => void;
  toggleSaved: (itemId: string) => void;
  markInboxRead: () => void;
  setContact: (c: Contact) => void;
  /** Replaces sizes, units and designs with a merged set from the account backup. */
  applySynced: (synced: { units: Units; profile: Profile; designs: SuitDesign[]; saved?: string[] }) => void;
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
          const profile = { ...initial.profile, ...saved.profile };
          const redo = (p: Profile) => refreshScan(p, calibration) ?? p;
          setState({
            ...initial,
            ...saved,
            profile: redo(profile),
            contact: { ...initial.contact, ...saved.contact },
            others: (saved.others ?? []).map((o) => ({ ...o, profile: redo(o.profile) })),
          });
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
    (b: { heightCm: number; weightKg: number; fit: Fit; usualJacket?: number | null }) =>
      setState((s) => {
        const p: Profile = { ...s.profile, ...b };
        // Sizes worked out from height, weight or the usual jacket size follow a change to them.
        // Measurements typed in by hand are left alone.
        if (p.source === 'scan') return { ...s, profile: refreshScan(p, calibration, true) ?? p };
        if (p.source === 'estimate') return { ...s, profile: { ...p, measurements: fromBasics(p.heightCm, p.weightKg, p.usualJacket) } };
        return { ...s, profile: p };
      }),
    [],
  );
  const setMeasurements = useCallback(
    (measurements: Measurements, source: Source, observations: string[] = [], scan: ScanRecord | null = null, extra: Pick<Profile, 'lengths' | 'posture'> = {}) =>
      setState((s) => ({
        ...s,
        onboarded: true,
        // New measurements replace the old scan's lengths and posture (an estimate has none).
        profile: { ...s.profile, measurements, source, observations, updatedAt: Date.now(), lastScan: scan, lengths: extra.lengths ?? null, posture: extra.posture ?? null },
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
  const addToBag = useCallback(
    (line: Omit<BagLine, 'quantity'>) =>
      setState((s) => {
        const have = s.bag.find((l) => l.variationId === line.variationId);
        if (have) return { ...s, bag: s.bag.map((l) => (l === have ? { ...l, quantity: Math.min(3, l.quantity + 1) } : l)) };
        return { ...s, bag: [...s.bag, { ...line, quantity: 1 }].slice(-10) };
      }),
    [],
  );
  const setBagQuantity = useCallback(
    (variationId: string, quantity: number) =>
      setState((s) => ({
        ...s,
        bag: quantity < 1 ? s.bag.filter((l) => l.variationId !== variationId) : s.bag.map((l) => (l.variationId === variationId ? { ...l, quantity: Math.min(3, quantity) } : l)),
      })),
    [],
  );
  const clearBag = useCallback(() => setState((s) => ({ ...s, bag: [] })), []);
  const toggleSaved = useCallback(
    (itemId: string) => setState((s) => ({ ...s, saved: s.saved.includes(itemId) ? s.saved.filter((x) => x !== itemId) : [itemId, ...s.saved].slice(0, 200) })),
    [],
  );
  const markInboxRead = useCallback(() => setState((s) => ({ ...s, inboxReadAt: new Date().toISOString() })), []);
  const setContact = useCallback((contact: Contact) => setState((s) => ({ ...s, contact })), []);
  const applySynced = useCallback(
    (synced: { units: Units; profile: Profile; designs: SuitDesign[]; saved?: string[] }) =>
      setState((s) => {
        const { profile, ...rest } = synced;
        const mine = s.personId === ME ? { profile } : { others: s.others.map((o) => (o.id === ME ? { ...o, profile } : o)) };
        return { ...s, ...rest, ...mine, onboarded: s.onboarded || !!profile.measurements };
      }),
    [],
  );
  const addPerson = useCallback(
    (name: string) =>
      setState((s) => ({
        ...s,
        others: [...s.others, { id: s.personId, name: s.personName, profile: s.profile }],
        personId: randomUUID(),
        personName: name.trim().slice(0, 40) || 'Guest',
        profile: { ...initial.profile, fit: s.profile.fit },
      })),
    [],
  );
  const switchPerson = useCallback(
    (id: string) =>
      setState((s) => {
        const to = s.others.find((o) => o.id === id);
        if (!to) return s;
        return {
          ...s,
          others: [...s.others.filter((o) => o.id !== id), { id: s.personId, name: s.personName, profile: s.profile }],
          personId: to.id,
          personName: to.name,
          profile: { ...initial.profile, ...to.profile },
        };
      }),
    [],
  );
  const renamePerson = useCallback(
    (id: string, name: string) =>
      setState((s) => {
        const n = name.trim().slice(0, 40);
        if (!n) return s;
        return id === s.personId ? { ...s, personName: n } : { ...s, others: s.others.map((o) => (o.id === id ? { ...o, name: n } : o)) };
      }),
    [],
  );
  // The phone's owner can't be removed (only everyone's data, from Settings).
  const removePerson = useCallback((id: string) => setState((s) => (id === ME || id === s.personId ? s : { ...s, others: s.others.filter((o) => o.id !== id) })), []);
  const ownProfile = state.personId === ME ? state.profile : state.others.find((o) => o.id === ME)?.profile ?? state.profile;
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
    () => ({ ...state, ready, ownProfile, addPerson, switchPerson, renamePerson, removePerson, setUnits, setBasics, setMeasurements, setTailorCode, setNotify, setAccount, setPreferredStore, addToBag, setBagQuantity, clearBag, toggleSaved, markInboxRead, setContact, applySynced, saveDesign, deleteDesign, eraseEverything }),
    [state, ready, ownProfile, addPerson, switchPerson, renamePerson, removePerson, setUnits, setBasics, setMeasurements, setTailorCode, setNotify, setAccount, setPreferredStore, addToBag, setBagQuantity, clearBag, toggleSaved, markInboxRead, setContact, applySynced, saveDesign, deleteDesign, eraseEverything],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}
