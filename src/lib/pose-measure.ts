// Body measurements from a front and a side photo, worked out on the phone.
//
// A line-for-line port of geometry/measure.py (the server version), so both give the same
// numbers and the same tailor calibration (geometry/calibration.json) applies to both.
// MediaPipe (public/pose/detect.mjs) supplies 33 body points and a person mask per photo;
// everything here is plain maths on those, with no photo involved.
//
// The photos give the body's width (front) and depth (side) at the chest, waist and hips, and
// joint-to-joint lengths, scaled by the person's height. body-model.ts turns those into tape
// measurements with formulas fitted on the ANSUR II survey (they replaced treating the body
// as an ellipse, which was off by up to 20 cm). Several frames per pose are combined by their
// median.
//
// Posture and the trouser outseam are additions the server never measured; their thresholds
// are starting values from tailoring norms, to be adjusted once tailor checks come in.

import { fromReadings, type Readings } from './body-model.ts';
import type { Measurements, Posture } from './types';

// MediaPipe pose landmark indices.
const NOSE = 0, L_EAR = 7, R_EAR = 8;
const L_SH = 11, R_SH = 12, L_EL = 13, R_EL = 14, L_WR = 15, R_WR = 16;
const L_HIP = 23, R_HIP = 24, L_ANK = 27, R_ANK = 28;
const L_HEEL = 29, R_HEEL = 30, L_FOOT = 31, R_FOOT = 32;

export const KEYS = ['chest', 'waist', 'hips', 'shoulders', 'sleeve', 'neck', 'inseam'] as const;

/** What detect.mjs hands back for one photo. Points are fractions of the photo's size. */
export type Detection = {
  width: number;
  height: number;
  poses: [number, number, number][][];
  mask: { w: number; h: number; rows: number[][] } | null;
  light: number;
};

export type Issue =
  | 'no_person' | 'more_than_one' | 'too_dark' | 'arms_too_close' | 'too_far'
  | 'feet_cut_off' | 'head_cut_off' | 'not_facing' | 'not_side_on';

export class Unusable extends Error {
  issue: Issue;
  constructor(issue: Issue) {
    super(issue);
    this.issue = issue;
  }
}

type Pt = [number, number];
type Mask = { data: Uint8Array; w: number; h: number };
export type View = { pts: Pt[]; vis: number[]; inframe: boolean[]; mask: Mask; width: number; height: number; metric?: Metric };

/**
 * Real size from a LiDAR depth map: centimetres per pixel across a row of the photo, from the
 * measured distance to the body there. Null where the depth can't be trusted.
 */
export type Metric = { cmPerPx: (y: number, x0: number, x1: number) => number | null };

/**
 * A Metric from a LiDAR frame. `depth` is metres per depth pixel (dw × dh, upright like the
 * photo), `confidence` 0-2 per depth pixel, `fx` the camera's focal length in the photo's
 * pixels, imgW × imgH the photo's size. A row's distance is the median depth of the body's
 * pixels on it (medium or high confidence, 0.3 to 6 m), so the floor or wall behind doesn't count.
 */
export function lidarMetric(depth: Float32Array, dw: number, dh: number, confidence: Uint8Array | null, fx: number, imgW: number, imgH: number): Metric {
  return {
    cmPerPx(y, x0, x1) {
      const yd = Math.min(dh - 1, Math.max(0, Math.round((y * dh) / imgH)));
      const a = Math.max(0, Math.floor((Math.min(x0, x1) * dw) / imgW));
      const b = Math.min(dw - 1, Math.ceil((Math.max(x0, x1) * dw) / imgW));
      const zs: number[] = [];
      // The middle half of the body's run: its edges mix with the background behind.
      const q = Math.floor((b - a) / 4);
      for (let x = a + q; x <= b - q; x++) {
        const z = depth[yd * dw + x];
        const c = confidence ? confidence[yd * dw + x] : 2;
        if (c >= 1 && z > 0.3 && z < 6) zs.push(z);
      }
      if (zs.length < 2) return null;
      return (percentile(zs, 50) * 100) / fx;
    },
  };
}

export type Calibration = { version?: string; fitted_on?: number; measurements: Record<string, { scale: number; offset: number }> };

// ---------- small numeric helpers, matching numpy ----------

