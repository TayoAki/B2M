// Fast check of one scan photo, so the app can ask for a retake on the spot
// instead of after both photos are sent. Photos are held in memory only.

const BASE_URL = process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1';
const MODEL = process.env.CHECK_MODEL || 'anthropic/claude-haiku-5.5';
const API_KEY = process.env.LLM_API_KEY || process.env.OPENROUTER_API_KEY || '';

const ISSUES = ['no_person', 'arms_too_close', 'too_close', 'feet_cut_off', 'head_cut_off', 'not_facing', 'not_side_on', 'too_dark', 'baggy_clothes', 'more_than_one'];

const PROMPT = (pose) => `This photo is for measuring a person for a suit. The person should be ${pose === 'front' ? 'facing the camera with arms held out a little from their sides, so there is a gap between arms and waist' : 'standing side-on to the camera with arms hanging straight down, which is correct for this photo'}, whole body visible from the top of the head to the feet, in fitted clothes.
Reply with JSON only: {"ok": true|false, "issue": null|"${ISSUES.join('"|"')}"}
Set ok to true if it is good enough to measure from, even if not perfect. Pick the single most important issue otherwise.`;

export function parseCheck(text) {
  const m = typeof text === 'string' ? text.match(/\{[\s\S]*\}/) : null;
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    if (j.ok === true) return { ok: true, issue: null };
    if (j.ok === false && ISSUES.includes(j.issue)) return { ok: false, issue: j.issue };
  } catch {}
  return null;
}

export async function checkPhoto({ image, pose }, fetchImpl = fetch) {
  if (!['front', 'side'].includes(pose)) return { ok: false, reason: 'bad_request' };
  const res = await fetchImpl(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 300,
      temperature: 0,
      // A yes/no framing check does not need the model to think first; this keeps it fast.
      reasoning: { enabled: false },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image}` } },
            { type: 'text', text: PROMPT(pose) },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return { ok: false, reason: 'upstream' };
  const data = await res.json();
  let verdict = parseCheck(data?.choices?.[0]?.message?.content);
  // Arms belong at the sides in the side photo, so that complaint never applies there.
  if (verdict && pose === 'side' && verdict.issue === 'arms_too_close') verdict = { ok: true, issue: null };
  return verdict ? { ok: true, verdict } : { ok: false, reason: 'bad_response' };
}
