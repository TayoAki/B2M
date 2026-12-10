// Body measurements from what the camera sees, using formulas fitted on the US Army's ANSUR II
// survey (4,082 men measured with tape and calipers; scripts/fit-body-model.py writes
// body-model-data.ts and prints how accurate each formula is on people it never saw).
//
// The photos give the body's width (front) and depth (side) at the chest, waist and hips, and
// joint-to-joint lengths. ANSUR measured those AND the tape girths on the same people, so the
// girths come from what real bodies are like rather than from treating them as ellipses,
// which missed chest girth by about 20 cm on the same data.
import M from './body-model-data.ts';
import type { Measurements, Profile } from './types';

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

// A man's usual jacket size is about his chest in inches, give or take an inch (brands and fit
// preferences differ). As evidence it's about as strong as a good photo reading.
const USUAL_JACKET_ERROR_CM = 2.54;

/**
 * Bring in the customer's usual jacket size, if they gave one: the chest is pulled towards it
 * in proportion to how reliable each is. `chestErrorCm` is the typical error of the chest
 * worked out so far. The neck follows the chest.
 */
function withUsualJacket(m: Measurements, usualJacket: number | null | undefined, chestErrorCm: number, H: number, W: number): Measurements {
  if (!usualJacket || usualJacket < 30 || usualJacket > 64) return m;
  const prior = usualJacket * 2.54;
  const wUsual = 1 / USUAL_JACKET_ERROR_CM ** 2;
  const wModel = 1 / chestErrorCm ** 2;
  const chest = (m.chest * wModel + prior * wUsual) / (wModel + wUsual);
  return { ...m, chest: r1(chest), neck: r1(lin(M.photo.neck, [chest, H, W])) };
}

/** Typical measurements for a height and weight: used with no photos, and as a safety net. */
export function fromBasics(heightCm: number, weightKg: number, usualJacket?: number | null): Measurements {
  const H = heightCm;
  const W = weightKg;
  const bmi = W / (H / 100) ** 2;
  const x = [H, W, bmi];
  const m = {
    chest: r1(lin(M.basics.chest, x)),
    waist: r1(lin(M.basics.waist, x)),
    hips: r1(lin(M.basics.hips, x)),
    neck: r1(lin(M.basics.neck, x)),
    shoulders: r1(lin(M.basics.shoulders, x) * M.shouldersOverBack),
    sleeve: r1(lin(M.basics.sleeve, x)),
    inseam: r1(lin(M.basics.inseam, x)),
  };
  return withUsualJacket(m, usualJacket, typical(M.accuracy_cm.chest.basics), H, W);
}

