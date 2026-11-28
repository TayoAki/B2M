import type { Profile, SuitDesign, Units } from './types';

// --- Backup: what is saved to the account, and how it merges with what is on a phone ---------

export type Backup = {
  version: 1;
  updatedAt: number;
  units: Units;
  profile: Omit<Profile, 'lastScan'>;
  designs: Omit<SuitDesign, 'photo' | 'photoKey'>[];
  /** Saved shop items (product ids). Optional: older backups don't have it. */
  saved?: string[];
};

export function makeBackup(units: Units, profile: Profile, designs: SuitDesign[], saved: string[] = []): Backup {
  const { lastScan, ...p } = profile;
  return {
    version: 1,
    updatedAt: Math.max(profile.updatedAt ?? 0, ...designs.map((d) => d.updatedAt)),
    units,
    profile: p,
    designs: designs.map(({ photo, photoKey, ...d }) => d),
    saved,
  };
}

/**
 * Combines the account's backup with what is on this phone. The newer set of measurements
 * wins; designs from both are kept, and for the same design the newer edit wins. Photos stay
 * on the phone that made them.
 */
export function mergeBackup(
  local: { units: Units; profile: Profile; designs: SuitDesign[]; saved?: string[] },
  remote: Backup | null,
): { units: Units; profile: Profile; designs: SuitDesign[]; saved: string[] } {
  if (!remote || remote.version !== 1) return { ...local, saved: local.saved ?? [] };
  const remoteNewer = !!remote.profile?.measurements && (remote.profile.updatedAt ?? 0) > (local.profile.updatedAt ?? 0);
  const profile = remoteNewer ? { ...local.profile, ...remote.profile, lastScan: null } : local.profile;
  const byId = new Map(local.designs.map((d) => [d.id, d]));
  for (const r of remote.designs || []) {
    const mine = byId.get(r.id);
    if (!mine) byId.set(r.id, { ...r });
    else if (r.updatedAt > mine.updatedAt) byId.set(r.id, { ...mine, ...r, photo: mine.photo, photoKey: mine.photoKey });
  }
  return {
    units: remoteNewer ? remote.units : local.units,
    profile,
    designs: [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt),
    // Saved items from both phones.
    saved: [...new Set([...(local.saved ?? []), ...(remote.saved ?? [])])].slice(0, 200),
  };
}
