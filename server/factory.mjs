// The made-to-measure factory (Matthew A Perry ordering system, mx-mtm.com).
// We copy its catalog onto our volume (products, style codes, fabrics, linings, buttons,
// design options, measurement points, posture options) so the app can browse it instantly,
// and send it an order once a customer has paid.
// MX_APP_ID / MX_APP_SECRET live only on the server.
import fs from 'node:fs';
import path from 'node:path';

const BASE = () => (process.env.MX_BASE_URL || 'https://www.mx-mtm.com/v3').replace(/\/$/, '');
export const factoryConfigured = () => !!(process.env.MX_APP_ID && process.env.MX_APP_SECRET);
const DIR = () => process.env.FACTORY_DIR || path.join(path.dirname(process.env.STATE_FILE || '/data/app-state.json'), 'factory');

let fetchImpl = (...a) => fetch(...a);
/** For tests. */
export function useFetch(f) {
  fetchImpl = f;
  token = null;
}

let token = null; // { value, until }

async function login() {
  const res = await fetchImpl(`${BASE()}/api/Oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // The field really is "appld" (lower-case L), as the API's own schema spells it.
    body: JSON.stringify({ appld: process.env.MX_APP_ID, appSecret: process.env.MX_APP_SECRET }),
    signal: AbortSignal.timeout(30_000),
  });
  const d = await res.json().catch(() => ({}));
  if (d.isError || !d.token) {
    const e = new Error(`factory_login: ${String(d.message || res.status).slice(0, 120)}`);
    e.status = res.status;
    throw e;
  }
  // "expired" is in minutes; renew ten minutes early.
  const minutes = Number(d.expired) || 60;
  token = { value: d.token.startsWith('Bearer') ? d.token : `Bearer ${d.token}`, until: Date.now() + Math.max(5, minutes - 10) * 60e3 };
  return token.value;
}

async function auth() {
  return token && Date.now() < token.until ? token.value : login();
}

// The factory refuses calls that come too close together ("Repeat request", code 429), so
// calls go one at a time with a gap, and a refused one waits and tries again.
const GAP_MS = () => Number(process.env.MX_GAP_MS ?? 1200);
let queue = Promise.resolve();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** One call to the factory. GETs take their values in the address; POSTs as JSON. */
export function call(method, api, params = {}) {
  const run = queue.then(async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await callOnce(method, api, params);
      } catch (e) {
        if (String(e.code) !== '429' || attempt >= 4) throw e;
        await wait(GAP_MS() * 2 ** (attempt + 1));
      } finally {
        await wait(GAP_MS());
      }
    }
  });
  queue = run.catch(() => {});
  return run;
}

async function callOnce(method, api, params = {}, retried = false) {
  const qs = method === 'GET' && Object.keys(params).length ? `?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]))}` : '';
  const res = await fetchImpl(`${BASE()}${api}${qs}`, {
    method,
    headers: { authorization: await auth(), 'content-type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(params) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  if (res.status === 401 && !retried) {
    token = null;
    return callOnce(method, api, params, true);
  }
  const d = await res.json().catch(() => null);
  // The guide flips the meaning of isError in places; code "1" is the reliable success signal.
  if (!res.ok || !d || (String(d.code) !== '1' && d.isError)) {
    const e = new Error(`factory ${api}: ${String(d?.message || res.status).slice(0, 160)}`);
    e.status = res.status;
    e.code = d?.code;
    throw e;
  }
  return d;
}

// --- Catalog copy -----------------------------------------------------------------------

const save = (name, data) => {
  fs.mkdirSync(path.join(DIR(), 'raw'), { recursive: true });
  fs.writeFileSync(path.join(DIR(), 'raw', `${name}.json`), JSON.stringify(data));
};
export const readRaw = (name) => {
  if (!/^[\w.-]+$/.test(name)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR(), 'raw', `${name}.json`), 'utf8'));
  } catch {
    return null;
  }
};
export const listRaw = () => {
  try {
    return fs.readdirSync(path.join(DIR(), 'raw')).filter((f) => f.endsWith('.json')).map((f) => ({ name: f.slice(0, -5), bytes: fs.statSync(path.join(DIR(), 'raw', f)).size }));
  } catch {
    return [];
  }
};

/** Products we sell as custom pieces (factory category values). */
export const PRODUCTS = (process.env.MX_PRODUCTS || '3,7,1,2,5').split(',').map(Number); // 2-piece, 3-piece, jacket, pants, vest
const MEN = 1;
const FORMAL = 1;

let syncing = null;
let lastSync = null;
export const syncStatus = () => ({ configured: factoryConfigured(), running: !!syncing, last: lastSync });

/**
 * Copies the catalog. First the lists that don't depend on a style, then, for each style code
 * of the products we sell, its materials, design options, measurement points, posture options
 * and embroidery. Keeps the raw answers so the index can be rebuilt without calling again.
 */
export function syncCatalog() {
  if (syncing) return syncing;
  syncing = (async () => {
    const started = Date.now();
    const log = [];
    const step = async (name, method, api, params) => {
      try {
        const d = await call(method, api, params);
        save(name, d);
        log.push({ name, ok: true });
        return d;
      } catch (e) {
        log.push({ name, ok: false, error: e.message });
        return null;
      }
    };
    await step('basic', 'GET', '/api/getBasicData');
    const products = await step('products', 'GET', '/api/getProduct');
    const styles = await step('styleNumbers', 'GET', '/api/getStyleNumber');
    // Which style codes belong to the products we sell (sub-categories for suits).
    const wanted = new Set();
    for (const p of products?.productList || []) {
      if (!PRODUCTS.includes(p.value)) continue;
      wanted.add(p.value);
      for (const sub of p.partProductList || []) wanted.add(sub.value);
    }
    const codes = (styles?.list || []).filter((s) => wanted.has(s.productValue) && (s.groupValue === MEN || !s.groupValue) && (s.styleValue === FORMAL || !s.styleValue));
    save('styleCodes.selected', codes);
    for (const s of codes.slice(0, Number(process.env.MX_MAX_STYLES || 40))) {
      const v = s.value;
      const ctx = { productValue: s.productValue, groupValue: s.groupValue || MEN, styleValue: s.styleValue || FORMAL };
      await step(`materials.${v}`, 'GET', '/api/getMaterial', { styleNumberValue: v, ...ctx });
      await step(`designs.${v}`, 'GET', '/api/getDesigns', { StyleNumberID: v, ...ctx });
      await step(`sizes.${v}`, 'GET', '/api/getSizeDisplay', { styleNumberValue: v });
      await step(`body.${v}`, 'GET', '/api/getBody', { styleNumberValue: v });
      await step(`embroidery.${v}`, 'GET', '/api/getEmbroiderys', { styleNumberValue: v });
    }
    lastSync = { at: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 1000), styleCodes: codes.length, steps: log.length, failed: log.filter((x) => !x.ok) };
    save('_sync', { ...lastSync, log });
    return lastSync;
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

/**
 * The third level of a design item: the choices under one option (e.g. the lapel widths
 * under "Peak lapel"). Asked for only when needed, then kept.
 */
export async function optionChoices({ styleNumberID, fDesignID, sDesignID, optionID = 0, frameSDesignID = 0, selected = [], materials = [] }) {
  const body = {
    isTryOn: 0,
    styleNumberID,
    selectModelList: selected,
    selectMaterialList: materials,
    clickOptionFrameSDesignID: frameSDesignID,
    clickSDesignID: sDesignID,
    clickOptionID: optionID,
    clickFDesignID: fDesignID,
    option_gic: '',
    option_lableType: 0,
  };
  return call('POST', frameSDesignID ? '/api/GetOption_Frame' : '/api/GetOption', body);
}
