// The custom-suit fabric shortlist: 33 factory fabrics with a photo of each made up as a suit.
// The list and photos ship with the server (server/catalog/); stock comes from the latest
// factory sync, so a fabric that runs low drops out of the app by itself.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRaw, listRaw } from './factory.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'catalog');
const MIN_METERS = Number(process.env.MIN_FABRIC_METERS || 3.5);
const KIND_ORDER = ['Solid', 'Texture', 'Pinstripe / stripe', 'Check / plaid', 'Flannel', 'Stretch & washable', 'Ceremony / tuxedo', 'Velvet'];

let list = null;
const shortlist = () => (list ??= JSON.parse(fs.readFileSync(path.join(ROOT, 'fabrics.json'), 'utf8')).fabrics);

/** Factory stock by fabric id, from the most recent sync (null if never synced). */
function stockById() {
  const files = listRaw().filter((f) => f.name.startsWith('materials.'));
  if (!files.length) return null;
  const stock = new Map();
  for (const f of files) {
    for (const m of readRaw(f.name)?.fabric?.fabricList || []) {
      stock.set(String(m.materialValue), { meters: Number(m.quantity) || 0, purchase: !!m.isPurchasing });
    }
  }
  return stock;
}

let cache = null;
/** The fabrics customers can choose today, in shop order. */
export function fabrics() {
  if (cache && Date.now() - cache.at < 5 * 60e3) return cache.value;
  const stock = stockById();
  const value = shortlist()
    .map((f) => {
      const s = stock?.get(f.id);
      // Before the first sync we trust the shortlist; after it, the factory's numbers.
      const available = s ? s.meters >= MIN_METERS && !s.purchase : true;
      return {
        id: f.id,
        name: f.name,
        kind: f.kind,
        look: f.look,
        color: f.color,
        cloth: f.cloth,
        code: f.code,
        collection: f.collection,
        available,
        photo: `/v1/catalog/image?f=${f.photo}`,
        photoSmall: `/v1/catalog/image?f=${f.photoSmall}`,
        swatch: `/v1/catalog/image?f=${f.swatch}`,
      };
    })
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  cache = { at: Date.now(), value };
  return value;
}

export const fabricById = (id) => fabrics().find((f) => f.id === String(id)) || null;

/** Reads one catalog image: fabric photos and swatches, or option drawings. Only .jpg, no other paths. */
export function image(rel) {
  if (!/^((photos|photos\/sm|swatches)\/\d{1,8}|options\/[a-z]{3,12}-[a-z]{2,12}|trims\/(buttons|linings|threads)\/\d{1,8}|label\/nyoni)\.jpg$/.test(rel || '')) return null;
  try {
    return fs.readFileSync(path.join(ROOT, rel));
  } catch {
    return null;
  }
}

/** For tests: forget the cached list. */
export function reset() {
  cache = null;
}

// ---- Factory images (option drawings, embroidery samples) ----
// Fetched from the factory once, kept on the volume, served from here: faster for phones, and the
// builder keeps its pictures if the factory's site is slow or down. Factory upload paths only.
const REMOTE = /^https:\/\/www\.mx-mtm\.com\/API_Upload\/Images\/[\w%./-]{1,200}\.(png|jpe?g)$/i;
const REMOTE_DIR = () => process.env.FACTORY_IMAGES_DIR || path.join(path.dirname(process.env.STATE_FILE || '/data/app-state.json'), 'factory-images');
const fetching = new Map();

export async function remoteImage(url) {
  if (!REMOTE.test(url || '')) return null;
  const file = path.join(REMOTE_DIR(), crypto.createHash('sha256').update(url).digest('hex').slice(0, 32));
  try {
    return fs.readFileSync(file);
  } catch {}
  if (!fetching.has(url)) {
    fetching.set(url, (async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 2_000_000 || !((buf[0] === 0xff && buf[1] === 0xd8) || (buf[0] === 0x89 && buf[1] === 0x50))) return null;
      fs.mkdirSync(REMOTE_DIR(), { recursive: true });
      fs.writeFileSync(file, buf);
      return buf;
    })().catch(() => null).finally(() => fetching.delete(url)));
  }
  return fetching.get(url);
}
