// Base64 to bytes, for the LiDAR depth maps. Plain JS so it works in every engine.
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const T = new Uint8Array(256).fill(255);
for (let i = 0; i < A.length; i++) T[A.charCodeAt(i)] = i;

export function b64ToBytes(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i + 1 < clean.length; i += 4) {
    const a = T[clean.charCodeAt(i)], b = T[clean.charCodeAt(i + 1)];
    const c = i + 2 < clean.length ? T[clean.charCodeAt(i + 2)] : 0;
    const d = i + 3 < clean.length ? T[clean.charCodeAt(i + 3)] : 0;
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length && i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (o < out.length && i + 3 < clean.length) out[o++] = n & 255;
  }
  return out;
}

/** Little-endian Float32 values from base64. */
export function b64ToFloat32(s: string): Float32Array {
  const bytes = b64ToBytes(s);
  return new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));
}
