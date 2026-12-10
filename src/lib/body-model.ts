// Body measurements from what the camera sees, using formulas fitted on the US Army's ANSUR II
// survey (4,082 men measured with tape and calipers; scripts/fit-body-model.py writes
// body-model-data.ts and prints how accurate each formula is on people it never saw).
//
// The photos give the body's width (front) and depth (side) at the chest, waist and hips, and
// joint-to-joint lengths. ANSUR measured those AND the tape girths on the same people, so the
// girths come from what real bodies are like rather than from treating them as ellipses,
// which missed chest girth by about 20 cm on the same data.
import M from './body-model-data.ts';
import type { Measurements } from './types';

type Coef = { coef: number[] };
const lin = (m: Coef, xs: number[]) => xs.reduce((a, x, i) => a + m.coef[i] * x, m.coef[xs.length]);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** What the photos measured, in cm (medians over the frames taken). */
export type Readings = {
  chestW: number;
  chestD: number;
  waistW: number;
  waistD: number;
  hipsW: number;
  hipsD: number;
  /** Shoulder to elbow to wrist, along the arm (mean of both arms). */
  armJoints: number;
  /** Between the two shoulder joints. */
  shoulderJoints: number;
  /** Crotch to ankle, when the legs were apart enough to see the crotch. */
  inseam: number | null;
};

/** Typical measurements for a height and weight: used with no photos, and as a safety net. */
export function fromBasics(heightCm: number, weightKg: number): Measurements {
  const H = heightCm;
  const W = weightKg;
  const bmi = W / (H / 100) ** 2;
  const x = [H, W, bmi];
  return {
    chest: r1(lin(M.basics.chest, x)),
    waist: r1(lin(M.basics.waist, x)),
    hips: r1(lin(M.basics.hips, x)),
    neck: r1(lin(M.basics.neck, x)),
    shoulders: r1(lin(M.basics.shoulders, x) * M.shouldersOverBack),
    sleeve: r1(lin(M.basics.sleeve, x)),
    inseam: r1(lin(M.basics.inseam, x)),
  };
}

// A photo girth more than this far from the typical value for the height and weight is more
// likely a bad outline (baggy clothes, an arm in the way) than a real body.
const TRUST = 0.12;
// The outline includes the clothes: about half a centimetre each side in a T-shirt.
const CLOTHING_CM = 1.0;
// How much of the photo's girth reading to use over the height-and-weight value, until tailor
// checks have calibrated the scan (then 1, all of it).
const PHOTO_SHARE = 0.75;

/**
 * Measurements from the photo readings and the person's height and weight.
 *
 * Chest, waist and hips are led by the photo (width and depth, through the ANSUR II
 * formulas): that's where builds differ, and what sets jacket and trouser sizes. Shoulders,
 * sleeve and inseam come from height and weight, which ANSUR II shows predict them within
 * about 1 to 2 cm; a photo reads them less well (its joint points sit inside the shoulder tips,
 * and the gap between the legs starts below the crotch). The neck follows the chest. The photo
 * lengths are still kept with the scan, so tailor checks can teach the model to use them.
 */
export function fromReadings(r: Readings, heightCm: number, weightKg: number, calibrated = false): Measurements {
  const H = heightCm;
  const W = weightKg;
  const base = fromBasics(H, W);
  const share = calibrated ? 1 : PHOTO_SHARE;
  const girth = (k: 'chest' | 'waist' | 'hips', w: number, d: number) => {
    const photo = lin(M.photo[k], [w - CLOTHING_CM, d - CLOTHING_CM, H, W]);
    const lo = base[k] * (1 - TRUST);
    const hi = base[k] * (1 + TRUST);
    return base[k] + share * (Math.min(hi, Math.max(lo, photo)) - base[k]);
  };
  const chest = girth('chest', r.chestW, r.chestD);
  return {
    chest: r1(chest),
    waist: r1(girth('waist', r.waistW, r.waistD)),
    hips: r1(girth('hips', r.hipsW, r.hipsD)),
    neck: r1(lin(M.photo.neck, [chest, H, W])),
    shoulders: base.shoulders,
    sleeve: base.sleeve,
    inseam: base.inseam,
  };
}

export const modelSource = M.source;
