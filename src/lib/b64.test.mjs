import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { b64ToBytes, b64ToFloat32 } from './b64.ts';

test('depth maps from the iPhone decode exactly: bytes and Float32 metres', () => {
  const bytes = Uint8Array.from([0, 1, 2, 250, 255, 128, 7]);
  assert.deepEqual([...b64ToBytes(Buffer.from(bytes).toString('base64'))], [...bytes]);
  const depth = Float32Array.from([2.5, 0.31, 5.999, 1.2345]);
  const back = b64ToFloat32(Buffer.from(depth.buffer).toString('base64'));
  assert.deepEqual([...back], [...depth]);
});
