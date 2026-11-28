// Photos of every allowed jacket look in every shortlist fabric.
// A look is closure-lapel-pockets-vest, e.g. "double-peak-flap-vest". Its photo is, in order:
//   1. made by hand (ChatGPT) and shipped in server/catalog/looks/<fabric>/<look>.jpg
//   2. made earlier by the image API and kept on the volume (/data/looks/...)
//   3. made now by editing the fabric's house photo with the image API, then kept
// The house look is the fabric's own photo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fabricById } from './catalog.mjs';

const CATALOG = path.join(path.dirname(fileURLToPath(import.meta.url)), 'catalog');
export const RULES = JSON.parse(fs.readFileSync(path.join(CATALOG, 'looks.json'), 'utf8'));
const MADE = () => process.env.LOOKS_DIR || path.join(path.dirname(process.env.STATE_FILE || '/data/app-state.json'), 'looks');

const BASE_URL = process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1';
const MODEL = process.env.IMAGE_MODEL || 'google/gemini-3.1-flash-image';
const API_KEY = () => process.env.LLM_API_KEY || process.env.OPENROUTER_API_KEY || '';
export const canMakeLooks = () => !!API_KEY();

export const lookKey = ({ closure, lapel, pockets, vest }) => `${closure}-${lapel}-${pockets}-${vest ? 'vest' : 'novest'}`;

export function parseLook(key) {
  const m = /^(one|two|three|double)-(notch|peak|shawl)-(flap|jetted|patch)-(vest|novest)$/.exec(key || '');
  return m ? { closure: m[1], lapel: m[2], pockets: m[3], vest: m[4] === 'vest' } : null;
}

/** Every allowed look for a garment, most likely choices first; the house look leads. */
export function looksFor(garment) {
  const r = RULES.looks[garment];
  if (!r) return [];
  const out = [];
  for (const [closure, lapels] of Object.entries(r.closure)) for (const lapel of lapels) for (const pockets of r.pockets) for (const vest of r.vest) out.push(lookKey({ closure, lapel, pockets, vest }));
  // The order in looks.json is the order of preference, so a weighted rank keeps likely ones first.
  const rank = (k) => {
    const l = parseLook(k);
    const i = (list, v) => list.indexOf(v);
    return i(Object.keys(r.closure), l.closure) * 1.2 + i(r.closure[l.closure], l.lapel) + i(r.pockets, l.pockets) * 0.9 + i(r.vest, l.vest) * 0.6;
  };
  return out.sort((a, b) => (a === r.house ? -1 : b === r.house ? 1 : rank(a) - rank(b)));
}

export const allowed = (garment, key) => looksFor(garment).includes(key);

/** The instruction that turns a fabric's house photo into another look. */
export function editPrompt(garment, key) {
  const l = parseLook(key);
  const w = RULES.words;
  const satin = garment === 'suit' ? '' : ' Keep the satin facing on the lapels.';
  return [
    'Edit this photo of a suit. Change only the jacket and keep everything else exactly the same: the same cloth (colour, weave and pattern), mannequin, pose, framing, light, plain cream background, shirt, neckwear, trousers and shoes.',
    `The jacket must be ${w.closure[l.closure]}, with ${w.lapel[l.lapel]} and ${w.pockets[l.pockets]}.${satin}`,
    w.vest[String(l.vest)],
    `Count the jacket's front buttons: exactly ${w.buttons[l.closure]}. No face, no text, no logo.`,
  ].join(' ');
}

const filePath = (root, fabricId, key) => path.join(root, fabricId, `${key}.jpg`);

/** A photo that already exists for this fabric and look, or null. */
export function existingLook(fabricId, key) {
  const f = fabricById(fabricId);
  if (!f || !allowed(f.look, key)) return null;
  if (key === RULES.looks[f.look].house) return fs.readFileSync(path.join(CATALOG, 'photos', `${f.id}.jpg`));
  for (const root of [path.join(CATALOG, 'looks'), MADE()]) {
    try {
      return fs.readFileSync(filePath(root, f.id, key));
    } catch {}
  }
  return null;
}

let fetchImpl = (...a) => fetch(...a);
/** For tests. */
export function useFetch(f) {
  fetchImpl = f;
}

const making = new Map();
/** Makes the photo by editing the fabric's house photo, keeps it, and returns it. */
export function makeLook(fabricId, key) {
  const id = `${fabricId}/${key}`;
  if (making.has(id)) return making.get(id);
  const job = (async () => {
    const f = fabricById(fabricId);
    if (!f || !allowed(f.look, key) || !canMakeLooks()) return null;
    const house = fs.readFileSync(path.join(CATALOG, 'photos', `${f.id}.jpg`)).toString('base64');
    const res = await fetchImpl(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY()}` },
      body: JSON.stringify({
        model: MODEL,
        modalities: ['image', 'text'],
        image_config: { aspect_ratio: '2:3' },
        messages: [{ role: 'user', content: [{ type: 'text', text: editPrompt(f.look, key) }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${house}` } }] }],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const url = data?.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    const m = typeof url === 'string' && /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(url);
    if (!m) return null;
    const buf = Buffer.from(m[2], 'base64');
    fs.mkdirSync(path.join(MADE(), f.id), { recursive: true });
    fs.writeFileSync(filePath(MADE(), f.id, key), buf);
    return buf;
  })().finally(() => making.delete(id));
  making.set(id, job);
  return job;
}

/** How many looks have a photo, for the staff page and the to-do list. */
export function coverage(fabrics) {
  let have = 0;
  let total = 0;
  for (const f of fabrics) {
    for (const key of looksFor(f.look)) {
      total++;
      if (key === RULES.looks[f.look].house || fs.existsSync(filePath(path.join(CATALOG, 'looks'), f.id, key)) || fs.existsSync(filePath(MADE(), f.id, key))) have++;
    }
  }
  return { have, total };
}
