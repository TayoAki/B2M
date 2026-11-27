import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

/** How far the phone leans back from vertical, and twists sideways, in degrees. */
export type Tilt = { lean: number; roll: number };

export type Level = {
  /** null while we find out whether the phone has a motion sensor. */
  available: boolean | null;
  tilt: Tilt | null;
  /** Upright enough to take a straight photo. */
  upright: boolean;
  /** Upright and not moving, i.e. propped against something. */
  settled: boolean;
};

const MAX_LEAN = 25;
const MAX_ROLL = 10;
const STILL = 2.5;
const deg = (r: number) => (r * 180) / Math.PI;

export const isUpright = (t: Tilt | null) => !!t && t.lean <= MAX_LEAN && t.roll <= MAX_ROLL;

/** Mobile Safari only shares motion after the person taps something. Call this from a tap. */
export async function requestLevelPermission() {
  try {
    if (Platform.OS === 'web') {
      const D = (globalThis as any).DeviceOrientationEvent;
      if (D && typeof D.requestPermission === 'function') await D.requestPermission();
    } else {
      await Accelerometer.requestPermissionsAsync();
    }
  } catch {}
}

function subscribe(onTilt: (t: Tilt) => void, onUnavailable: () => void) {
  if (Platform.OS === 'web') {
    const w = globalThis as any;
    if (typeof w.DeviceOrientationEvent === 'undefined' || !w.addEventListener) {
      onUnavailable();
      return () => {};
    }
    let seen = false;
    const handler = (e: { beta: number | null; gamma: number | null }) => {
      if (e.beta == null || e.gamma == null) return;
      seen = true;
      onTilt({ lean: Math.abs(90 - e.beta), roll: Math.abs(e.gamma) });
    };
    w.addEventListener('deviceorientation', handler);
    // Desktops have the event type but never fire it.
    const t = setTimeout(() => !seen && onUnavailable(), 1500);
    return () => {
      clearTimeout(t);
      w.removeEventListener('deviceorientation', handler);
    };
  }
  let sub: { remove: () => void } | null = null;
  let live = true;
  Accelerometer.isAvailableAsync()
    .then((ok) => {
      if (!live) return;
      if (!ok) return onUnavailable();
      Accelerometer.setUpdateInterval(100);
      sub = Accelerometer.addListener(({ x, y, z }) => {
        const up = Math.abs(y) || 1e-6;
        onTilt({ lean: deg(Math.atan2(Math.abs(z), up)), roll: deg(Math.atan2(Math.abs(x), up)) });
      });
    })
    .catch(onUnavailable);
  return () => {
    live = false;
    sub?.remove();
  };
}

export function useLevel(): Level {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [tilt, setTilt] = useState<Tilt | null>(null);
  const [settled, setSettled] = useState(false);
  const recent = useRef<{ t: number; tilt: Tilt }[]>([]);

  useEffect(
    () =>
      subscribe(
        (next) => {
          setAvailable(true);
          setTilt(next);
          const now = Date.now();
          const r = [...recent.current, { t: now, tilt: next }].filter((s) => now - s.t < 1200);
          recent.current = r;
          const spread = (k: keyof Tilt) => Math.max(...r.map((s) => s.tilt[k])) - Math.min(...r.map((s) => s.tilt[k]));
          // A full second of readings that barely change means the phone is propped up.
          setSettled(now - r[0].t > 900 && spread('lean') < STILL && spread('roll') < STILL && isUpright(next));
        },
        () => setAvailable(false),
      ),
    [],
  );

  return { available, tilt, upright: isUpright(tilt), settled };
}
