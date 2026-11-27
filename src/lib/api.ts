import { config } from './config';
import type { Measurements } from './types';

export type ScanResult =
  | { ok: true; measurements: Measurements; observations: string[]; confidence: 'low' | 'medium' | 'high' }
  | { ok: false; reason: 'unusable_photos'; message: string }
  | { ok: false; reason: 'unavailable' };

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
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ front, side, heightCm, weightKg }),
    });
    const data = await res.json();
    if (res.ok && data.ok) return data as ScanResult;
    if (data.reason === 'unusable_photos') {
      return { ok: false, reason: 'unusable_photos', message: data.message };
    }
    return { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
