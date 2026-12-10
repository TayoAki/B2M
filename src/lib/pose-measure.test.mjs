// The phone's measuring maths, checked on drawn bodies with known sizes: the same cases as
// geometry/test_measure.py for the server version.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromBasics, fromReadings, photoShares } from './body-model.ts';
import { suitSize } from './sizing.ts';
import { checkPhoto, ellipsePerimeter, frameAdvice, frameReport, lidarMetric, measure, personHeightPx, toView, Unusable } from './pose-measure.ts';

// A 180 cm person drawn at 2 px per cm in a 500 x 420 image. Top of head at row 20.
const PX = 2, H = 420, W = 500, TOP = 20;
const cm = (y) => TOP + y * PX;
const FLAT = { version: 't', measurements: Object.fromEntries(['chest', 'waist', 'hips', 'shoulders', 'sleeve', 'neck', 'inseam', 'outseam'].map((k) => [k, { scale: 1, offset: 0 }])) };

function person(width, armsOut = true) {
  const m = Array.from({ length: H }, () => new Uint8Array(W));
  const fill = (y0, y1, x0, x1) => {
    for (let y = Math.trunc(y0); y < Math.trunc(y1); y++) for (let x = Math.trunc(x0); x < Math.trunc(x1); x++) if (y >= 0 && y < H && x >= 0 && x < W) m[y][x] = 1;
  };
  const cx = W / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x - cx) / 16) ** 2 + ((y - cm(12)) / 22) ** 2 <= 1) m[y][x] = 1;
  fill(cm(22), cm(30), cx - 12, cx + 12);
  for (const [y0, y1, k] of [[30, 55, 'chest'], [55, 92, 'waist'], [92, 100, 'hips']]) {
    const half = Math.trunc((width[k] * PX) / 2);
    fill(cm(y0), cm(y1), cx - half, cx + half);
  }
  for (const side of [-1, 1]) {
    const x0 = cx + side * 4 * PX, x1 = cx + side * 18 * PX;
    fill(cm(100), cm(178), Math.min(x0, x1), Math.max(x0, x1));
    fill(cm(170), cm(180), Math.min(x0, x1), Math.max(x0, x1) + 10);
    if (armsOut) {
      const ax = cx + side * (width.chest / 2 + 10) * PX;
      fill(cm(30), cm(105), ax - 8, ax + 8);
      fill(cm(30), cm(36), Math.min(cx, ax), Math.max(cx, ax));
    }
  }
  const rows = m.map((row) => {
    const r = [];
    let s = -1;
    for (let x = 0; x < W; x++) {
      if (row[x] && s < 0) s = x;
      if (!row[x] && s >= 0) {
        r.push(s, x - 1);
        s = -1;
      }
    }
    if (s >= 0) r.push(s, W - 1);
    return r;
  });
  return { w: W, h: H, rows };
}

function landmarks(width, front = true) {
  const cx = W / 2;
  const arm = width.chest / 2 + 10;
  const shHalf = front ? arm * PX : 2;
  const pts = Array.from({ length: 33 }, () => [cx, cm(90)]);
  Object.assign(pts, {
    0: [cx, cm(10)], 7: [cx - 14, cm(10)], 8: [cx + 14, cm(10)], 9: [cx - 5, cm(17)], 10: [cx + 5, cm(17)],
    11: [cx + shHalf, cm(32)], 12: [cx - shHalf, cm(32)], 13: [cx + shHalf, cm(62)], 14: [cx - shHalf, cm(62)],
    15: [cx + shHalf, cm(88)], 16: [cx - shHalf, cm(88)], 23: [cx + 11 * PX, cm(92)], 24: [cx - 11 * PX, cm(92)],
    25: [cx + 11 * PX, cm(135)], 26: [cx - 11 * PX, cm(135)], 27: [cx + 11 * PX, cm(172)], 28: [cx - 11 * PX, cm(172)],
    29: [cx + 11 * PX, cm(179)], 30: [cx - 11 * PX, cm(179)], 31: [cx + 14 * PX, cm(179)], 32: [cx - 14 * PX, cm(179)],
  });
  return pts.map(([x, y]) => [x / W, y / H, 0.99]);
}

const WIDTH = { chest: 34, waist: 30, hips: 36 };
const DEPTH = { chest: 24, waist: 22, hips: 26 };
const det = (lm, mask, light = 140) => ({ width: W, height: H, poses: [lm], mask, light });
const front = () => toView(det(landmarks(WIDTH), person(WIDTH)));
const side = () => toView(det(landmarks(DEPTH, false), person(DEPTH, false)));

