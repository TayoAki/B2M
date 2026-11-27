// A suit built from code, in centimetres. y = 0 is the jacket hem; the body faces +z.
// No 3D asset files: every part is generated from the design, so it always matches the spec.
import * as THREE from 'three';
import type { SuitDesign } from '../../lib/types';

type Key = { y: number; cx?: number; cz?: number; a: number; b: number };

const lerp = (p: number, q: number, t: number) => p + (q - p) * t;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Value of a keyed profile at height y (keys sorted by descending y). */
function at(keys: Key[], y: number): Required<Key> {
  const full = (k: Key) => ({ cx: 0, cz: 0, ...k });
  if (y >= keys[0].y) return full(keys[0]);
  for (let i = 0; i < keys.length - 1; i++) {
    const p = full(keys[i]);
    const q = full(keys[i + 1]);
    if (y <= p.y && y >= q.y) {
      const t = ease((p.y - y) / (p.y - q.y));
      return { y, cx: lerp(p.cx, q.cx, t), cz: lerp(p.cz, q.cz, t), a: lerp(p.a, q.a, t), b: lerp(p.b, q.b, t) };
    }
  }
  return full(keys[keys.length - 1]);
}

/** A skin stretched over elliptical rings. `n` > 2 squares the cross-section off. */
function skin(keys: Key[], n = 2, seg = 48, step = 1.5) {
  const top = keys[0].y;
  const bottom = keys[keys.length - 1].y;
  const rows = Math.ceil((top - bottom) / step);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const k = at(keys, top - ((top - bottom) * r) / rows);
    for (let s = 0; s <= seg; s++) {
      const t = (s / seg) * Math.PI * 2;
      const c = Math.cos(t);
      const sn = Math.sin(t);
      const x = k.a * Math.sign(c) * Math.abs(c) ** (2 / n);
      const z = k.b * Math.sign(sn) * Math.abs(sn) ** (2 / n);
      pos.push(k.cx + x, k.y, k.cz + z);
      uv.push((s / seg) * 130, k.y);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let s = 0; s < seg; s++) {
      const p = r * (seg + 1) + s;
      idx.push(p, p + 1, p + seg + 1, p + 1, p + seg + 2, p + seg + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const TORSO_N = 2.6;
const TORSO: Key[] = [
  { y: 76, a: 6.4, b: 6.4 },
  { y: 73, a: 9.5, b: 8.5 },
  { y: 69, a: 22.5, b: 10.5 },
  { y: 62, a: 25, b: 13.2 },
  { y: 48, a: 25.5, b: 15 },
  { y: 30, a: 22.3, b: 13.6 },
  { y: 14, a: 24.3, b: 15 },
  { y: 0, a: 25.3, b: 15.6 },
];

/** How far forward the jacket front sits at (x, y). */
function frontZ(x: number, y: number) {
  const k = at(TORSO, y);
  const f = Math.min(0.999, Math.abs(x / k.a));
  return k.b * (1 - f ** TORSO_N) ** (1 / TORSO_N);
}

type Pt = [number, number];
// Flat-pattern coordinates (the same ones the 2D drawing uses) to centimetres.
const P = (u: number, v: number): Pt => [(u - 100) * 0.5, (190 - v) * 0.47];

function inside(pt: Pt, poly: Pt[]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Lay a flat pattern piece onto the curved jacket front, `lift` cm proud of the cloth. */
function onFront(poly: Pt[], lift: number, cell = 0.5) {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const nx = Math.ceil((Math.max(...xs) - x0) / cell);
  const ny = Math.ceil((Math.max(...ys) - y0) / cell);
  const pos: number[] = [];
  const uv: number[] = [];
  const corner = (i: number, j: number) => {
    const x = x0 + i * cell;
    const y = y0 + j * cell;
    pos.push(x, y, frontZ(x, y) + lift);
    uv.push(x, y);
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      if (!inside([x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell], poly)) continue;
      corner(i, j); corner(i + 1, j); corner(i + 1, j + 1);
      corner(i, j); corner(i + 1, j + 1); corner(i, j + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const curve = (p0: Pt, c: Pt, p1: Pt, n = 12): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [
      (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0],
      (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1],
    ] as Pt;
  });

function shade(hex: string, amt: number) {
  const col = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  return col.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
}

/** Woven cloth: a little thread noise, a twill diagonal, and the stripe or check. */
function clothTexture(d: SuitDesign) {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const base = new THREE.Color(d.color);
  const line = shade(d.color, 0.26);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const stripe =
        (d.pattern === 'pinstripe' && x % 32 < 2) ||
        (d.pattern === 'windowpane' && (x < 1 || y < 1));
      const col = stripe ? line : base;
      const grain = (rand() - 0.5) * 0.07 + ((x + y) % 4 === 0 ? 0.025 : 0);
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, (col.r + grain) * 255));
      data[i + 1] = Math.max(0, Math.min(255, (col.g + grain) * 255));
      data[i + 2] = Math.max(0, Math.min(255, (col.b + grain) * 255));
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  // One tile of texture covers this many centimetres of cloth.
  const tile = d.pattern === 'windowpane' ? 4.5 : d.pattern === 'pinstripe' ? 3.2 : 2.4;
  tex.repeat.set(1 / tile, 1 / tile);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const BUTTON = { dark: '#2A2420', light: '#D9CDB8', brass: '#B08D3C' };

export function buildSuit(d: SuitDesign) {
  const group = new THREE.Group();
  const tex = clothTexture(d);
  const soft = d.cloth === 'flannel' ? 1 : d.cloth === 'linen' ? 0.95 : 0.82;
  const cloth = new THREE.MeshPhysicalMaterial({ map: tex, roughness: soft, sheen: 0.5, sheenRoughness: 0.7, sheenColor: shade(d.color, 0.25), side: THREE.DoubleSide });
  const facing = cloth.clone();
  facing.color = new THREE.Color(1.35, 1.35, 1.35);
  const trim = new THREE.MeshStandardMaterial({ color: shade(d.color, -0.1), roughness: 0.9, side: THREE.DoubleSide });
  const shirt = new THREE.MeshStandardMaterial({ color: '#F4F2EE', roughness: 0.75, side: THREE.DoubleSide });
  const tie = new THREE.MeshStandardMaterial({ color: '#1B1E28', roughness: 0.6, side: THREE.DoubleSide });
  const form = new THREE.MeshStandardMaterial({ color: '#D8D0C2', roughness: 0.8 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    group.add(mesh);
    return mesh;
  };

  // Jacket body and sleeves.
  add(skin(TORSO, TORSO_N, 96, 0.5), cloth);
  for (const side of [-1, 1]) {
    add(
      skin(
        [
          { y: 68.6, cx: side * 21, a: 1.5, b: 3 },
          { y: 61, cx: side * 26.3, a: 8, b: 9 },
          { y: 36, cx: side * 29.5, cz: 0.5, a: 6.7, b: 7.2 },
          { y: 3, cx: side * 31, cz: 3, a: 5.4, b: 5.8 },
        ],
        2,
        32,
      ),
      cloth,
    );
    add(skin([{ y: 3.4, cx: side * 31, cz: 3, a: 5, b: 5.4 }, { y: 1.4, cx: side * 31, cz: 3.1, a: 4.9, b: 5.3 }], 2, 24, 1), shirt);
  }

  // Trousers.
  const knee = d.leg === 'slim' ? 8.2 : d.leg === 'tapered' ? 9.2 : 10.2;
  const ankle = d.leg === 'slim' ? 6.8 : d.leg === 'tapered' ? 7.9 : 9.8;
  for (const side of [-1, 1]) {
    add(
      skin(
        [
          { y: 8, cx: side * 10.5, a: 11.8, b: 13 },
          { y: -8, cx: side * 10.8, a: 11, b: 12 },
          { y: -45, cx: side * 11, a: knee, b: knee + 0.6 },
          { y: -84, cx: side * 11.5, a: ankle, b: ankle + 0.5 },
        ],
        2.2,
        32,
      ),
      cloth,
    );
    if (d.hem === 'cuffed') {
      add(skin([{ y: -79.5, cx: side * 11.5, a: ankle + 0.55, b: ankle + 1.05 }, { y: -84.2, cx: side * 11.5, a: ankle + 0.55, b: ankle + 1.05 }], 2.2, 32, 1), facing);
    }
    const shoe = add(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: '#2B1F19', roughness: 0.35 }));
    shoe.scale.set(5.6, 3.6, 13.5);
    shoe.position.set(side * 11.5, -86.5, 5);
  }

  // Dress form neck and shirt collar.
  add(skin([{ y: 85, a: 5.6, b: 5.8 }, { y: 74, a: 6, b: 6.2 }], 2, 32, 2), form);
  const cap = add(new THREE.SphereGeometry(1, 24, 12), form);
  cap.scale.set(5.6, 1.4, 5.8);
  cap.position.y = 85;
  add(skin([{ y: 79.5, a: 6.5, b: 6.7 }, { y: 75, a: 7.6, b: 7.4 }], 2, 32, 1), shirt);

  // Everything on the jacket front, cut from the same flat pattern as the 2D drawing.
  const dbl = d.closure === 'double';
  const top = dbl ? 122 : d.closure === 'three' ? 104 : d.closure === 'one' ? 128 : 116;
  const vx = dbl ? 112 : 100;
  add(onFront([P(86, 24), P(vx, top), P(114, 24)], 0.9), shirt);
  if (d.vest) add(onFront([P(90, 56), P(vx, top), P(110, 56), P(100, 72)], 1.15), trim);
  add(onFront([P(97, 34), P(103, 34), P(104.5, d.vest ? 70 : top - 14), P(100, d.vest ? 76 : top - 7), P(95.5, d.vest ? 70 : top - 14)], 1.45), tie);

  const lapel = (side: 1 | -1): Pt[] => {
    const m = (u: number, v: number) => P(side === 1 ? u : 200 - u, v);
    const tip = P(vx, top);
    const neck = m(88, 26);
    if (d.lapel === 'notch') return [neck, m(69, 60), m(79, 63), m(75, 72), tip];
    if (d.lapel === 'peak') return [neck, m(72, 56), m(61, 47), m(72, 73), tip];
    return [...curve(neck, m(60, 66), tip), ...curve(tip, m(86, 70), neck).slice(1, -1)];
  };
  add(onFront(lapel(1), 1.9), facing);
  add(onFront(lapel(-1), 1.9), facing);

  // Front edge where the two halves of the jacket overlap.
  const hemX = dbl ? 116 : 102;
  add(onFront([P(vx - 0.5, top), P(vx + 0.5, top), P(hemX + 0.5, 190), P(hemX - 0.5, 190)], 0.5), trim);

  const button = (u: number, v: number) => {
    const [x, y] = P(u, v);
    const b = add(new THREE.CylinderGeometry(1.05, 1.05, 0.35, 20), new THREE.MeshStandardMaterial({ color: BUTTON[d.buttons], roughness: d.buttons === 'brass' ? 0.3 : 0.5, metalness: d.buttons === 'brass' ? 0.8 : 0 }));
    b.rotation.x = Math.PI / 2;
    b.position.set(x, y, frontZ(x, y) + 0.75);
  };
  if (dbl) [130, 148, 166].forEach((v) => { button(88, v); button(112, v); });
  else (d.closure === 'one' ? [132] : d.closure === 'three' ? [108, 124, 140] : [120, 138]).forEach((v) => button(102, v));

  add(onFront([P(118, 83), P(134, 81), P(134, 82.6), P(118, 84.6)], 0.3), trim);
  for (const u of [58, 120]) {
    if (d.pockets === 'flap') add(onFront([P(u, 152), P(u + 24, 152), P(u + 24, 160), P(u, 160)], 0.5), facing);
    if (d.pockets === 'jetted') add(onFront([P(u, 153), P(u + 24, 153), P(u + 24, 154.8), P(u, 154.8)], 0.3), trim);
    if (d.pockets === 'patch') add(onFront([P(u, 150), P(u + 25, 150), P(u + 25, 174), P(u + 21, 177), P(u + 4, 177), P(u, 174)], 0.5), facing);
  }

  // Soft contact shadow.
  const shadow = add(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.13 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(34, 20, 1);
  shadow.position.set(0, -89.9, 2);

  const dispose = () => {
    tex.dispose();
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
  };
  return { group, dispose };
}

export function buildStage() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#FFFFFF', '#9A9184', 2.2));
  const key = new THREE.DirectionalLight('#FFF6E8', 3.2);
  key.position.set(-120, 180, 260);
  scene.add(key);
  const fill = new THREE.DirectionalLight('#DDE6F2', 0.9);
  fill.position.set(200, 40, 120);
  scene.add(fill);
  const camera = new THREE.PerspectiveCamera(26, 1, 10, 2000);
  camera.position.set(0, 4, 440);
  camera.lookAt(0, -3, 0);
  return { scene, camera };
}
