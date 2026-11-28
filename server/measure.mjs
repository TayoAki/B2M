// Turns two photos plus a height into body measurements using a vision model.
// Photos are held in memory for the length of the request and never written anywhere.

const BASE_URL = process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1';
const MODEL = process.env.LLM_MODEL || 'anthropic/claude-sonnet-5.5';
const API_KEY = process.env.LLM_API_KEY || process.env.OPENROUTER_API_KEY || '';

export const KEYS = ['chest', 'waist', 'hips', 'shoulders', 'sleeve', 'neck', 'inseam'];
/** Lengths the factory needs that aren't girths: jacket back length and trouser outseam. */
export const LENGTH_KEYS = ['backLength', 'outseam'];
export const POSTURE = {
  shoulders: ['normal', 'sloped', 'square'],
  stance: ['normal', 'forward', 'backward'],
  stomach: ['flat', 'slight', 'prominent'],
  head: ['normal', 'forward'],
  seat: ['normal', 'prominent'],
};

// Generous human limits in cm. Anything outside is a model error, not a person.
export const LIMITS = {
  chest: [70, 160],
  waist: [55, 160],
  hips: [70, 160],
  shoulders: [34, 60],
  sleeve: [48, 78],
  neck: [30, 55],
  inseam: [60, 100],
  backLength: [60, 95],
  outseam: [85, 130],
};

const SYSTEM = `You estimate body measurements for suit tailoring from two photos of the same clothed adult: one from the front, one from the side. You are given their height, which is your only scale reference, and their weight.

Work it out like a tailor would:
1. Check the photos are usable: one person, whole body from head to feet visible, standing upright. If not, say so and stop.
2. Use the stated height against the head-to-floor pixel span to get a scale.
3. Read widths from the front photo and depths from the side photo at chest, waist and hip level. Estimate each girth as an ellipse from width and depth, and allow for loose clothing.
4. Read shoulder width (point to point), sleeve (shoulder point to wrist bone) and inseam (crotch to ankle bone) from the front photo.
5. Read two lengths for the pattern maker: backLength, from the base of the collar at the nape down the back to just covering the seat (a classic jacket length), and outseam, from the natural waist at the side down to the floor.
6. Judge posture against a typical upright stance, from the side photo first: shoulders (normal, sloped, square), stance (normal, forward, backward lean of the upper body), stomach (flat, slight, prominent), head (normal, forward), seat (normal, prominent). Use "normal" or "flat" unless it is clear.
7. Note up to three things a tailor would care about that a tape cannot capture. Describe the garment adjustment, never judge the body.

Reply with JSON only, no prose, in this exact shape:
{"usable": true, "problem": null, "measurements": {"chest": 0, "waist": 0, "hips": 0, "shoulders": 0, "sleeve": 0, "neck": 0, "inseam": 0, "backLength": 0, "outseam": 0}, "posture": {"shoulders": "normal", "stance": "normal", "stomach": "flat", "head": "normal", "seat": "normal"}, "observations": [], "confidence": "low|medium|high"}
All measurements are centimetres. If the photos are not usable, set "usable" to false, put one short sentence the person can act on in "problem", and set "measurements" to null.`;

export function validate(raw) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'bad_response' };
  if (raw.usable === false) {
    return {
      ok: false,
      reason: 'unusable_photos',
      message: String(raw.problem || 'We could not see your whole body. Step back and try again.').slice(0, 200),
    };
  }
  const m = raw.measurements;
  if (!m || typeof m !== 'object') return { ok: false, reason: 'bad_response' };
  const out = {};
  for (const k of KEYS) {
    const v = Number(m[k]);
    const [lo, hi] = LIMITS[k];
    if (!Number.isFinite(v) || v < lo || v > hi) return { ok: false, reason: 'bad_response' };
    out[k] = Math.round(v * 10) / 10;
  }
  const observations = Array.isArray(raw.observations)
    ? raw.observations.filter((s) => typeof s === 'string').map((s) => s.slice(0, 260)).slice(0, 3)
    : [];
  const confidence = ['low', 'medium', 'high'].includes(raw.confidence) ? raw.confidence : 'medium';
  // The two pattern lengths and posture are extras: a reply without them is still a scan.
  const lengths = {};
  for (const k of LENGTH_KEYS) {
    const v = Number(m[k]);
    const [lo, hi] = LIMITS[k];
    if (Number.isFinite(v) && v >= lo && v <= hi) lengths[k] = Math.round(v * 10) / 10;
  }
  const posture = {};
  for (const [k, allowed] of Object.entries(POSTURE)) posture[k] = allowed.includes(raw.posture?.[k]) ? raw.posture[k] : allowed[0];
  return { ok: true, measurements: out, lengths, posture, observations, confidence };
}

export function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function measure({ front, side, heightCm, weightKg }, fetchImpl = fetch) {
  const image = (b64) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } });
  const res = await fetchImpl(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      // The model reasons through the scale before answering, so leave it room.
      max_tokens: 6000,
      temperature: 0,
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'text', text: `Height: ${heightCm} cm. Weight: ${weightKg} kg. First photo is the front, second is the side.` },
            image(front),
            image(side),
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    return { ok: false, reason: 'upstream', status: res.status };
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  const parsed = typeof text === 'string' ? parseJson(text) : null;
  return validate(parsed);
}