test('an ellipse with equal sides is a circle', () => {
  assert.ok(Math.abs(ellipsePerimeter(10, 10) - 2 * Math.PI * 10) < 1e-6);
});

test('the scale comes from the height', () => {
  assert.ok(Math.abs(personHeightPx(front()) - 180 * PX) <= 3);
});

test('the photos are read in cm: widths from the front, depths from the side', () => {
  const r = measure(front(), side(), 180, FLAT).readings;
  for (const k of ['chest', 'waist', 'hips']) {
    assert.ok(Math.abs(r[`${k}W`] - WIDTH[k]) <= 1.2, `${k} width: ${r[`${k}W`]} vs ${WIDTH[k]}`);
    assert.ok(Math.abs(r[`${k}D`] - DEPTH[k]) <= 1.2, `${k} depth: ${r[`${k}D`]} vs ${DEPTH[k]}`);
  }
});

test('girths come from the ANSUR II model, steadied by height and weight', () => {
  // An average man in a T-shirt (ANSUR II mean widths and depths, plus 1 cm for clothes) gives
  // about the survey's mean girths: chest 105.9, waist 94.1, hips 102.0.
  const read = { chestW: 29.9, chestD: 26.4, waistW: 33.6, waistD: 24.8, hipsW: 35.6, hipsD: 25.6, armJoints: 51, shoulderJoints: 33, inseam: 61 };
  const avg = fromReadings(read, 175.6, 85.5);
  assert.ok(Math.abs(avg.chest - 105.9) < 2, `chest ${avg.chest}`);
  assert.ok(Math.abs(avg.waist - 94.1) < 2, `waist ${avg.waist}`);
  assert.ok(Math.abs(avg.hips - 102.0) < 2, `hips ${avg.hips}`);
  // Lengths come from height and weight: short photo joint lengths don't shorten the sleeve.
  assert.deepEqual([avg.sleeve, avg.inseam, avg.shoulders], [fromBasics(175.6, 85.5).sleeve, fromBasics(175.6, 85.5).inseam, fromBasics(175.6, 85.5).shoulders]);
  // A reading that can't be a real body (an arm in the outline) is held near the typical value.
  const basics = fromBasics(175.6, 85.5);
  const wild = fromReadings({ ...read, chestW: 70, chestD: 60 }, 175.6, 85.5);
  assert.ok(wild.chest <= basics.chest * 1.12 + 0.1, `chest held: ${wild.chest} vs ${basics.chest}`);
  // Wider in the photo means a bigger girth.
  const wider = fromReadings({ ...read, chestW: read.chestW + 2 }, 175.6, 85.5);
  assert.ok(wider.chest > avg.chest, 'chest follows the photo');
});

test('a 6\'1", 212 lb man with a 43" chest whose loose shirt reads big gets a 44, not a 46', () => {
  // Real case: the scan's outline read his chest about 2.5 inches big (clothes); height and
  // weight alone say 43.1". The photo's say is limited until tailor checks calibrate it.
  const H = 185.4, W = 96.2;
  const base = fromBasics(H, W);
  // Readings that put the photo's own chest at about 116 cm (45.7").
  const r = { chestW: 33.4, chestD: 30.6, waistW: 35.5, waistD: 27.5, hipsW: 37.5, hipsD: 27.5, armJoints: 52, shoulderJoints: 34, inseam: 65 };
  const m = fromReadings(r, H, W);
  assert.equal(suitSize(m, H, 'regular').jacketLabel, '44L', `chest ${(m.chest / 2.54).toFixed(1)}in`);
  assert.ok(m.chest < base.chest + 3, 'within about an inch of height and weight');
  const s = photoShares();
  assert.ok(s.chest < 0.35 && s.hips < 0.35 && s.waist > s.chest, JSON.stringify(s));
  assert.ok(photoShares(true).chest > s.chest, 'more say once calibrated');
});

test('several frames per pose are combined by their median', () => {
  const one = measure(front(), side(), 180, FLAT, 80);
  const three = measure([front(), front(), front()], [side(), side()], 180, FLAT, 80);
  assert.deepEqual(three.measurements, one.measurements);
  assert.deepEqual(three.frames, { front: 3, side: 2 });
});

