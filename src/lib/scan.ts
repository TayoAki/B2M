// The photo scan, measured on this phone. Each photo is checked and turned into body points
// and an outline as soon as it is taken, then dropped: no photo is stored or sent anywhere.
// Only the finished measurements are kept (and saved to the account if the person signs in).
import calibration from '../../geometry/calibration.json';
import { detectOnDevice } from '../components/pose-engine';
import { checkPhoto, measure, Unusable, type Calibration, type Issue, type View } from './pose-measure';
import type { Measurements, Profile, ScanMethod, ScanRecord } from './types';

export type FrameIssue = Issue;

export const ISSUE_TEXT: Record<FrameIssue, string> = {
  no_person: 'I could not see you. Stand in the middle of the picture.',
  arms_too_close: 'Hold your arms out from your sides, so there is a gap at your waist.',
  too_far: 'You are too far away. Take a step closer.',
  feet_cut_off: 'Your feet are cut off. Take a step back.',
  head_cut_off: 'Your head is cut off. Take a step back.',
  not_facing: 'Face the camera straight on.',
  not_side_on: 'Turn fully sideways to the camera.',
  too_dark: 'It is too dark. Turn on a light or face a window.',
  more_than_one: 'Make sure only you are in the picture.',
};

/** The two body outlines between the camera and the results screen. Never photos. */
export const scanSession: { front: View | null; side: View | null } = { front: null, side: null };

export function clearScanSession() {
  scanSession.front = null;
  scanSession.side = null;
}

/**
 * Check one photo on the phone. pass: the outline is kept for measuring. null: the engine
 * could not run on this phone at all.
 */
export async function checkOnDevice(base64: string, pose: 'front' | 'side'): Promise<{ pass: true; view: View } | { pass: false; issue: FrameIssue } | null> {
  let found;
  try {
    found = await detectOnDevice(base64);
  } catch {
    return null;
  }
  try {
    return { pass: true, view: checkPhoto(found, pose) };
  } catch (e) {
    if (e instanceof Unusable) return { pass: false, issue: e.issue };
    return null;
  }
}

export type ScanResult =
  | {
      ok: true;
      measurements: Measurements;
      method: ScanMethod;
      calibrated: boolean;
      raw: ScanRecord['raw'];
      observations: string[];
      confidence: 'low' | 'medium' | 'high';
      lengths: Profile['lengths'];
      posture: Profile['posture'];
    }
  | { ok: false; reason: 'unusable_photos'; message: string }
  | { ok: false; reason: 'unavailable' };

export function analyzeScan(heightCm: number): ScanResult {
  const { front, side } = scanSession;
  if (!front || !side) return { ok: false, reason: 'unavailable' };
  try {
    const r = measure(front, side, heightCm, calibration as Calibration);
    return {
      ok: true,
      measurements: r.measurements,
      method: 'geometry',
      calibrated: r.calibrated,
      raw: { ai: null, geometry: { measurements: r.measurements, uncalibrated: r.uncalibrated, calibration: r.calibration }, config: 'on-device' },
      observations: r.observations,
      confidence: r.confidence,
      lengths: r.lengths,
      posture: r.posture,
    };
  } catch (e) {
    if (e instanceof Unusable) return { ok: false, reason: 'unusable_photos', message: ISSUE_TEXT[e.issue] };
    return { ok: false, reason: 'unavailable' };
  }
}