// A photo girth more than this far from the typical value for the height and weight is more
// likely a bad outline (baggy clothes, an arm in the way) than a real body.
const TRUST = 0.12;
// The outline includes the clothes: about half a centimetre each side in a T-shirt (more in a
// loose shirt, which is why the photo's say is limited until calibration).
const CLOTHING_CM = 1.0;
// How much to trust the photo against height and weight, per girth: each gets a say in
// proportion to how reliable it is (inverse-variance weighting). Height and weight are
// reliable for the chest and hips (within about an inch on ANSUR II) and less so for the
// waist, where builds differ most. A phone photo of a clothed person is noisier than the
// survey's calipers until tailor checks have calibrated it: assumed 5 cm typical error before,
// and the survey's own (with 1 cm of photo noise) after.
const PHOTO_ERROR_CM = { uncalibrated: 5, calibrated: 0 };
// With LiDAR the size comes from measured distances, not the entered height: only clothing
// and the outline's edges are left, so about half the error.
const LIDAR_ERROR_CM = 2.5;
const typical = (mae: number) => mae * 1.25; // mean absolute error to standard deviation
function photoShare(k: 'chest' | 'waist' | 'hips', calibrated: boolean, source: 'photo' | 'lidar' = 'photo') {
  const acc = M.accuracy_cm[k];
  const b = typical(acc.basics);
  const p = calibrated ? typical(acc.photoNoisy1cm) : source === 'lidar' ? LIDAR_ERROR_CM : PHOTO_ERROR_CM.uncalibrated;
  return 1 / p ** 2 / (1 / p ** 2 + 1 / b ** 2);
}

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
export function fromReadings(r: Readings, heightCm: number, weightKg: number, calibrated = false, usualJacket?: number | null, source: 'photo' | 'lidar' = 'photo'): Measurements {
  const H = heightCm;
  const W = weightKg;
  const base = fromBasics(H, W);
  const girth = (k: 'chest' | 'waist' | 'hips', w: number, d: number) => {
    const share = photoShare(k, calibrated, source);
    const photo = lin(M.photo[k], [w - CLOTHING_CM, d - CLOTHING_CM, H, W]);
    const lo = base[k] * (1 - TRUST);
    const hi = base[k] * (1 + TRUST);
    return base[k] + share * (Math.min(hi, Math.max(lo, photo)) - base[k]);
  };
  const chest = girth('chest', r.chestW, r.chestD);
  const m = {
    chest: r1(chest),
    waist: r1(girth('waist', r.waistW, r.waistD)),
    hips: r1(girth('hips', r.hipsW, r.hipsD)),
    neck: r1(lin(M.photo.neck, [chest, H, W])),
    shoulders: base.shoulders,
    sleeve: base.sleeve,
    inseam: base.inseam,
  };
  // The chest's typical error so far: photo and height-and-weight combined.
  const b = typical(M.accuracy_cm.chest.basics);
  const p = calibrated ? typical(M.accuracy_cm.chest.photoNoisy1cm) : source === 'lidar' ? LIDAR_ERROR_CM : PHOTO_ERROR_CM.uncalibrated;
  return withUsualJacket(m, usualJacket, 1 / Math.sqrt(1 / b ** 2 + 1 / p ** 2), H, W);
}

export const modelSource = M.source;
/** Bumped whenever the model changes how readings become measurements. */
export const MODEL_VERSION = 'ansur-ii-v3-usual-size';

/**
 * A saved scan worked out again with the current model, from the photo readings it kept
 * (the photos themselves are never kept). Null if there's nothing to redo.
 */
export function refreshScan(p: Profile, calib?: { fitted_on?: number; measurements: Record<string, { scale: number; offset: number }> }, force = false): Profile | null {
  const scan = p.lastScan;
  const geo = scan?.raw?.geometry;
  const r = geo?.readings as Readings | undefined;
  if (p.source !== 'scan' || !scan || !geo || !r || (geo.model === MODEL_VERSION && !force)) return null;
  if (!['chestW', 'chestD', 'waistW', 'waistD', 'hipsW', 'hipsD'].every((k) => typeof r[k as keyof Readings] === 'number')) return null;
  const calibrated = (calib?.fitted_on ?? 0) > 0;
  const raw = fromReadings(r, p.heightCm, p.weightKg, calibrated, p.usualJacket, geo.source === 'lidar' ? 'lidar' : 'photo');
  // The tailor-day corrections, as a fresh scan gets them.
  const m = { ...raw };
  for (const k of Object.keys(m) as (keyof Measurements)[]) {
    const c = calib?.measurements[k];
    if (c) m[k] = r1(raw[k] * c.scale + c.offset);
  }
  return { ...p, measurements: m, lastScan: { ...scan, shown: m, raw: { ...scan.raw, geometry: { ...geo, measurements: m, uncalibrated: raw, model: MODEL_VERSION } } } };
}
/** For tests and the tailor check: how much each girth leans on the photo. */
export const photoShares = (calibrated = false, source: 'photo' | 'lidar' = 'photo') => ({ chest: photoShare('chest', calibrated, source), waist: photoShare('waist', calibrated, source), hips: photoShare('hips', calibrated, source) });
