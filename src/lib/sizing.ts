import type { Fit, Measurements } from './types';

// Inch values that should be whole (41" stored as 104.14 cm) come back as 40.99999...;
// the nudge stops that tipping a size down.
export const cmToIn = (cm: number) => cm / 2.54 + 1e-9;
export const inToCm = (inch: number) => inch * 2.54;
export const kgToLb = (kg: number) => kg * 2.20462;
export const lbToKg = (lb: number) => lb / 2.20462;

export type JacketLength = 'S' | 'R' | 'L' | 'XL';

export type SuitSize = {
  jacketChest: number;
  jacketLength: JacketLength;
  jacketLabel: string;
  trouserWaist: number;
  trouserInseam: number;
  trouserLabel: string;
  drop: number;
  shirtNeck: number;
  shirtSleeve: number;
  shirtLabel: string;
  eu: number;
  alpha: string;
  jacketSleeveIn: number;
  /**
   * When the chest sits within about half an inch of the line between two jacket sizes: the
   * other size, worth trying too (jacketLabel is the one to try first). Null when it's clear.
   */
  jacketAlt: string | null;
};

// How close to the line between two jacket sizes counts as "between sizes", in inches.
const BETWEEN_IN = 0.6;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function toEven(n: number, fit: Fit) {
  // A hair of tolerance so 40.1" does not jump a slim buyer down to 38.
  if (fit === 'slim') return Math.floor((n + 0.5) / 2) * 2;
  if (fit === 'relaxed') return Math.ceil((n - 0.5) / 2) * 2;
  return Math.round(n / 2) * 2;
}

export function jacketLengthFor(heightCm: number): JacketLength {
  const h = cmToIn(heightCm);
  if (h < 67.5) return 'S';
  if (h < 72.5) return 'R';
  if (h < 75.5) return 'L';
  return 'XL';
}

function alphaFor(chest: number) {
  if (chest <= 36) return 'S';
  if (chest <= 40) return 'M';
  if (chest <= 44) return 'L';
  if (chest <= 48) return 'XL';
  return 'XXL';
}

export function suitSize(m: Measurements, heightCm: number, fit: Fit): SuitSize {
  const chestIn = cmToIn(m.chest);
  const jacketChest = clamp(toEven(chestIn, fit), 32, 60);
  const jacketLength = jacketLengthFor(heightCm);
  // Near a size line, the size on the other side is just as likely to fit.
  const lo = clamp(toEven(chestIn - BETWEEN_IN, fit), 32, 60);
  const hi = clamp(toEven(chestIn + BETWEEN_IN, fit), 32, 60);
  const alt = lo !== hi ? (jacketChest === lo ? hi : lo) : null;
  const trouserWaist = clamp(Math.round(cmToIn(m.waist)), 26, 56);
  const trouserInseam = clamp(Math.round(cmToIn(m.inseam)), 26, 40);
  const shirtNeck = Math.round((cmToIn(m.neck) + 0.5) * 2) / 2;
  // Shirt sleeves run from the centre of the back, over the shoulder, to the wrist.
  const shirtSleeve = Math.round(cmToIn(m.shoulders / 2 + m.sleeve));
  return {
    jacketChest,
    jacketLength,
    jacketLabel: `${jacketChest}${jacketLength}`,
    trouserWaist,
    trouserInseam,
    trouserLabel: `${trouserWaist} × ${trouserInseam}`,
    drop: jacketChest - trouserWaist,
    shirtNeck,
    shirtSleeve,
    shirtLabel: `${shirtNeck} / ${shirtSleeve}`,
    eu: jacketChest + 10,
    alpha: alphaFor(jacketChest),
    jacketSleeveIn: Math.round(cmToIn(m.sleeve) * 2) / 2,
    jacketAlt: alt ? `${alt}${jacketLength}` : null,
  };
}

export type Advice = { title: string; body: string; tone: 'good' | 'warn' };

/** The one thing off-the-rack shoppers get wrong: the jacket/trouser pairing. */
export function dropAdvice(s: SuitSize): Advice {
  const nested = s.jacketChest - 6;
  if (s.drop >= 8) {
    return {
      tone: 'warn',
      title: 'Buy the jacket and trousers separately',
      body: `A boxed ${s.jacketLabel} suit comes with ${nested}" trousers. You need ${s.trouserWaist}". Choose suit separates, or have a tailor take the waist in (up to about 2").`,
    };
  }
  if (s.drop <= 4) {
    return {
      tone: 'warn',
      title: 'Buy the jacket and trousers separately',
      body: `A boxed ${s.jacketLabel} suit comes with ${nested}" trousers. You need ${s.trouserWaist}". Choose suit separates, or look for an "executive" or "portly" cut.`,
    };
  }
  return {
    tone: 'good',
    title: 'A standard boxed suit should fit',
    body: `A ${s.jacketLabel} suit normally comes with ${nested}" trousers, within an inch of your ${s.trouserWaist}". A tailor can adjust the rest.`,
  };
}

export function tailorNotes(s: SuitSize, m: Measurements): string[] {
  return [
    `Jacket sleeve: finish at ${s.jacketSleeveIn}" from the shoulder seam, showing a little shirt cuff.`,
    `Trouser hem: ${s.trouserInseam}" inseam for a slight break; ask for ${s.trouserInseam - 1}" for no break.`,
    `Shoulders: ${fmtIn(m.shoulders)} point to point. This is the one part a tailor cannot fix, so fit it first.`,
  ];
}

export function fmtIn(cm: number) {
  const v = Math.round(cmToIn(cm) * 2) / 2;
  return `${v}"`;
}

export function fmtLen(cm: number, units: 'imperial' | 'metric') {
  return units === 'imperial' ? fmtIn(cm) : `${Math.round(cm)} cm`;
}

export function fmtHeight(cm: number, units: 'imperial' | 'metric') {
  if (units === 'metric') return `${Math.round(cm)} cm`;
  const total = Math.round(cmToIn(cm));
  return `${Math.floor(total / 12)}'${total % 12}"`;
}

export function fmtWeight(kg: number, units: 'imperial' | 'metric') {
  return units === 'metric' ? `${Math.round(kg)} kg` : `${Math.round(kgToLb(kg))} lb`;
}
