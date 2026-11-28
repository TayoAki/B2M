// Turns a suit design into a photo-style image with an image model.
// Only the design choices are sent. No photos or measurements of the person.

const BASE_URL = process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1';
const MODEL = process.env.IMAGE_MODEL || 'google/gemini-3.1-flash-image';
const API_KEY = process.env.LLM_API_KEY || process.env.OPENROUTER_API_KEY || '';

const WORDS = {
  pattern: { solid: 'solid', pinstripe: 'fine chalk pinstripe', windowpane: 'subtle windowpane check' },
  cloth: { wool: 'worsted wool', flannel: 'soft wool flannel', linen: 'wool-linen blend with a dry, slightly slubby texture' },
  closure: {
    one: 'single-breasted with exactly one front button',
    two: 'single-breasted with exactly two front buttons',
    three: 'single-breasted with exactly three front buttons',
    double: 'double-breasted with six front buttons in two columns of three',
  },
  lapel: { notch: 'notch lapels', peak: 'peak lapels', shawl: 'a shawl lapel' },
  pockets: { flap: 'flap hip pockets', jetted: 'jetted hip pockets with no flaps', patch: 'patch hip pockets' },
  front: { flat: 'flat-front', single: 'single-pleated', double: 'double-pleated' },
  leg: { slim: 'slim', tapered: 'tapered', straight: 'straight-leg' },
  hem: { plain: 'plain hems', cuffed: 'turned-up cuffs' },
  buttons: { dark: 'dark horn', light: 'light horn', brass: 'polished brass' },
};

export function buildPrompt(d) {
  const pick = (group) => {
    const v = WORDS[group][d?.[group]];
    if (!v) throw new Error('bad_design');
    return v;
  };
  if (typeof d?.colorName !== 'string' || !/^[A-Za-z ,()/-]{2,80}$/.test(d.colorName)) throw new Error('bad_design');
  return [
    'Studio catalogue photograph of a tailored suit worn on a full-length headless mannequin with arms and legs, so the jacket and the trousers are both worn, not hung or folded. Full length from collar to shoes, straight-on front view, centred, standing.',
    `Cloth: ${d.colorName.toLowerCase()} ${pick('pattern')} ${pick('cloth')}.`,
    `Jacket: ${pick('closure')}, ${pick('lapel')}, ${pick('pockets')}, ${typeof d.buttonWords === 'string' && /^[a-z -]{3,40}$/.test(d.buttonWords) ? d.buttonWords : pick('buttons')} buttons.`,
    `Trousers: matching cloth, ${pick('front')}, ${pick('leg')} cut, ${pick('hem')}.`,
    d.vest ? 'A matching waistcoat is visible under the jacket.' : 'No waistcoat.',
    'Worn with a white shirt and a plain dark navy tie.',
    'The background is one flat, uniform warm cream colour (#ECE6DA) filling the whole frame like a paper backdrop: no floor line, no wall, no stand, no shadows on a wall. Soft even studio light, sharp focus on the cloth texture.',
    'Count the jacket front buttons carefully and match the number given. No person, no face, no skin, no text, no logo, no props.',
  ].join(' ');
}

export async function render(design, fetchImpl = fetch) {
  let prompt;
  try {
    prompt = buildPrompt(design);
  } catch {
    return { ok: false, reason: 'bad_request' };
  }
  const res = await fetchImpl(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      modalities: ['image', 'text'],
      image_config: { aspect_ratio: '3:4' },
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) return { ok: false, reason: 'upstream', status: res.status };
  const data = await res.json();
  const url = data?.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (typeof url !== 'string' || !url.startsWith('data:image/')) return { ok: false, reason: 'bad_response' };
  return { ok: true, image: url };
}
