// Fits the scan to tailor tape measurements and reports its real accuracy.
//
//   CALIBRATION_URL=https://<api domain> CALIBRATION_TOKEN=... node scripts/calibrate.mjs
//   node scripts/calibrate.mjs --file calibration.jsonl            # from a downloaded export
//   ... --write                                                     # also update the config files
//
// For each measurement it compares, on people the fit never saw (leave-one-out):
//   shown     what the app showed
//   ai        the AI model, with a fitted offset
//   geometry  the geometry service, with a fitted scale and offset
//   mix       the best weighting of the two
// With --write it saves geometry/calibration.json and server/scan-config.json, changing a
// measurement only when it has at least MIN_RECORDS tailor checks behind it.
import fs from 'node:fs';
import { suitSize } from '../src/lib/sizing.ts';

const KEYS = ['chest', 'waist', 'hips', 'shoulders', 'sleeve', 'neck', 'inseam'];
const MIN_RECORDS = 8;
const CLOSE_CM = 2.5;
const args = process.argv.slice(2);
const write = args.includes('--write');
const fileArg = args.includes('--file') ? args[args.indexOf('--file') + 1] : null;

async function load() {
  if (fileArg) return fs.readFileSync(fileArg, 'utf8');
  const url = process.env.CALIBRATION_URL;
  const token = process.env.CALIBRATION_TOKEN;
  if (!url || !token) throw new Error('Set CALIBRATION_URL and CALIBRATION_TOKEN, or pass --file');
  const res = await fetch(`${url.replace(/\/$/, '')}/v1/calibration/export`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`export failed: ${res.status}`);
  return res.text();
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const mae = (e) => mean(e.map(Math.abs));

/** Least-squares t = scale * x + offset; offset only when there are few points. */
function fit(xs, ts) {
  if (xs.length >= 10) {
    const mx = mean(xs), mt = mean(ts);
    const vx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    if (vx > 1e-6) {
      const scale = xs.reduce((s, x, i) => s + (x - mx) * (ts[i] - mt), 0) / vx;
      // Guard against wild slopes from a small or narrow sample.
      if (scale > 0.7 && scale < 1.4) return { scale, offset: mt - scale * mx };
    }
  }
  return { scale: 1, offset: mean(ts.map((t, i) => t - xs[i])) };
}

const offsetOnly = (xs, ts) => ({ scale: 1, offset: mean(ts.map((t, i) => t - xs[i])) });

/** Predictions for each point from a fit made without it. */
function leaveOneOut(xs, ts, fitter) {
  return xs.map((x, i) => {
    const f = fitter(xs.filter((_, j) => j !== i), ts.filter((_, j) => j !== i));
    return f.scale * x + f.offset;
  });
}

function summary(pred, ts) {
  const err = pred.map((p, i) => p - ts[i]);
  return { mae: mae(err), bias: mean(err), within: err.filter((e) => Math.abs(e) <= CLOSE_CM).length / err.length };
}

const fmt = (s) => (s ? `${s.mae.toFixed(1).padStart(5)} cm  ${(s.bias >= 0 ? '+' : '') + s.bias.toFixed(1)}  ${Math.round(s.within * 100)}%` : '   n/a');

const records = (await load()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
console.log(`\n${records.length} tailor checks\n`);
console.log('measurement   n   method     avg error  bias  within 1"');

const geoCalib = JSON.parse(fs.readFileSync(new URL('../geometry/calibration.json', import.meta.url)));
const scanConfig = JSON.parse(fs.readFileSync(new URL('../server/scan-config.json', import.meta.url)));
scanConfig.aiOffset ??= Object.fromEntries(KEYS.map((k) => [k, 0]));
const chosen = {};

for (const k of KEYS) {
  // Since December 2026 scans are measured on the phone and have no AI reading.
  const rows = records.filter((r) => r.tape?.[k] != null && (r.ai?.[k] != null || r.geometry?.uncalibrated?.[k] != null));
  const aiRows = rows.filter((r) => r.ai?.[k] != null);
  const geoRows = rows.filter((r) => r.geometry?.uncalibrated?.[k] != null);
  const ts = rows.map((r) => r.tape[k]);
  if (rows.length < 3) {
    console.log(`${k.padEnd(12)} ${String(rows.length).padStart(2)}   not enough tailor checks yet`);
    continue;
  }
  const shown = summary(rows.map((r) => r.shown[k]), ts);
  const aiX = aiRows.map((r) => r.ai[k]);
  const aiT = aiRows.map((r) => r.tape[k]);
  const ai = aiRows.length >= 3 ? summary(leaveOneOut(aiX, aiT, offsetOnly), aiT) : null;
  let geo = null, mix = null, best = { w: 0 };
  if (geoRows.length >= 3) {
    const gt = geoRows.map((r) => r.tape[k]);
    const gX = geoRows.map((r) => r.geometry.uncalibrated[k]);
    const gPred = leaveOneOut(gX, gt, fit);
    geo = summary(gPred, gt);
    const both = geoRows.every((r) => r.ai?.[k] != null);
    const aiG = both ? leaveOneOut(geoRows.map((r) => r.ai[k]), gt, offsetOnly) : gPred;
    for (let w = both ? 0 : 1; w <= 1.0001; w += 0.1) {
      const s = summary(gPred.map((g, i) => w * g + (1 - w) * aiG[i]), gt);
      if (!mix || s.mae < mix.mae) (mix = s), (best = { w: Math.round(w * 10) / 10 });
    }
    best.geoFit = fit(gX, gt);
  }
  best.aiOffset = aiRows.length ? offsetOnly(aiX, aiT).offset : 0;
  best.n = Math.min(rows.length, geoRows.length || rows.length);
  chosen[k] = best;
  console.log(`${k.padEnd(12)} ${String(rows.length).padStart(2)}   shown      ${fmt(shown)}`);
  console.log(`${''.padEnd(17)}ai         ${fmt(ai)}`);
  console.log(`${''.padEnd(17)}geometry   ${fmt(geo)}`);
  console.log(`${''.padEnd(17)}mix ${String(best.w).padEnd(5)}  ${fmt(mix)}${best.n < MIN_RECORDS ? '   (needs ' + MIN_RECORDS + ' checks before it is used)' : ''}`);
}

// Jacket size: does the size the app showed match the one the tailor found fits best?
const sized = records.filter((r) => r.bestJacket && r.shown);
if (sized.length) {
  const hits = sized.filter((r) => suitSize(r.shown, r.heightCm, r.fit).jacketLabel === r.bestJacket).length;
  const near = sized.filter((r) => Math.abs(suitSize(r.shown, r.heightCm, r.fit).jacketChest - Number(r.bestJacket.slice(0, 2))) <= 2).length;
  console.log(`\nJacket size: exactly right ${hits}/${sized.length} (${Math.round((100 * hits) / sized.length)}%), within one size ${near}/${sized.length}`);
}
const trousers = records.filter((r) => r.bestTrouserWaist && r.shown);
if (trousers.length) {
  const hits = trousers.filter((r) => Math.abs(suitSize(r.shown, r.heightCm, r.fit).trouserWaist - r.bestTrouserWaist) <= 1).length;
  console.log(`Trouser waist within 1": ${hits}/${trousers.length} (${Math.round((100 * hits) / trousers.length)}%)`);
}

if (!write) {
  console.log('\nNothing changed. Re-run with --write to apply the fits that have enough checks.\n');
  process.exit(0);
}

let changed = 0;
for (const [k, b] of Object.entries(chosen)) {
  if (b.n < MIN_RECORDS) continue;
  changed += 1;
  if (b.geoFit) geoCalib.measurements[k] = { scale: Math.round(b.geoFit.scale * 1000) / 1000, offset: Math.round(b.geoFit.offset * 10) / 10 };
  scanConfig.geometryWeight[k] = b.geoFit ? b.w : 0;
  scanConfig.aiOffset[k] = Math.round(b.aiOffset * 10) / 10;
}
if (!changed) {
  console.log(`\nNo measurement has ${MIN_RECORDS} tailor checks yet, so nothing was changed.\n`);
  process.exit(0);
}
const version = `calibrated-${new Date().toISOString().slice(0, 10)}-n${records.length}`;
geoCalib.version = version;
geoCalib.fitted_on = records.length;
scanConfig.version = version;
fs.writeFileSync(new URL('../geometry/calibration.json', import.meta.url), JSON.stringify(geoCalib, null, 2) + '\n');
fs.writeFileSync(new URL('../server/scan-config.json', import.meta.url), JSON.stringify(scanConfig, null, 2) + '\n');
console.log(`\nUpdated ${changed} measurements (${version}). Commit and push both files to deploy.\n`);
