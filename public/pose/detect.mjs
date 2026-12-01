// Finds the body in a photo with Google's MediaPipe pose model, inside this browser or the
// app's hidden web view. The photo never leaves the device: only body points, the outline
// mask and the photo's brightness are handed back to the app, which does the measuring.
import { FilesetResolver, PoseLandmarker } from './vendor/vision_bundle.mjs';

const here = (p) => new URL(p, import.meta.url).href;
let engine = null;

/** Loads the model once (about 10 MB, then cached by the browser). */
export function load() {
  engine ??= (async () => {
    const files = await FilesetResolver.forVisionTasks(here('./vendor/wasm'));
    const make = (delegate) =>
      PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: here('./vendor/pose_landmarker.task'), delegate },
        runningMode: 'IMAGE',
        numPoses: 2,
        outputSegmentationMasks: true,
        minPoseDetectionConfidence: 0.5,
      });
    // The body outline needs the graphics chip in browsers; the CPU path can't produce it.
    return make('GPU');
  })();
  engine.catch(() => {
    engine = null;
  });
  return engine;
}

/** A base64 JPEG (or data URL) in; body points, mask and brightness out. */
export async function detect(src) {
  const model = await load();
  const img = new Image();
  img.src = src.startsWith('data:') ? src : `data:image/jpeg;base64,${src}`;
  await img.decode();
  const res = model.detect(img);
  try {
    const poses = (res.landmarks || []).map((pts) => pts.map((p) => [p.x, p.y, p.visibility ?? 1]));
    const m = res.segmentationMasks?.[0];
    const mask = m ? runs(m.getAsFloat32Array(), m.width, m.height) : null;
    return { width: img.naturalWidth, height: img.naturalHeight, poses, mask, light: brightness(img) };
  } finally {
    for (const m of res.segmentationMasks || []) m.close();
  }
}

/** The person mask as runs per row: [start, end, start, end, ...], end inclusive. */
function runs(f, w, h) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    let start = -1;
    for (let x = 0; x < w; x++) {
      const on = f[y * w + x] > 0.5;
      if (on && start < 0) start = x;
      if (!on && start >= 0) row.push(start, x - 1), (start = -1);
    }
    if (start >= 0) row.push(start, w - 1);
    rows.push(row);
  }
  return { w, h, rows };
}

/** Average brightness 0 to 255, from a small copy of the photo. */
function brightness(img) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return Math.round(sum / (d.length / 4));
}
