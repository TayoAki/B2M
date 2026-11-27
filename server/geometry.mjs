// Client for the geometry service in /geometry (MediaPipe body points and person mask),
// reached over Railway's private network. Every call fails soft: if the service is down,
// the scan carries on with the AI model alone.

const GEOMETRY_URL = (process.env.GEOMETRY_URL || '').replace(/\/$/, '');

export const geometryEnabled = () => !!GEOMETRY_URL;

async function post(path, body, timeoutMs, fetchImpl) {
  if (!GEOMETRY_URL) return { ok: false, reason: 'disabled' };
  try {
    const res = await fetchImpl(`${GEOMETRY_URL}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => null);
    if (data && (res.ok || res.status === 422)) return data;
    return { ok: false, reason: 'upstream' };
  } catch {
    return { ok: false, reason: 'upstream' };
  }
}

/** { ok, measurements, raw, quality, calibration } or { ok: false, reason, issue? } */
export const geometryMeasure = ({ front, side, heightCm }, fetchImpl = fetch) =>
  post('/measure', { front, side, heightCm }, 30_000, fetchImpl);

/** { ok: true, pass, issue } or { ok: false } */
export const geometryCheck = ({ image, pose }, fetchImpl = fetch) => post('/check', { image, pose }, 15_000, fetchImpl);
