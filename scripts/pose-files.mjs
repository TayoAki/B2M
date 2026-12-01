// Puts MediaPipe's pose engine in public/pose/vendor/ so the web build serves it from our own
// address: the browser and the app's web view load it from us, never from a third party.
// The model (~9 MB) is downloaded once; the engine files come from node_modules.
// Run automatically by `npm run build:web`.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public/pose/vendor');
const pkg = path.join(root, 'node_modules/@mediapipe/tasks-vision');
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';

fs.mkdirSync(path.join(out, 'wasm'), { recursive: true });
// MediaPipe reports usage to Google (odml.pa.googleapis.com) with no setting to turn it off.
// Nothing about the photo goes in it, but our promise is that the scan talks to no one, so the
// address is removed; the logger then fails once, quietly, and stops. If a new MediaPipe
// version moves it, stop the build so someone looks.
const TELEMETRY = 'https://odml.pa.googleapis.com/v1/log';
const bundle = fs.readFileSync(path.join(pkg, 'vision_bundle.mjs'), 'utf8');
if (!bundle.includes(TELEMETRY)) throw new Error('MediaPipe changed its usage logging; check vision_bundle.mjs for calls to Google before shipping');
fs.writeFileSync(path.join(out, 'vision_bundle.mjs'), bundle.replaceAll(TELEMETRY, 'about:blank'));
if (/https:\/\/[a-z.-]*(googleapis|google-analytics|googletagmanager)\./.test(fs.readFileSync(path.join(out, 'vision_bundle.mjs'), 'utf8'))) throw new Error('vision_bundle.mjs still calls Google');
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) fs.copyFileSync(path.join(pkg, 'wasm', f), path.join(out, 'wasm', f));

const model = path.join(out, 'pose_landmarker.task');
if (!fs.existsSync(model) || fs.statSync(model).size < 1e6) {
  const res = await fetch(MODEL);
  if (!res.ok) throw new Error(`pose model download failed: ${res.status}`);
  fs.writeFileSync(model, Buffer.from(await res.arrayBuffer()));
}
console.log('pose engine ready in public/pose/vendor');
