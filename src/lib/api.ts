import { config } from './config';
import { fabricName } from './designs';
import { buttonOf } from './trims';
import type { Measurements, ScanRecord, SuitDesign } from './types';

/** Set from the store: phones used by Nyoni tailors send their code for a higher hourly limit. */
let tailorHeader: Record<string, string> = {};
export function setRequestTailorCode(code: string) {
  tailorHeader = code ? { 'x-tailor-code': code } : {};
}
const jsonHeaders = () => ({ 'content-type': 'application/json', ...tailorHeader });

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