/** Python's round(): halves go to the even neighbour. */
function pyRound(x: number) {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const mean = (...ys: number[]) => ys.reduce((s, y) => s + y, 0) / ys.length;

function linspace(a: number, b: number, n: number) {
  if (n === 1) return [a];
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

/** numpy.percentile with linear interpolation. */
export function percentile(xs: number[], q: number) {
  const s = [...xs].sort((a, b) => a - b);
  const i = (q / 100) * (s.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

// ---------- the mask ----------

/** Rebuilds the mask from its row runs and keeps only the biggest blob (the person). */
export function maskFromRuns(m: NonNullable<Detection['mask']>): Mask {
  const data = new Uint8Array(m.w * m.h);
  m.rows.forEach((row, y) => {
    for (let i = 0; i + 1 < row.length; i += 2) data.fill(1, y * m.w + row[i], y * m.w + row[i + 1] + 1);
  });
  return { data: largestComponent(data, m.w, m.h), w: m.w, h: m.h };
}

/** Like OpenCV's connectedComponentsWithStats (8-connected), keeping the largest. */
function largestComponent(bin: Uint8Array, w: number, h: number): Uint8Array {
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let next = 0, best = 0, bestSize = 0;
  for (let start = 0; start < bin.length; start++) {
    if (!bin[start] || label[start]) continue;
    next += 1;
    let size = 0, top = 0;
    stack[top++] = start;
    label[start] = next;
    while (top) {
      const p = stack[--top];
      size += 1;
      const x = p % w, y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (bin[q] && !label[q]) {
            label[q] = next;
            stack[top++] = q;
          }
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      best = next;
    }
  }
  if (next <= 1) return bin;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = label[i] === best ? 1 : 0;
  return out;
}

const on = (m: Mask, x: number, y: number) => m.data[y * m.w + x] === 1;

export function toView(d: Detection, pose = 0): View {
  if (!d.mask || !d.poses[pose]) throw new Unusable('no_person');
  const mask = maskFromRuns(d.mask);
  const { w, h } = mask;
  const lm = d.poses[pose];
  return {
    pts: lm.map(([x, y]) => [x * w, y * h] as Pt),
    vis: lm.map(([, , v]) => v || 0),
    inframe: lm.map(([x, y]) => x >= -0.01 && x <= 1.01 && y >= -0.01 && y <= 1.005),
    mask,
    width: w,
    height: h,
  };
}

/** Width in pixels of the solid run of person pixels on row y that contains x = cx. */
function runWidth(m: Mask, y: number, cx: number, clip?: [number, number] | null) {
  const row = pyRound(clamp(y, 0, m.h - 1));
  let x = pyRound(clamp(cx, 0, m.w - 1));
  if (!on(m, x, row)) {
    let bestX = -1, bestD = Infinity;
    for (let i = 0; i < m.w; i++) {
      if (on(m, i, row) && Math.abs(i - x) < bestD) {
        bestD = Math.abs(i - x);
        bestX = i;
      }
    }
    if (bestX < 0) return 0;
    x = bestX;
  }
  let left = x, right = x;
  while (left > 0 && on(m, left - 1, row)) left--;
  while (right < m.w - 1 && on(m, right + 1, row)) right++;
  let l = left, r = right;
  if (clip) {
    l = Math.max(left, clip[0]);
    r = Math.min(right, clip[1]);
  }
  return Math.max(0, r - l + 1);
}

function runEdges(m: Mask, y: number, cx: number): [number, number] | null {
  const row = pyRound(clamp(y, 0, m.h - 1));
  const x = pyRound(clamp(cx, 0, m.w - 1));
  if (!on(m, x, row)) return null;
  let left = x, right = x;
  while (left > 0 && on(m, left - 1, row)) left--;
  while (right < m.w - 1 && on(m, right + 1, row)) right++;
  return [left, right];
}

const band = (m: Mask, y0: number, y1: number, cx: number, clip?: [number, number] | null, steps = 24) =>
  linspace(y0, y1, steps).map((y) => runWidth(m, y, cx, clip));

type Arms = (y: number) => [number, number];

/** Torso widths between y0 and y1 on rows where neither arm touches the body. */
function torsoBand(m: Mask, y0: number, y1: number, cx: number, arms: Arms, minClear = 0.3, steps = 24) {
  const widths: number[] = [];
  for (const y of linspace(y0, y1, steps)) {
    const e = runEdges(m, y, cx);
    if (!e) continue;
    const [ax0, ax1] = arms(y);
    if (e[0] > ax0 && e[1] < ax1) widths.push(e[1] - e[0] + 1);
  }
  if (widths.length < Math.max(3, minClear * steps)) throw new Unusable('arms_too_close');
  return widths;
}

/** Torso widths on the first rows below y0 where the arms come clear of the chest. */
function firstClearRows(m: Mask, y0: number, y1: number, cx: number, arms: Arms, want = 5, steps = 60) {
  const widths: number[] = [];
  for (const y of linspace(y0, y1, steps)) {
    const e = runEdges(m, y, cx);
    if (!e) continue;
    const [ax0, ax1] = arms(y);
    if (e[0] > ax0 && e[1] < ax1) {
      widths.push(e[1] - e[0] + 1);
      if (widths.length === want) break;
    }
  }
  if (widths.length < 3) throw new Unusable('arms_too_close');
  return widths;
}

/** x of each arm's centre line at a row, from shoulder, elbow and wrist points. */
function armLines(P: Pt[]): Arms {
  const sides = [[P[L_SH], P[L_EL], P[L_WR]], [P[R_SH], P[R_EL], P[R_WR]]].sort((a, b) => a[0][0] - b[0][0]);
  const xAt = ([[sx, sy], [ex, ey], [wx, wy]]: Pt[], y: number) => {
    if (y <= ey) {
      const t = ey === sy ? 0 : (y - sy) / (ey - sy);
      return sx + t * (ex - sx);
    }
    const t = wy === ey ? 0 : (y - ey) / (wy - ey);
    return ex + t * (wx - ex);
  };
  return (y) => [xAt(sides[0], y), xAt(sides[1], y)];
}

/** Ramanujan's approximation for an ellipse with semi-axes a and b. */
export const ellipsePerimeter = (a: number, b: number) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));

// ---------- checks ----------

export function personHeightPx(v: View) {
  let top = -1, bottom = -1;
  for (let y = 0; y < v.mask.h; y++) {
    const rowOn = v.mask.data.subarray(y * v.mask.w, (y + 1) * v.mask.w).some((b) => b === 1);
    if (rowOn) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (top < 0) throw new Unusable('no_person');
  const heel = Math.max(...[L_HEEL, R_HEEL, L_FOOT, R_FOOT].map((i) => v.pts[i][1]));
  // The mask can run into a shadow on the floor; never trust it far below the heels.
  bottom = Math.min(bottom, heel + 0.012 * (heel - top));
  return bottom - top;
}

export function checkFrame(v: View, pose: 'front' | 'side') {
  const need = [NOSE, L_SH, R_SH, L_HIP, R_HIP, L_ANK, R_ANK, L_HEEL, R_HEEL];
  if (![L_HEEL, R_HEEL, L_ANK, R_ANK, L_FOOT, R_FOOT].every((i) => v.inframe[i])) throw new Unusable('feet_cut_off');
  const topRows = Math.max(1, Math.floor(v.height / 200));
  if (v.mask.data.subarray(0, topRows * v.mask.w).some((b) => b === 1) || !v.inframe[NOSE]) throw new Unusable('head_cut_off');
  if (pose === 'front' && Math.min(...need.map((i) => v.vis[i])) < 0.5) throw new Unusable('not_facing');
  const bodyH = personHeightPx(v);
  if (bodyH < 0.45 * v.height) throw new Unusable('too_far');
  const span = Math.abs(v.pts[L_SH][0] - v.pts[R_SH][0]);
  if (pose === 'front' && span < 0.12 * bodyH) throw new Unusable('not_facing');
  if (pose === 'side' && span > 0.12 * bodyH) throw new Unusable('not_side_on');
}

function frontTorso(v: View) {
  const P = v.pts;
  const shY = mean(P[L_SH][1], P[R_SH][1]);
  const hipY = mean(P[L_HIP][1], P[R_HIP][1]);
  const cx = mean(P[L_SH][0], P[R_SH][0], P[L_HIP][0], P[R_HIP][0]);
  return { shY, T: hipY - shY, cx, arms: armLines(P) };
}

/** Chest and waist widths in pixels. Throws arms_too_close if the arms hide the torso. */
export function frontWidths(v: View): [number, number] {
  const { shY, T, cx, arms } = frontTorso(v);
  const chest = Math.max(...firstClearRows(v.mask, shY + 0.22 * T, shY + 0.55 * T, cx, arms));
  const waist = percentile(torsoBand(v.mask, shY + 0.6 * T, shY + 0.86 * T, cx, arms), 10);
  return [chest, waist];
}

// Below this average brightness (0-255) the outline gets unreliable.
const DARK = 50;

/**
 * Is this photo usable? The same test the server ran, plus lighting and a second person,
 * which the server left to the AI. Throws Unusable with the reason.
 */
export function checkPhoto(d: Detection, pose: 'front' | 'side'): View {
  if (!d.poses.length || !d.mask) throw new Unusable('no_person');
  if (d.poses.length > 1 && mean(...d.poses[1].map((p) => p[2])) > 0.6) throw new Unusable('more_than_one');
  if (d.light < DARK) throw new Unusable('too_dark');
  const v = toView(d);
  checkFrame(v, pose);
  if (pose === 'front') frontWidths(v);
  return v;
}

// ---------- posture ----------

// Starting thresholds from tailoring norms; adjust from tailor checks.
export const POSTURE_RULES = {
  /** Shoulder slope in degrees, from beside the neck to the shoulder tip (front photo). */
  slopedAbove: 24,
  squareBelow: 12,
  /** Body lean in degrees from ankle to shoulder (side photo), positive = forward. */
  forwardAbove: 3.5,
  backwardBelow: -2.5,
  /** Waist depth minus chest depth, cm (side photo). */
  stomachSlight: 0,
  stomachProminent: 4,
  /** Ear ahead of the shoulder, cm (side photo). */
  headForward: 6,
  /** Seat behind the back of the waist, cm (side photo). */
  seatProminent: 9,
};

/** Top edge of the body in column x, walking up from row y while the mask stays on. */
function topEdge(m: Mask, x: number, y: number) {
  let xi = pyRound(clamp(x, 0, m.w - 1));
  let yi = pyRound(clamp(y, 0, m.h - 1));
  if (!on(m, xi, yi)) return null;
  while (yi > 0 && on(m, xi, yi - 1)) yi--;
  return yi;
}

/** Shoulder slope in degrees from the front photo's outline, or null if it can't be read. */
function shoulderSlope(v: View): number | null {
  const P = v.pts;
  const { shY, cx } = frontTorso(v);
  const angles: number[] = [];
  for (const i of [L_SH, R_SH]) {
    const dx = P[i][0] - cx;
    const xIn = cx + 0.5 * dx;
    const xOut = cx + 0.95 * dx;
    const yIn = topEdge(v.mask, xIn, shY);
    const yOut = topEdge(v.mask, xOut, shY);
    if (yIn == null || yOut == null) continue;
    angles.push((Math.atan2(yOut - yIn, Math.abs(xOut - xIn)) * 180) / Math.PI);
  }
  return angles.length ? mean(...angles) : null;
}

// ---------- measuring ----------

export type DeviceScan = {
  measurements: Measurements;
  /** Before the tailor-day calibration: what scripts/calibrate.mjs fits against the tape. */
  uncalibrated: Measurements;
  /** What the photos measured, in cm (medians over the frames). */
  readings: Readings;
  lengths: { outseam: number };
  posture: Posture;
  observations: string[];
  confidence: 'low' | 'medium' | 'high';
  calibration: string;
  calibrated: boolean;
  frames: { front: number; side: number };
  /** How sizes were read: LiDAR depth (real distances) or the photo scaled by height. */
  method: 'lidar' | 'photo';
  /** The person's height as LiDAR measured it, to compare with what they entered. */
  lidarHeight: number | null;
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const median = (xs: number[]) => percentile(xs, 50);

type FrontRead = {
  /** Height measured by LiDAR (top of the head to the floor), when there's depth. */
  lidarHeight: number | null;
  chestW: number;
  waistW: number;
  hipsW: number;
  armJoints: number;
  shoulderJoints: number;
  inseam: number | null;
  outseam: number;
  slope: number | null;
  vis: number;
};

/** Widths and lengths from one front photo, in cm. */
function readFront(v: View, heightCm: number): FrontRead {
  checkFrame(v, 'front');
  const scale = heightCm / personHeightPx(v);
  const P = v.pts;
  const shY = mean(P[L_SH][1], P[R_SH][1]);
  const hipY = mean(P[L_HIP][1], P[R_HIP][1]);
  const T = hipY - shY;
  const cx = mean(P[L_SH][0], P[R_SH][0], P[L_HIP][0], P[R_HIP][0]);
  // Hands hang beside the hips; keep them out of the hip width.
  const hand = 0.022 * personHeightPx(v);
  const wr = [P[L_WR][0], P[R_WR][0]].sort((a, b) => a - b);
  const hipClip: [number, number] = [wr[0] + hand, wr[1] - hand];
  const [chestW, waistW] = frontWidths(v);
  const hipsW = percentile(band(v.mask, shY + 0.92 * T, shY + 1.18 * T, cx, hipClip), 90);
  // With LiDAR: each width in cm from the real distance to the body at that height. Without:
  // the person's height in the photo sets one scale for everything.
  const at = (y: number, w: number) => v.metric?.cmPerPx(y, cx - w / 2, cx + w / 2) ?? scale;
  const chestS = at(shY + 0.35 * T, chestW);

  const dist = (a: number, b: number) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
  const armJoints = mean(dist(L_SH, L_EL) + dist(L_EL, L_WR), dist(R_SH, R_EL) + dist(R_EL, R_WR)) * chestS;
  const shoulderJoints = Math.abs(P[L_SH][0] - P[R_SH][0]) * chestS;

  // Crotch: walk down the centre line from the hips until it leaves the body.
  const midX = mean(P[L_HIP][0], P[R_HIP][0]);
  const ankY = mean(P[L_ANK][1], P[R_ANK][1]);
  let crotchY: number | null = null;
  for (let y = hipY; y < ankY; y += 1) {
    if (!on(v.mask, pyRound(midX), Math.trunc(y))) {
      crotchY = y;
      break;
    }
  }
  // Trouser outseam: from where trousers sit (a quarter-torso above the hip joints) to the floor.
  const floorY = topOfMask(v.mask) + personHeightPx(v);
  const hipS = at(shY + 1.05 * T, hipsW);
  return {
    lidarHeight: v.metric ? personHeightPx(v) * hipS : null,
    chestW: chestW * chestS,
    waistW: waistW * at(shY + 0.73 * T, waistW),
    hipsW: hipsW * hipS,
    armJoints,
    shoulderJoints,
    inseam: crotchY == null ? null : (ankY - crotchY) * scale,
    outseam: (floorY - (hipY - 0.25 * T)) * scale,
    slope: shoulderSlope(v),
    vis: Math.min(...[L_SH, R_SH, L_HIP, R_HIP, L_ANK, R_ANK].map((i) => v.vis[i])),
  };
}

type SideRead = { chestD: number; waistD: number; hipsD: number; lean: number; headAhead: number; seatOut: number };

/** Depths and posture from one side photo, in cm. */
function readSide(v: View, heightCm: number): SideRead {
  checkFrame(v, 'side');
  const scale = heightCm / personHeightPx(v);
  const Q = v.pts;
  const shY = mean(Q[L_SH][1], Q[R_SH][1]);
  const hipY = mean(Q[L_HIP][1], Q[R_HIP][1]);
  const T = hipY - shY;
  const cx = mean(Q[L_SH][0], Q[R_SH][0], Q[L_HIP][0], Q[R_HIP][0]);
  const chestD = percentile(band(v.mask, shY + 0.22 * T, shY + 0.36 * T, cx), 50);
  const waistD = percentile(band(v.mask, shY + 0.6 * T, shY + 0.86 * T, cx), 10);
  const hipsD = percentile(band(v.mask, shY + 0.92 * T, shY + 1.18 * T, cx), 90);
  const at = (y: number, w: number) => v.metric?.cmPerPx(y, cx - w / 2, cx + w / 2) ?? scale;

  const ear = v.vis[L_EAR] >= v.vis[R_EAR] ? Q[L_EAR] : Q[R_EAR];
  const ahead = Math.sign(Q[NOSE][0] - ear[0]) || 1; // which way they face in the photo
  const sh: Pt = [mean(Q[L_SH][0], Q[R_SH][0]), shY];
  const ank: Pt = [mean(Q[L_ANK][0], Q[R_ANK][0]), mean(Q[L_ANK][1], Q[R_ANK][1])];
  const lean = (Math.atan2((sh[0] - ank[0]) * ahead, ank[1] - sh[1]) * 180) / Math.PI;
  const rear = (y: number) => {
    const e = runEdges(v.mask, y, cx);
    return e ? (ahead > 0 ? e[0] : e[1]) : null;
  };
  const waistRear = rear(shY + 0.75 * T);
  const seatRear = rear(shY + 1.05 * T);
  return {
    chestD: chestD * at(shY + 0.29 * T, chestD),
    waistD: waistD * at(shY + 0.73 * T, waistD),
    hipsD: hipsD * at(shY + 1.05 * T, hipsD),
    lean,
    headAhead: (ear[0] - sh[0]) * ahead * scale,
    seatOut: waistRear != null && seatRear != null ? (waistRear - seatRear) * ahead * scale : 0,
  };
}

/**
 * Measurements from one or more front photos and one or more side photos of the same person.
 * Each photo is read in cm, the readings are combined by their median (so one blurred frame
 * doesn't move the result), and the ANSUR II model turns them into girths and lengths. The
 * tailor-day calibration, once fitted, is applied last.
 */
export function measure(front: View | View[], side: View | View[], heightCm: number, calib: Calibration, weightKg?: number, usualJacket?: number | null): DeviceScan {
  const fronts = (Array.isArray(front) ? front : [front]).map((v) => readFront(v, heightCm));
  const sides = (Array.isArray(side) ? side : [side]).map((v) => readSide(v, heightCm));
  const fm = (k: keyof FrontRead) => median(fronts.map((f) => f[k] as number));
  const sm = (k: keyof SideRead) => median(sides.map((s) => s[k]));
  const insFrames = fronts.map((f) => f.inseam).filter((x): x is number => x != null);
  const legsApart = insFrames.length * 2 > fronts.length;
  const slopes = fronts.map((f) => f.slope).filter((x): x is number => x != null);

  const readings: Readings = {
    chestW: fm('chestW'),
    chestD: sm('chestD'),
    waistW: fm('waistW'),
    waistD: sm('waistD'),
    hipsW: fm('hipsW'),
    hipsD: sm('hipsD'),
    armJoints: fm('armJoints'),
    shoulderJoints: fm('shoulderJoints'),
    inseam: legsApart ? median(insFrames) : null,
  };
  // Weight isn't known (older callers): use a typical weight for the height, so the model
  // leans on the photos.
  const weight = weightKg ?? 22.5 * (heightCm / 100) ** 2;
  // LiDAR only when every frame had trusted depth.
  const lidar = [...(Array.isArray(front) ? front : [front]), ...(Array.isArray(side) ? side : [side])].every((v) => !!v.metric);
  const raw = fromReadings(readings, heightCm, weight, (calib.fitted_on ?? 0) > 0, usualJacket, lidar ? 'lidar' : 'photo');
  const heights = fronts.map((f) => f.lidarHeight).filter((x): x is number => x != null);
  const out = {} as Measurements;
  for (const k of KEYS) {
    const c = calib.measurements[k] ?? { scale: 1, offset: 0 };
    out[k] = r1(raw[k] * c.scale + c.offset);
  }
  const oc = calib.measurements.outseam ?? { scale: 1, offset: -1.5 };
  const outseam = r1(fm('outseam') * oc.scale + oc.offset);

  const R = POSTURE_RULES;
  const slope = slopes.length ? median(slopes) : null;
  const lean = sm('lean');
  const headAhead = sm('headAhead');
  const belly = readings.waistD - readings.chestD;
  const seatOut = sm('seatOut');
  const posture: Posture = {
    shoulders: slope == null ? 'normal' : slope > R.slopedAbove ? 'sloped' : slope < R.squareBelow ? 'square' : 'normal',
    stance: lean > R.forwardAbove ? 'forward' : lean < R.backwardBelow ? 'backward' : 'normal',
    stomach: belly > R.stomachProminent ? 'prominent' : belly > R.stomachSlight ? 'slight' : 'flat',
    head: headAhead > R.headForward ? 'forward' : 'normal',
    seat: seatOut > R.seatProminent ? 'prominent' : 'normal',
  };

  const vis = fm('vis');
  const many = fronts.length > 1 && sides.length > 1;
  const confidence: DeviceScan['confidence'] = vis > 0.8 && legsApart && many ? 'high' : vis > 0.6 ? 'medium' : 'low';

  return {
    measurements: out,
    uncalibrated: raw,
    readings: Object.fromEntries(Object.entries(readings).map(([k, v]) => [k, v == null ? null : r1(v)])) as Readings,
    lengths: { outseam },
    posture,
    observations: notes(posture, legsApart),
    confidence,
    calibration: calib.version ?? 'default',
    calibrated: (calib.fitted_on ?? 0) > 0,
    frames: { front: fronts.length, side: sides.length },
    method: lidar ? 'lidar' : 'photo',
    lidarHeight: heights.length ? r1(median(heights)) : null,
  };
}

function topOfMask(m: Mask) {
  for (let y = 0; y < m.h; y++) if (m.data.subarray(y * m.w, (y + 1) * m.w).some((b) => b === 1)) return y;
  return 0;
}

/** Short notes for the tailor, from what the scan read. */
function notes(p: Posture, legsApart: boolean) {
  const out: string[] = [];
  if (p.shoulders === 'sloped') out.push('Shoulders look sloped; the jacket may need a sloping-shoulder adjustment.');
  if (p.shoulders === 'square') out.push('Shoulders look square.');
  if (p.stance === 'forward') out.push('Stands leaning slightly forward.');
  if (p.stance === 'backward') out.push('Stands leaning slightly back.');
  if (p.head === 'forward') out.push('Head sits forward of the shoulders.');
  if (p.stomach === 'prominent') out.push('Fuller stomach; allow room at the front of the jacket.');
  if (p.seat === 'prominent') out.push('Fuller seat; allow room in the trouser seat.');
  if (!legsApart) out.push('Feet were close together, so the inseam is estimated.');
  return out;
}

// ---------- live framing advice ----------

export type Advice =
  | 'no_person' | 'more_than_one' | 'too_dark' | 'closer' | 'back' | 'feet' | 'head'
  | 'step_left' | 'step_right' | 'arms' | 'face' | 'turn' | 'ok';

/**
 * How much of the photo's height the body should fill. Wide on purpose: one step can change
 * it by a fifth, and a narrow band made people overshoot back and forth. The measuring itself
 * only needs the body to fill 45% of the photo (checkFrame).
 */
export const FILL = { min: 0.55, max: 0.93, target: 0.76 };

export type FrameReport = {
  advice: Advice;
  /** Share of the photo's height the body fills, 0-1, or null if no body was found. */
  fill: number | null;
  /** How far to move for 'closer' and 'back': a small step, one step or two. */
  steps: 0 | 1 | 2;
};

/** Top of the person: the first mask row with person pixels near the head, else from the face. */
function headTop(d: Detection, P: [number, number, number][]) {
  const nose = P[NOSE];
  const fallback = nose[1] - 0.6 * Math.abs(nose[1] - mean(P[L_SH][1], P[R_SH][1]));
  if (!d.mask) return fallback;
  // Only look in the columns around the head, so a door frame or lamp at the top of the
  // picture isn't taken for the person's head.
  const half = Math.max(0.06, Math.abs(P[L_SH][0] - P[R_SH][0]) * 0.6);
  const x0 = (nose[0] - half) * d.mask.w;
  const x1 = (nose[0] + half) * d.mask.w;
  const limit = Math.max(0, nose[1]) * d.mask.h;
  for (let y = 0; y < Math.min(d.mask.h, limit); y++) {
    const row = d.mask.rows[y];
    for (let i = 0; i + 1 < row.length; i += 2) if (row[i + 1] >= x0 && row[i] <= x1) return y / d.mask.h;
  }
  return fallback;
}

/** Does the person's own outline run into the bottom edge of the picture? */
function touchesBottom(d: Detection, P: [number, number, number][]) {
  if (!d.mask) return false;
  const xs = [L_HEEL, R_HEEL, L_FOOT, R_FOOT].map((i) => P[i][0]);
  const x0 = (Math.min(...xs) - 0.05) * d.mask.w;
  const x1 = (Math.max(...xs) + 0.05) * d.mask.w;
  const row = d.mask.rows[d.mask.h - 1] || [];
  for (let i = 0; i + 1 < row.length; i += 2) if (row[i + 1] >= x0 && row[i] <= x1) return true;
  return false;
}

const MEASURE_ISSUE: Partial<Record<Issue, Advice>> = {
  arms_too_close: 'arms',
  too_far: 'closer',
  feet_cut_off: 'feet',
  head_cut_off: 'head',
  not_facing: 'face',
  not_side_on: 'turn',
  no_person: 'no_person',
  more_than_one: 'more_than_one',
  too_dark: 'too_dark',
};

/**
 * What the person should do next, from a quick low-resolution preview shot. When it says
 * 'ok' it has also run the full photo check (checkPhoto) on the same preview, so the real
 * photo taken a moment later passes too. `mirrored`: the photo is mirrored like a selfie
 * (front camera), so the person's left is on the photo's left.
 */
export function frameReport(d: Detection, pose: 'front' | 'side', mirrored: boolean): FrameReport {
  const r = (advice: Advice, fill: number | null = null, steps: 0 | 1 | 2 = 0): FrameReport => ({ advice, fill, steps });
  if (!d.poses.length) return r('no_person');
  if (d.poses.length > 1 && mean(...d.poses[1].map((p) => p[2])) > 0.6) return r('more_than_one');
  if (d.light < DARK) return r('too_dark');
  const P = d.poses[0];
  const x = (i: number) => P[i][0];
  const y = (i: number) => P[i][1];
  const feetY = Math.max(y(L_HEEL), y(R_HEEL), y(L_FOOT), y(R_FOOT));
  const topY = headTop(d, P);
  const fill = Math.max(0, Math.min(1.2, feetY - topY));
  // Side-on, one leg hides the other, so one clearly seen ankle is enough.
  const ankleSeen = pose === 'side' ? Math.max(P[L_ANK][2], P[R_ANK][2]) : Math.min(P[L_ANK][2], P[R_ANK][2]);
  // One step at about 2.5 m changes your size in the picture by about a quarter. Aim for
  // halfway between the edge of the good zone and its middle.
  const stepsFor = (ratio: number): 0 | 1 | 2 => (ratio > 1.45 ? 2 : ratio > 1.15 ? 1 : 0);
  const backBy = fill / ((FILL.max + FILL.target) / 2);
  const closerBy = (FILL.min + FILL.target) / 2 / Math.max(fill, 0.05);
  if (feetY > 0.995 || touchesBottom(d, P) || (ankleSeen < 0.15 && feetY > 0.9)) return r('feet', fill, stepsFor(backBy));
  if (topY < 0.012 || y(NOSE) < 0) return r('head', fill, stepsFor(backBy));
  if (fill > FILL.max) return r('back', fill, stepsFor(backBy));
  if (fill < FILL.min) return r('closer', fill, stepsFor(closerBy));
  const cx = mean(x(L_SH), x(R_SH), x(L_HIP), x(R_HIP));
  if (cx < 0.33 || cx > 0.67) {
    // Mirrored: someone too far to the photo's left is too far to their own left.
    const onTheirLeft = mirrored ? cx < 0.5 : cx > 0.5;
    return r(onTheirLeft ? 'step_right' : 'step_left', fill);
  }
  const span = Math.abs(x(L_SH) - x(R_SH));
  if (pose === 'front') {
    if (span < 0.12 * fill) return r('face', fill);
    // Arms held out like an A: each wrist clearly outside the hip on its side.
    const gap = (wr: number, hip: number, other: number) => Math.sign(x(hip) - x(other)) * (x(wr) - x(hip));
    if (gap(L_WR, L_HIP, R_HIP) < 0.03 * fill || gap(R_WR, R_HIP, L_HIP) < 0.03 * fill) return r('arms', fill);
  } else if (span > 0.12 * fill) {
    return r('turn', fill);
  }
  // Same test the real photo gets, so "Perfect" is rarely followed by a retake. One exception:
  // in a small preview frame the gap between an arm and the waist can blur shut in the outline,
  // so the arms are judged by the body points above; the full-size photo checks the outline.
  if (d.mask) {
    try {
      checkPhoto(d, pose);
    } catch (e) {
      if (!(e instanceof Unusable)) throw e;
      if (e.issue !== 'arms_too_close') return r(MEASURE_ISSUE[e.issue] ?? 'no_person', fill);
    }
  }
  return r('ok', fill);
}

export const frameAdvice = (d: Detection, pose: 'front' | 'side', mirrored: boolean): Advice => frameReport(d, pose, mirrored).advice;
