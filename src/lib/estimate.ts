import { fromBasics } from './body-model.ts';
import type { Measurements, Profile } from './types';

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Statistical starting point from height and weight alone. Used when there is
 * no scan, and as an anchor that keeps a scan result inside a plausible range.
 */
export function estimateFromBasics(heightCm: number, weightKg: number, usualJacket?: number | null): Measurements {
  // Fitted on the ANSUR II survey of 4,082 men (see body-model.ts): about 1 to 3.5 cm from a
  // tape measure on average, depending on the measurement.
  return fromBasics(heightCm, weightKg, usualJacket);
}

/**
 * Jacket back length and trouser outseam: from the scan when it measured them, otherwise from
 * height and inseam (a classic jacket covers the seat; the outseam adds the rise to the inseam).
 */
export function patternLengths(p: Pick<Profile, 'heightCm' | 'measurements' | 'lengths'>) {
  const inseam = p.measurements?.inseam ?? 0.45 * p.heightCm;
  return {
    backLength: r1(p.lengths?.backLength ?? 0.44 * p.heightCm),
    outseam: r1(p.lengths?.outseam ?? inseam + 0.155 * p.heightCm),
    measured: !!(p.lengths?.backLength && p.lengths?.outseam),
  };
}

/**
 * Blend what the vision model saw with the statistical anchor. Lengths are
 * trusted more from the photo (height gives a scale); girths lean on both,
 * because a 2D photo only shows width and depth, not the tape path.
 */
export function blendScan(
  scan: Measurements,
  heightCm: number,
  weightKg: number,
): Measurements {
  const prior = estimateFromBasics(heightCm, weightKg);
  const weight: Record<keyof Measurements, number> = {
    chest: 0.55,
    waist: 0.55,
    hips: 0.5,
    neck: 0.4,
    shoulders: 0.65,
    sleeve: 0.65,
    inseam: 0.65,
  };
  const out = {} as Measurements;
  (Object.keys(prior) as (keyof Measurements)[]).forEach((k) => {
    const lo = prior[k] * 0.82;
    const hi = prior[k] * 1.18;
    const seen = Math.min(hi, Math.max(lo, scan[k]));
    out[k] = r1(seen * weight[k] + prior[k] * (1 - weight[k]));
  });
  return out;
}