test('inseam runs from crotch to ankle; outseam from the trouser waist to the floor', () => {
  const r = measure(front(), side(), 180, FLAT);
  assert.ok(Math.abs(r.readings.inseam - (172 - 100)) <= 2, `inseam read ${r.readings.inseam}`);
  assert.ok(r.lengths.outseam > 95 && r.lengths.outseam < 110, String(r.lengths.outseam));
  assert.ok(!r.observations.some((o) => /inseam is estimated/.test(o)), 'legs were apart');
});

test('calibration is applied, and an uncalibrated scan says so', () => {
  const c = structuredClone(FLAT);
  c.measurements.chest = { scale: 1.1, offset: 2 };
  const plain = measure(front(), side(), 180, FLAT);
  const fitted = measure(front(), side(), 180, c);
  assert.ok(Math.abs(fitted.measurements.chest - (plain.measurements.chest * 1.1 + 2)) <= 0.2);
  assert.equal(plain.calibrated, false);
  assert.equal(measure(front(), side(), 180, { ...FLAT, fitted_on: 12 }).calibrated, true);
});

test('posture keys are always filled with allowed values', () => {
  const p = measure(front(), side(), 180, FLAT).posture;
  assert.ok(['normal', 'sloped', 'square'].includes(p.shoulders));
  assert.ok(['normal', 'forward', 'backward'].includes(p.stance));
  assert.ok(['flat', 'slight', 'prominent'].includes(p.stomach));
  assert.ok(['normal', 'forward'].includes(p.head));
  assert.ok(['normal', 'prominent'].includes(p.seat));
});

const issue = (fn) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof Unusable) return e.issue;
    throw e;
  }
  return null;
};

test('photo checks: arms against the body, feet cut off, dark, two people, wrong pose', () => {
  assert.equal(issue(() => checkPhoto(det(landmarks(WIDTH), person(WIDTH)), 'front')), null);
  assert.equal(issue(() => checkPhoto(det(landmarks(WIDTH), person({ ...WIDTH, chest: 70, waist: 70 })), 'front')), 'arms_too_close');
  const lm = landmarks(WIDTH);
  for (const i of [27, 28, 29, 30, 31, 32]) lm[i][1] = 1.05;
  assert.equal(issue(() => checkPhoto(det(lm, person(WIDTH)), 'front')), 'feet_cut_off');
  assert.equal(issue(() => checkPhoto(det(landmarks(WIDTH), person(WIDTH), 20), 'front')), 'too_dark');
  assert.equal(issue(() => checkPhoto({ ...det(landmarks(WIDTH), person(WIDTH)), poses: [landmarks(WIDTH), landmarks(WIDTH)] }, 'front')), 'more_than_one');
  assert.equal(issue(() => checkPhoto(det(landmarks(WIDTH), person(WIDTH)), 'side')), 'not_side_on');
  assert.equal(issue(() => checkPhoto({ ...det([], null), poses: [] }, 'front')), 'no_person');
});

test('the voice coach: closer, back, left or right, arms, turn, then ok', () => {
  // Points only (no mask), so the coach works from body points as it does on a quick preview.
  const shot = (lm, k = 1, dx = 0) => ({ width: W, height: H, poses: [lm.map(([x, y, v]) => [0.5 + (x - 0.5) * k + dx, 0.5 + (y - 0.5) * k, v])], mask: null, light: 140 });
  const lm = landmarks(WIDTH);
  assert.equal(frameAdvice(shot(lm), 'front', true), 'ok');
  assert.equal(frameAdvice(shot(lm, 0.55), 'front', true), 'closer');
  assert.ok(['back', 'head'].includes(frameAdvice(shot(lm, 1.08), 'front', true)), 'too close: step back');
  assert.equal(frameAdvice(shot(lm, 1.3), 'front', true), 'feet');
  // Standing on the photo's left. Selfie (mirrored): that is their left, so step right.
  assert.equal(frameAdvice(shot(lm, 1, -0.2), 'front', true), 'step_right');
  assert.equal(frameAdvice(shot(lm, 1, -0.2), 'front', false), 'step_left');
  const armsDown = lm.map((p, i) => (i === 15 || i === 16 ? [lm[i === 15 ? 23 : 24][0], p[1], p[2]] : p));
  assert.equal(frameAdvice(shot(armsDown), 'front', true), 'arms');
  assert.equal(frameAdvice(shot(lm), 'side', true), 'turn');
  assert.equal(frameAdvice(shot(landmarks(DEPTH, false)), 'side', true), 'ok');
  assert.equal(frameAdvice({ ...shot(lm), light: 10 }, 'front', true), 'too_dark');
  assert.equal(frameAdvice({ ...shot(lm), poses: [] }, 'front', true), 'no_person');
});

