// Buttons, linings and buttonhole thread from the factory catalog (server/catalog/trims.json),
// and the detail choices that go with them. Older designs have none of these fields, so every
// reader goes through `details()`, which fills in the defaults.
import trims from '../../server/catalog/trims.json';
import { config } from './config';
import type { SuitDesign } from './types';

export type Trim = { id: string; name: string; kind?: string; words?: string; code?: string | null; image: string };

export const BUTTONS = trims.buttons as Trim[];
export const LININGS = trims.linings as Trim[];
export const THREADS = trims.threads as Trim[];

export const trimImage = (t: Trim) => `${config.apiUrl}/v1/catalog/image?f=${t.image}`;

export const BUTTON_KINDS = [
  ['horn', 'Horn'],
  ['pearl', 'Mother-of-pearl'],
  ['metal', 'Metal'],
  ['covered', 'Covered'],
] as const;

const WARM = /brown|tan|olive|cream|sage|chocolate/i;

/** The button a design starts with: satin on tuxedos and velvet, horn that suits the cloth on suits. */
export function defaultButton(d: Pick<SuitDesign, 'fabric'>): string {
  if (d.fabric && d.fabric.look !== 'suit') return '14146';
  return d.fabric && WARM.test(d.fabric.color) ? '2710' : '2720';
}

export type Details = {
  buttonId: string;
  liningId: string;
  threadId: string;
  lapelWidth: 'slim' | 'classic' | 'wide';
  ticket: 'none' | 'flap' | 'besom';
  sleeveButtons: 'three' | 'four' | 'five';
  cuffs: 'working' | 'decorative';
  kissing: boolean;
};

/** The detail choices of a design, with defaults for anything not chosen yet. */
export function details(d: SuitDesign): Details {
  return {
    buttonId: d.buttonId ?? defaultButton(d),
    liningId: d.liningId ?? (d.fabric?.look === 'suit' || !d.fabric ? '4369' : '4370'),
    threadId: d.threadId ?? '1455',
    lapelWidth: d.lapelWidth ?? 'classic',
    ticket: d.ticket ?? 'none',
    sleeveButtons: d.sleeveButtons ?? 'four',
    cuffs: d.cuffs ?? 'working',
    kissing: d.kissing ?? true,
  };
}

export const buttonOf = (d: SuitDesign) => BUTTONS.find((b) => b.id === details(d).buttonId) ?? BUTTONS[0];
export const liningOf = (d: SuitDesign) => LININGS.find((l) => l.id === details(d).liningId) ?? LININGS[0];
export const threadOf = (d: SuitDesign) => THREADS.find((t) => t.id === details(d).threadId) ?? THREADS[0];

const W = {
  lapelWidth: { slim: 'slim 6.5 cm', classic: 'classic 8 cm', wide: 'wide 9.5 cm' },
  ticket: { none: '', flap: 'ticket pocket with flap', besom: 'besom ticket pocket' },
  sleeveButtons: { three: '3', four: '4', five: '5' },
};

/** Spec lines for the details, for the spec sheet, the review and the tailor. */
export function detailLines(d: SuitDesign) {
  const x = details(d);
  return {
    lapelWidth: `Lapel ${W.lapelWidth[x.lapelWidth]}`,
    ticket: W.ticket[x.ticket],
    sleeve: `${W.sleeveButtons[x.sleeveButtons]} sleeve buttons, ${x.kissing ? 'kissing, ' : ''}${x.cuffs === 'working' ? 'working cuffs' : 'decorative cuffs'}`,
    buttons: `${buttonOf(d).name} buttons`,
    thread: x.threadId === '1455' ? '' : `${threadOf(d).name} buttonhole thread`,
    lining: `${liningOf(d).name} lining`,
  };
}
