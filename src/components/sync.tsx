import { useEffect, useRef } from 'react';
import { fetchAccount, makeBackup, mergeBackup, uploadBackup } from '../lib/account';
import { useStore } from '../lib/store';

/**
 * Keeps the signed-in account and this phone in step: checks the session at launch, merges
 * the account's backup into what is on the phone, and uploads changes a few seconds after
 * sizes or designs change.
 */
export function AccountSync() {
  // Always the phone owner's sizes: someone else measured on this phone is never backed up
  // to the owner's account.
  const { ready, account, setAccount, applySynced, units, ownProfile: profile, designs, saved } = useStore();
  const checked = useRef(false);
  const latest = useRef({ units, profile, designs, saved });
  useEffect(() => {
    latest.current = { units, profile, designs, saved };
  }, [units, profile, designs, saved]);

  useEffect(() => {
    if (!ready || checked.current) return;
    checked.current = true;
    fetchAccount().then((r) => {
      if (r === 'signed-out') return setAccount(null);
      if (!r) return; // offline: keep the account shown and try again next launch
      setAccount(r.account);
      const merged = mergeBackup(latest.current, r.backup);
      applySynced(merged);
      uploadBackup(makeBackup(merged.units, merged.profile, merged.designs, merged.saved));
    });
  }, [ready, setAccount, applySynced]);

  const signedIn = !!account;
  const key = JSON.stringify(makeBackup(units, profile, designs, saved));
  useEffect(() => {
    if (!ready || !signedIn) return;
    const t = setTimeout(() => {
      const { units: u, profile: p, designs: d, saved: sv } = latest.current;
      uploadBackup(makeBackup(u, p, d, sv));
    }, 3000);
    return () => clearTimeout(t);
  }, [ready, signedIn, key]);

  return null;
}
