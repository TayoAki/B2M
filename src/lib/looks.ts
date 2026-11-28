// Which jacket choices each garment allows, shared with the server (server/catalog/looks.json),
// and the photo of a fabric in a given look.
import rules from '../../server/catalog/looks.json';
import { config } from './config';
import type { SuitDesign } from './types';

type Garment = 'suit' | 'tuxedo' | 'dinner';
type Rule = { house: string; closure: Record<string, string[]>; pockets: string[]; vest: boolean[] };
const LOOKS = rules.looks as Record<Garment, Rule>;

export const garmentOf = (d: SuitDesign): Garment => d.fabric?.look ?? 'suit';
const rule = (d: SuitDesign) => LOOKS[garmentOf(d)];

export const lookKey = (d: Pick<SuitDesign, 'closure' | 'lapel' | 'pockets' | 'vest'>) => `${d.closure}-${d.lapel}-${d.pockets}-${d.vest ? 'vest' : 'novest'}`;

/** The choices on offer for this design, given its garment and its front buttons. */
export function choices(d: SuitDesign) {
  const r = rule(d);
  return {
    closure: Object.keys(r.closure) as SuitDesign['closure'][],
    lapel: (r.closure[d.closure] ?? []) as SuitDesign['lapel'][],
    pockets: r.pockets as SuitDesign['pockets'][],
    vest: r.vest,
  };
}

/** Moves any choice the garment doesn't allow to the nearest one it does. */
export function normalize(d: SuitDesign): SuitDesign {
  if (!d.fabric) return d;
  const r = rule(d);
  const closure = (r.closure[d.closure] ? d.closure : Object.keys(r.closure)[0]) as SuitDesign['closure'];
  const lapels = r.closure[closure];
  const lapel = (lapels.includes(d.lapel) ? d.lapel : lapels[0]) as SuitDesign['lapel'];
  const pockets = (r.pockets.includes(d.pockets) ? d.pockets : r.pockets[0]) as SuitDesign['pockets'];
  const vest = r.vest.includes(d.vest) ? d.vest : r.vest[0];
  return closure === d.closure && lapel === d.lapel && pockets === d.pockets && vest === d.vest ? d : { ...d, closure, lapel, pockets, vest };
}

export const isHouseLook = (d: SuitDesign) => !!d.fabric && lookKey(d) === rule(d).house;

/** The photo of this fabric in this look. The server makes it the first time if it has to. */
export const lookPhoto = (d: SuitDesign) =>
  d.fabric ? `${config.apiUrl}/v1/catalog/look?fabric=${d.fabric.id}&look=${lookKey(d)}` : null;

export const housePhoto = (d: SuitDesign) => (d.fabric ? `${config.apiUrl}/v1/catalog/image?f=photos/${d.fabric.id}.jpg` : null);
