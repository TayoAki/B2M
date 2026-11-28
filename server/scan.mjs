// A scan: the AI model and the geometry service read the same two photos in parallel,
// then scan-config.json decides how much each one counts, per measurement.
import fs from 'node:fs';
import { geometryMeasure } from './geometry.mjs';
import { KEYS, measure as measureAi } from './measure.mjs';

/** True when an AI key is set; without one every scan fails, so the app should not offer it. */
export const scanConfigured = () => !!(process.env.LLM_API_KEY || process.env.OPENROUTER_API_KEY);

const CONFIG = JSON.parse(fs.readFileSync(new URL('./scan-config.json', import.meta.url), 'utf8'));

export const GEOMETRY_ISSUES = {
  feet_cut_off: 'Your feet were cut off. Stand a little further back so your whole body is in the picture.',
  head_cut_off: 'Your head was cut off. Stand a little further back, or prop the phone lower.',
  too_far: 'You are too far away. Step a little closer so you fill more of the picture.',
  not_facing: 'In the first photo, face the camera straight on.',
  not_side_on: 'In the second photo, turn fully sideways to the camera.',
  arms_too_close: 'Hold your arms out from your sides, so there is a gap between your arms and your waist.',
  no_person: 'We could not see you clearly. Stand in good light with your whole body in the picture.',
  more_than_one: 'Make sure only you are in the picture.',
};

export function combine(ai, geo, weights = CONFIG.geometryWeight, aiOffset = CONFIG.aiOffset ?? {}) {
  const out = {};
  let used = 0;
  for (const k of KEYS) {
    const w = geo ? Math.min(1, Math.max(0, Number(weights[k]) || 0)) : 0;
    if (w > 0) used += 1;
    const aiK = ai[k] + (Number(aiOffset[k]) || 0);
    out[k] = Math.round((w * (geo?.[k] ?? 0) + (1 - w) * aiK) * 10) / 10;
  }
  const method = used === 0 ? 'ai' : used === KEYS.length && KEYS.every((k) => weights[k] === 1) ? 'geometry' : 'combined';
  return { measurements: out, method };
}

export async function scan(input, deps = {}) {
  const [ai, geo] = await Promise.all([
    measureAi(input, deps.fetch),
    geometryMeasure(input, deps.geometryFetch ?? deps.fetch),
  ]);
  // Accuracy first: if the geometry service could read the photos and found a framing
  // problem, ask for a retake even if the AI model was willing to guess.
  if (geo?.reason === 'unusable_photos' && GEOMETRY_ISSUES[geo.issue]) {
    return { ok: false, reason: 'unusable_photos', message: GEOMETRY_ISSUES[geo.issue], issue: geo.issue };
  }
  if (!ai.ok) return ai;
  const geoOk = geo?.ok ? geo : null;
  const { measurements, method } = combine(ai.measurements, geoOk?.measurements);
  return {
    ok: true,
    measurements,
    method,
    observations: ai.observations,
    confidence: ai.confidence,
    lengths: ai.lengths ?? {},
    posture: ai.posture ?? null,
    // Kept by the app only for a tailor check, so scans can be compared with a tape measure.
    raw: {
      ai: ai.measurements,
      geometry: geoOk ? { measurements: geoOk.measurements, uncalibrated: geoOk.raw, calibration: geoOk.calibration, quality: geoOk.quality } : null,
      config: CONFIG.version,
    },
  };
}
