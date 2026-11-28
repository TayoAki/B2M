import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { applySync, HouseholdGone, syncHousehold } from '../lib/household';
import { useStore } from '../store';

const EVERY_MS = 20000;

/** Syncs the shared budget: right after a change here, every 20 seconds while open, and on return. */
export function useHouseholdSync() {
  const { state, updateHousehold, updateSettings } = useStore();
  const h = state.household;
  const busy = useRef(false);
  const latest = useRef(h);
  useEffect(() => {
    latest.current = h;
  }, [h]);
  const [syncing, setSyncing] = useState(false);

  const sync = useCallback(async () => {
    const cur = latest.current;
    if (!cur || busy.current) return;
    busy.current = true;
    setSyncing(true);
    try {
      const r = await syncHousehold(cur);
      updateHousehold((now) => (now && now.id === cur.id ? applySync(now, r) : now));
    } catch (e) {
      if (e instanceof HouseholdGone) {
        // The other phone deleted it: leave it here too, and say so once.
        updateHousehold((now) => (now && now.id === cur.id ? null : now));
        updateSettings({ householdEndedAt: new Date().getTime() });
        return;
      }
      const msg = e instanceof Error ? e.message : 'Could not sync right now.';
      updateHousehold((now) => (now && now.id === cur.id ? { ...now, error: msg } : now));
    } finally {
      busy.current = false;
      setSyncing(false);
    }
  }, [updateHousehold, updateSettings]);
  return { sync, syncing };
}

export function HouseholdBridge() {
  const { state } = useStore();
  const { sync } = useHouseholdSync();
  const id = state.household?.id;
  const pending = state.household?.pending.length ?? 0;

  useEffect(() => {
    if (!id) return;
    sync();
    const t = setInterval(sync, EVERY_MS);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [id, sync]);

  // Send new changes straight away.
  useEffect(() => {
    if (id && pending > 0) sync();
  }, [id, pending, sync]);
  return null;
}
