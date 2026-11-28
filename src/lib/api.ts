import { config } from './config';
import { fabricName } from './designs';
import { buttonOf } from './trims';
import type { Measurements, ScanMethod, ScanRecord, SuitDesign, Profile } from './types';

/** Set from the store: phones used by Nyoni tailors send their code for a higher hourly limit. */
let tailorHeader: Record<string, string> = {};
export function setRequestTailorCode(code: string) {
  tailorHeader = code ? { 'x-tailor-code': code } : {};
}
const jsonHeaders = () => ({ 'content-type': 'application/json', ...tailorHeader });

/** Whether photo scans can work right now. null when the service cannot be reached. */
export async function scanAvailable(): Promise<boolean | null> {
  if (!config.apiUrl) return false;
  try {
    const res = await fetch(`${config.apiUrl}/health`);
    const data = await res.json();
    return data.ok === true && data.scan !== false;
  } catch {
    return null;
  }
}

export type ScanResult =
  | { ok: true; measurements: Measurements; method: ScanMethod; raw: ScanRecord['raw']; observations: string[]; confidence: 'low' | 'medium' | 'high'; lengths?: Profile['lengths']; posture?: Profile['posture'] }
  | { ok: false; reason: 'unusable_photos'; message: string }
  | { ok: false; reason: 'unavailable' }
  | { ok: false; reason: 'busy' };

/** Two photos held in memory between the camera and the analysis screen. Never written to disk. */
export const scanSession: { front: string | null; side: string | null } = { front: null, side: null };

export function clearScanSession() {
  scanSession.front = null;
  scanSession.side = null;
}

export async function analyzeScan(heightCm: number, weightKg: number): Promise<ScanResult> {
  const { front, side } = scanSession;
  if (!config.apiUrl || !front || !side) return { ok: false, reason: 'unavailable' };
  try {
    const res = await fetch(`${config.apiUrl}/v1/measure`, {
      method: 'POST',
      headers: jsonHeaders(),
      body: JSON.stringify({ front, side, heightCm, weightKg }),
    });
    const data = await res.json();
    if (res.ok && data.ok) return data as ScanResult;
    if (data.reason === 'unusable_photos') {
      return { ok: false, reason: 'unusable_photos', message: data.message };
    }
    if (res.status === 429) return { ok: false, reason: 'busy' };
    return { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

const photos = new Map<string, string>();

/** The parts of a design that change how it looks. Also the cache key for its AI photo. */
export function renderKey(d: SuitDesign) {
  const { pattern, cloth, closure, lapel, pockets, front, leg, hem, buttons, vest } = d;
  const colorName = d.fabric ? `${d.fabric.color}, ${d.fabric.cloth}`.replace(/[^A-Za-z ,()/-]/g, ' ').slice(0, 80) : fabricName(d.color);
  const buttonWords = buttonOf(d).words;
  return JSON.stringify({ colorName, pattern, cloth, closure, lapel, pockets, front, leg, hem, buttons, buttonWords, vest });
}

export const cachedPhoto = (d: SuitDesign) => photos.get(renderKey(d)) ?? null;

/** Put an already-known photo in the cache, e.g. one saved with a design. */
export function seedPhoto(key: string, uri: string) {
  photos.set(key, uri);
}

/** Ask the image model for a photo-style picture of this design. Sends design choices only. */
export async function renderPhoto(d: SuitDesign): Promise<string | null> {
  const key = renderKey(d);
  const hit = photos.get(key);
  if (hit) return hit;
  if (!config.apiUrl) return null;
  try {
    const res = await fetch(`${config.apiUrl}/v1/render`, {
      method: 'POST',
      headers: jsonHeaders(),
      body: JSON.stringify({ design: JSON.parse(key) }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return null;
    photos.set(key, data.image);
    return data.image as string;
  } catch {
    return null;
  }
}

export type FrameIssue =
  | 'no_person' | 'arms_too_close' | 'too_far' | 'too_close' | 'feet_cut_off' | 'head_cut_off' | 'not_facing'
  | 'not_side_on' | 'too_dark' | 'baggy_clothes' | 'more_than_one';

/**
 * Quick check that one scan photo is usable. Returns null if the check could not run,
 * in which case the scan carries on: the full measurement step checks again anyway.
 */
export async function checkFrame(image: string, pose: 'front' | 'side'): Promise<{ pass: boolean; issue: FrameIssue | null } | null> {
  if (!config.apiUrl) return null;
  try {
    const res = await fetch(`${config.apiUrl}/v1/check`, {
      method: 'POST',
      headers: jsonHeaders(),
      body: JSON.stringify({ image, pose }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return null;
    return { pass: !!data.pass, issue: data.issue ?? null };
  } catch {
    return null;
  }
}

export type TailorCheck = {
  tape: Partial<Measurements>;
  bestJacket?: string;
  bestTrouserWaist?: number;
  consent: true;
} & Pick<ScanRecord, 'heightCm' | 'weightKg' | 'fit' | 'method' | 'shown' | 'raw'>;

/** Send a tailor's tape measurements for the last scan. Measurements only, no photos or names. */
export async function sendTailorCheck(code: string, body: TailorCheck): Promise<'saved' | 'wrong_code' | 'failed'> {
  if (!config.apiUrl) return 'failed';
  try {
    const res = await fetch(`${config.apiUrl}/v1/calibration`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-tailor-code': code },
      body: JSON.stringify(body),
    });
    if (res.status === 401) return 'wrong_code';
    return res.ok ? 'saved' : 'failed';
  } catch {
    return 'failed';
  }
}
