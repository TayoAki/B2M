// The custom-suit fabrics: 33 factory fabrics, each with a ready-made photo of it as a suit.
import { config } from './config';
import { defaultButton } from './trims';
import type { DesignFabric, SuitDesign } from './types';

export type Fabric = DesignFabric & {
  collection: string;
  available: boolean;
  photo: string;
  photoSmall: string;
  swatch: string;
};

let cache: { at: number; list: Fabric[] } | null = null;

export async function loadFabrics(): Promise<Fabric[] | null> {
  if (cache && Date.now() - cache.at < 10 * 60e3) return cache.list;
  if (!config.apiUrl) return null;
  try {
    const res = await fetch(`${config.apiUrl}/v1/catalog/fabrics`);
    const data = await res.json();
    if (!res.ok || !data.ok) return cache?.list ?? null;
    const list: Fabric[] = data.fabrics.map((f: Fabric) => ({
      ...f,
      photo: config.apiUrl + f.photo,
      photoSmall: config.apiUrl + f.photoSmall,
      swatch: config.apiUrl + f.swatch,
    }));
    cache = { at: Date.now(), list };
    return list;
  } catch {
    return cache?.list ?? null;
  }
}

export const cachedFabric = (id?: string | null) => (id && cache?.list.find((f) => f.id === id)) || null;

type Look = Pick<SuitDesign, 'closure' | 'lapel' | 'pockets' | 'front' | 'leg' | 'hem' | 'vest' | 'buttons'>;

/** The cut each fabric's photo shows. A design in this cut uses the photo as it is. */
export const HOUSE_LOOK: Record<DesignFabric['look'], Look> = {
  suit: { closure: 'two', lapel: 'notch', pockets: 'flap', front: 'flat', leg: 'tapered', hem: 'plain', vest: false, buttons: 'dark' },
  tuxedo: { closure: 'one', lapel: 'peak', pockets: 'jetted', front: 'flat', leg: 'tapered', hem: 'plain', vest: false, buttons: 'dark' },
  dinner: { closure: 'one', lapel: 'shawl', pockets: 'jetted', front: 'flat', leg: 'tapered', hem: 'plain', vest: false, buttons: 'dark' },
};

export function inHouseLook(d: SuitDesign) {
  if (!d.fabric) return false;
  const look = HOUSE_LOOK[d.fabric.look];
  return (Object.keys(look) as (keyof Look)[]).every((k) => d[k] === look[k]);
}

const PATTERN: Record<string, SuitDesign['pattern']> = { 'Pinstripe / stripe': 'pinstripe', 'Check / plaid': 'windowpane' };

/**
 * The changes to a design when a fabric is picked. Moving between a suit, a tuxedo and a
 * velvet dinner jacket also sets that garment's cut; within the same kind, choices are kept.
 */
export function withFabric(d: SuitDesign, f: Fabric): SuitDesign {
  const fabric: DesignFabric = { id: f.id, name: f.name, code: f.code, kind: f.kind, look: f.look, color: f.color, cloth: f.cloth };
  const next: SuitDesign = {
    ...d,
    fabric,
    pattern: PATTERN[f.kind] ?? 'solid',
    cloth: f.kind === 'Flannel' ? 'flannel' : 'wool',
  };
  const was = d.fabric?.look ?? 'suit';
  // Tuxedo and dinner trousers are worn without a belt.
  if (was === f.look) return next;
  return { ...next, ...HOUSE_LOOK[f.look], waistband: f.look === 'suit' ? 'loops' : 'adjusters', buttonId: defaultButton({ fabric }), liningId: f.look === 'suit' ? next.liningId : '4370' };
}

export const KINDS = ['Solid', 'Texture', 'Pinstripe / stripe', 'Check / plaid', 'Flannel', 'Stretch & washable', 'Ceremony / tuxedo', 'Velvet'];
export const KIND_LABEL: Record<string, string> = {
  Solid: 'Solid',
  Texture: 'Texture',
  'Pinstripe / stripe': 'Pinstripe',
  'Check / plaid': 'Check',
  Flannel: 'Flannel',
  'Stretch & washable': 'Stretch',
  'Ceremony / tuxedo': 'Tuxedo',
  Velvet: 'Velvet',
};
