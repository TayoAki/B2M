// Runs MediaPipe's pose model on this device. On the web it runs in the page; in the app it
// runs in a hidden web view, because the model ships for browsers. Either way the photo is
// handed over inside the phone and only body points and an outline come back.
import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { PoseHost } from './pose-host';
import { config } from '../lib/config';
import type { Detection } from '../lib/pose-measure';

type Engine = { load(): Promise<unknown>; detect(src: string): Promise<Detection> };

// ---- web: import the engine module straight into the page ----
let webEngine: Promise<Engine> | null = null;
function loadWeb() {
  // A runtime import of a file the bundler must not touch.
  const importer = new Function('u', 'return import(u)') as (u: string) => Promise<Engine>;
  webEngine ??= importer(new URL(`${config.poseUrl}detect.mjs`, window.location.href).href);
  webEngine.catch(() => {
    webEngine = null;
  });
  return webEngine;
}

// ---- app: talk to the hidden web view ----
type Waiting = { resolve: (d: Detection) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };
/** Shared with the hidden web view in pose-host.native.tsx. */
export const bridge = {
  waiting: new Map<number, Waiting>(),
  send: null as ((js: string) => void) | null,
  ready: 'loading' as 'loading' | 'ready' | 'failed',
  readyWaiters: [] as (() => void)[],
};
let nextId = 1;

function whenReady(ms: number) {
  if (bridge.ready !== 'loading') return Promise.resolve();
  return new Promise<void>((res) => {
    const t = setTimeout(res, ms);
    bridge.readyWaiters.push(() => (clearTimeout(t), res()));
  });
}

/** Body points and outline for one photo (base64 JPEG). Rejects if the engine can't run here. */
export async function detectOnDevice(base64: string): Promise<Detection> {
  if (Platform.OS === 'web') return (await loadWeb()).detect(base64);
  await whenReady(45_000);
  if (bridge.ready !== 'ready' || !bridge.send) throw new Error('pose engine unavailable');
  const id = nextId++;
  return new Promise<Detection>((resolve, reject) => {
    const timer = setTimeout(() => {
      bridge.waiting.delete(id);
      reject(new Error('pose engine timed out'));
    }, 30_000);
    bridge.waiting.set(id, { resolve, reject, timer });
    bridge.send!(`window.nyoniPose && window.nyoniPose.run(${id}, ${JSON.stringify(base64)}); true;`);
  });
}

/** Mount on the camera screen: starts loading the model while the phone is being propped up. */
export function PoseEngine() {
  useEffect(() => {
    if (Platform.OS === 'web') loadWeb().then((e) => e.load()).catch(() => {});
  }, []);
  if (Platform.OS === 'web') return null;
  return <PoseHost />;
}

