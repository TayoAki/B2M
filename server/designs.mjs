// Design sheets for bespoke appointments: what the customer designed in the app (AI photo,
// every choice, their sizes), kept on the volume and shown to staff at an unguessable link.
// No body photos: the picture is the AI render of the suit.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DIR = () => process.env.DESIGNS_DIR || path.join(path.dirname(process.env.STATE_FILE || '/data/app-state.json'), 'designs');
const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const MAX_PHOTO = 2.5 * 1024 * 1024;

const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

/** Keeps only plain text in the expected shape. */
export function cleanSheet(input) {
  if (!input || typeof input !== 'object') return null;
  const title = text(input.title, 80);
  const spec = (Array.isArray(input.spec) ? input.spec : []).slice(0, 8).map((g) => ({
    group: text(g?.group, 30),
    lines: (Array.isArray(g?.lines) ? g.lines : []).slice(0, 10).map((l) => text(l, 80)).filter(Boolean),
  })).filter((g) => g.group && g.lines.length);
  const sizes = (Array.isArray(input.sizes) ? input.sizes : []).slice(0, 8).map((l) => text(l, 80)).filter(Boolean);
  const measurements = (Array.isArray(input.measurements) ? input.measurements : []).slice(0, 20)
    .filter((m) => Array.isArray(m) && m.length === 2).map(([k, v]) => [text(k, 40), text(v, 40)]);
  if (!title || !spec.length) return null;
  const fabricId = /^\d{1,8}$/.test(String(input.fabricId ?? '')) ? String(input.fabricId) : null;
  return { title, spec, sizes, measurements, fabricId };
}

/** Saves a sheet and its photo (base64 JPEG, optional). Returns its token. */
export function saveSheet(sheet, photoB64, meta = {}) {
  const token = crypto.randomBytes(24).toString('base64url');
  fs.mkdirSync(DIR(), { recursive: true });
  let photo = false;
  if (typeof photoB64 === 'string' && photoB64.length) {
    const buf = Buffer.from(photoB64.replace(/^data:image\/\w+;base64,/, ''), 'base64');
    // JPEG or PNG only, by their first bytes.
    const ok = buf.length < MAX_PHOTO && ((buf[0] === 0xff && buf[1] === 0xd8) || (buf[0] === 0x89 && buf[1] === 0x50));
    if (ok) {
      fs.writeFileSync(path.join(DIR(), `${token}.img`), buf);
      photo = buf[0] === 0xff ? 'image/jpeg' : 'image/png';
    }
  }
  fs.writeFileSync(path.join(DIR(), `${token}.json`), JSON.stringify({ ...sheet, photo, ...meta, createdAt: new Date().toISOString() }));
  return token;
}

export function readSheet(token) {
  if (!TOKEN.test(token || '')) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR(), `${token}.json`), 'utf8'));
  } catch {
    return null;
  }
}

export function readPhoto(token) {
  if (!TOKEN.test(token || '')) return null;
  try {
    return fs.readFileSync(path.join(DIR(), `${token}.img`));
  } catch {
    return null;
  }
}

export function removeSheet(token) {
  if (!TOKEN.test(token || '')) return;
  for (const ext of ['json', 'img']) fs.rmSync(path.join(DIR(), `${token}.${ext}`), { force: true });
}

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** The page staff open from the booking in Square. */
export function sheetPage(token, sheet) {
  const img = sheet.photo
    ? `<img src="/v1/designs/photo?t=${esc(token)}" alt="AI photo of the design">`
    : sheet.fabricId
      ? `<img src="/v1/catalog/image?f=photos/${esc(sheet.fabricId)}.jpg" alt="The fabric made up as a suit"><img src="/v1/catalog/image?f=swatches/${esc(sheet.fabricId)}.jpg" alt="Fabric swatch" style="margin-top:12px;width:120px">`
      : '';
  const groups = sheet.spec.map((g) => `<section><h2>${esc(g.group)}</h2><ul>${g.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>`).join('');
  const p = sheet.price;
  const money = (c) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const price = p
    ? `<section><h2>Price and delivery</h2><table><tr><td>Custom suit</td><td>${money(p.subtotal)}</td></tr><tr><td>${esc(p.shippingLabel)}${p.fulfilment?.zip ? ` (ZIP ${esc(p.fulfilment.zip)})` : ''}</td><td>${p.shipping ? money(p.shipping) : 'Free'}</td></tr><tr><td>${esc(p.taxLabel)}</td><td>${money(p.tax)}</td></tr><tr><td><b>Total</b></td><td><b>${money(p.total)}</b></td></tr></table><p class="note">The deposit counts towards the total.</p></section>`
    : '';
  const sizes = sheet.sizes.length ? `<section><h2>Sizes from the app</h2><ul>${sheet.sizes.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>` : '';
  const meas = sheet.measurements.length
    ? `<section><h2>Body measurements (${esc(sheet.source || 'from the app')})</h2><table>${sheet.measurements.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table><p class="note">Confirm with a tape at the appointment.</p></section>`
    : '';
  const who = [sheet.customer, sheet.when, sheet.store].filter(Boolean).map(esc).join(' · ');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(sheet.title)} · Nyoni Couture design</title>
<style>body{margin:0;background:#F4F0E8;color:#0B0B0C;font:16px/1.5 -apple-system,system-ui,sans-serif}header{background:#0B0B0C;color:#F4F0E8;padding:20px 24px}h1{font:400 30px/1.2 Georgia,serif;margin:0}header p{margin:6px 0 0;opacity:.75;font-size:14px}main{max-width:880px;margin:0 auto;padding:24px;display:grid;gap:24px;grid-template-columns:minmax(0,1fr)}@media(min-width:760px){main{grid-template-columns:320px minmax(0,1fr)}main.one{grid-template-columns:minmax(0,640px);justify-content:center}}img{width:100%;border-radius:12px;background:#ECE6DA}section{background:#fff;border-radius:12px;padding:16px 20px;margin-bottom:12px}h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#806431;margin:0 0 8px}ul{margin:0;padding-left:18px}table{border-collapse:collapse;width:100%}td{padding:5px 0;border-top:1px solid #E7E1D6}td+td{text-align:right;font-weight:600}.note{font-size:13px;color:#62605C;margin:8px 0 0}@media print{header{background:none;color:#000}}</style>
<header><h1>${esc(sheet.title)}</h1><p>${who || 'Designed in the Nyoni Couture app'}</p></header>
<main${img ? '' : ' class="one"'}>${img ? `<div>${img}</div>` : ''}<div>${groups}${price}${sizes}${meas}</div></main></html>`;
}