test('the coach does not loop on a hidden ankle or on something above the head', () => {
  const shot = (lm, mask = null) => ({ width: W, height: H, poses: [lm], mask, light: 140 });
  // Side-on, the far ankle is hidden behind the near leg.
  const side = landmarks(DEPTH, false).map((p, i) => (i === 27 || i === 29 || i === 31 ? [p[0], p[1], 0.1] : p));
  assert.equal(frameAdvice(shot(side), 'side', true), 'ok');
  // A lamp or door frame at the very top of the picture, away from the head.
  const lamp = person(WIDTH);
  for (let y = 0; y < 6; y++) lamp.rows[y] = [10, 40];
  const r = frameReport(shot(landmarks(WIDTH), lamp), 'front', true);
  assert.notEqual(r.advice, 'head');
  // How far to move: well too far away asks for two steps, nearly right for a small one.
  const scaled = (k) => shot(landmarks(WIDTH).map(([x, y, v]) => [0.5 + (x - 0.5) * k, 0.5 + (y - 0.5) * k, v]));
  assert.deepEqual([frameReport(scaled(0.45), 'front', true).advice, frameReport(scaled(0.45), 'front', true).steps], ['closer', 2]);
  assert.deepEqual([frameReport(scaled(0.6), 'front', true).advice, frameReport(scaled(0.6), 'front', true).steps], ['closer', 1]);
});

test('the usual jacket size pulls the chest towards it, weighed against how sure the rest is', () => {
  // 5'10", 230 lb: height and weight alone say a 46, but men like him range from 44 to 48.
  const H = 177.8, W = 104.3;
  const none = suitSize(fromBasics(H, W), H, 'regular');
  const says48 = suitSize(fromBasics(H, W, 48), H, 'regular');
  const says44 = suitSize(fromBasics(H, W, 44), H, 'regular');
  assert.equal(none.jacketLabel, '46R');
  assert.equal(says48.jacketLabel, '48R');
  assert.equal(says44.jacketLabel, '44R');
  assert.ok(says48.jacketAlt === '46R' && says44.jacketAlt === '46R', 'still flags the size between');
  // Nyoni: the scan already says 44; saying 44 keeps it there.
  const r = { chestW: 33.4, chestD: 30.6, waistW: 35.5, waistD: 27.5, hipsW: 37.5, hipsD: 27.5, armJoints: 52, shoulderJoints: 34, inseam: 65 };
  assert.equal(suitSize(fromReadings(r, 185.4, 96.2, false, 44), 185.4, 'regular').jacketLabel, '44L');
  // Nonsense sizes are ignored.
  assert.deepEqual(fromBasics(H, W, 7), fromBasics(H, W));
});

test('LiDAR: real distances give real widths, even when the entered height is wrong', () => {
  // The drawn body at 2.5 m from a camera with a 500 px focal length: 0.5 cm per pixel,
  // exactly the drawing's 2 px per cm.
  const depth = new Float32Array(W * H).fill(2.5);
  const conf = new Uint8Array(W * H).fill(2);
  const withDepth = (v) => ({ ...v, metric: lidarMetric(depth, W, H, conf, 500, W, H) });
  // They typed 170 cm; they're really 180.
  const photo = measure(front(), side(), 170, FLAT, 80);
  const lidar = measure(withDepth(front()), withDepth(side()), 170, FLAT, 80);
  assert.equal(photo.method, 'photo');
  assert.equal(lidar.method, 'lidar');
  assert.ok(Math.abs(lidar.readings.chestW - WIDTH.chest) <= 1.2, `lidar chest width ${lidar.readings.chestW}`);
  assert.ok(Math.abs(lidar.readings.waistD - DEPTH.waist) <= 1.2, `lidar waist depth ${lidar.readings.waistD}`);
  assert.ok(photo.readings.chestW < WIDTH.chest - 1, `photo scaled by the wrong height: ${photo.readings.chestW}`);
  assert.ok(Math.abs(lidar.lidarHeight - 180) <= 3, `measured height ${lidar.lidarHeight}`);
  // Low-confidence depth (glass, a dark coat at the edge) isn't trusted: back to the photo scale.
  const unsure = lidarMetric(depth, W, H, new Uint8Array(W * H), 500, W, H);
  assert.equal(unsure.cmPerPx(200, 200, 300), null);
  // LiDAR readings get more say than a photo's.
  assert.ok(photoShares(false, 'lidar').chest > photoShares(false, 'photo').chest);
});
