// Tailor checks: a tailor tape-measures a customer straight after a scan and the app sends
// both sets of numbers here. Each record is one JSON line in a file on a Railway volume.
// Records hold measurements, height, weight and fit only: no photos, names or contact details.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { KEYS, LIMITS } from './measure.mjs';

const FILE = process.env.CALIBRATION_FILE || '/data/calibration.jsonl';
const TAILOR_CODE = process.env.TAILOR_CODE || '';
const EXPORT_TOKEN = process.env.CALIBRATION_TOKEN || '';

const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export const tailorCodeOk = (code) => !!TAILOR_CODE && same(code, TAILOR_CODE);
export const exportTokenOk = (header) => !!EXPORT_TOKEN && same(header, `Bearer ${EXPORT_TOKEN}`);

function measurements(m, required) {
  if (m == null && !required) return null;
  if (!m || typeof m !== 'object') throw new Error('bad');
  const out = {};
  for (const k of KEYS) {
    const v = m[k];
    if (v == null && !required) continue;
    const n = Number(v);
    const [lo, hi] = LIMITS[k];
    if (!Number.isFinite(n) || n < lo * 0.8 || n > hi * 1.2) throw new Error('bad');
    out[k] = Math.round(n * 10) / 10;
  }
  return out;
}

/** Checks and normalises a tailor-check record. Throws on anything unexpected. */
/** The photo readings (cm) saved with a scan: numbers only, known names only. */
const READING_KEYS = ['chestW', 'chestD', 'waistW', 'waistD', 'hipsW', 'hipsD', 'armJoints', 'shoulderJoints', 'inseam'];
function readings(r) {
  if (!r || typeof r !== 'object') return null;
  const out = {};
  for (const k of READING_KEYS) {
    const v = Number(r[k]);
    out[k] = r[k] != null && Number.isFinite(v) && v > 0 && v < 250 ? Math.round(v * 10) / 10 : null;
  }
  return out;
}

export function cleanRecord(b) {
  const tape = measurements(b?.tape, false);
  if (!tape || Object.keys(tape).length < 3) throw new Error('bad');
  const heightCm = Number(b.heightCm);
  const weightKg = Number(b.weightKg);
  if (!(heightCm >= 120 && heightCm <= 230) || !(weightKg >= 35 && weightKg <= 250)) throw new Error('bad');
  if (!['slim', 'regular', 'relaxed'].includes(b.fit)) throw new Error('bad');
  if (b.consent !== true) throw new Error('bad');
  const jacket = b.bestJacket == null || b.bestJacket === '' ? null : String(b.bestJacket).toUpperCase();
  if (jacket && !/^\d{2}(S|R|L|XL)$/.test(jacket)) throw new Error('bad');
  const trouser = b.bestTrouserWaist == null || b.bestTrouserWaist === '' ? null : Number(b.bestTrouserWaist);
  if (trouser != null && !(Number.isInteger(trouser) && trouser >= 24 && trouser <= 60)) throw new Error('bad');
  const geo = b.raw?.geometry;
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    heightCm,
    weightKg,
    fit: b.fit,
    method: ['ai', 'geometry', 'combined', 'lidar'].includes(b.method) ? b.method : 'ai',
    shown: measurements(b.shown, true),
    ai: measurements(b.raw?.ai, true),
    geometry: geo ? { measurements: measurements(geo.measurements, true), uncalibrated: measurements(geo.uncalibrated, true), calibration: String(geo.calibration ?? '').slice(0, 60), readings: readings(geo.readings) } : null,
    config: String(b.raw?.config ?? '').slice(0, 60),
    tape,
    bestJacket: jacket,
    bestTrouserWaist: trouser,
  };
}

export function saveRecord(record) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.appendFileSync(FILE, JSON.stringify(record) + '\n');
}

export function readRecords() {
  try {
    return fs.readFileSync(FILE, 'utf8');
  } catch {
    return '';
  }
}
