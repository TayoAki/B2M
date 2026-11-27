import { CameraView } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PoseOverlay } from '../../components/figures';
import { clearScanSession, scanSession } from '../../lib/api';
import { space } from '../../theme';

type Pose = 'front' | 'side';

const COPY: Record<Pose, { title: string; text: string; say: string }> = {
  front: {
    title: 'Photo 1 of 2: face the camera',
    text: 'Feet apart, arms slightly away from your body.',
    say: 'Face the camera, arms slightly out.',
  },
  side: {
    title: 'Photo 2 of 2: turn to your right',
    text: 'Stand side-on, arms straight down, looking ahead.',
    say: 'Now turn to your right, arms at your sides.',
  },
};

const say = (t: string) => {
  try {
    Speech.speak(t, { rate: 1.0 });
  } catch {}
};
const buzz = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
};

export default function Capture() {
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraView>(null);
  const [pose, setPose] = useState<Pose>('front');
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [delay, setDelay] = useState(5);
  const [count, setCount] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    clearScanSession();
    return () => {
      alive.current = false;
      Speech.stop();
    };
  }, []);

  const shoot = async (p: Pose) => {
    setBusy(true);
    try {
      const photo = await cam.current!.takePictureAsync({ quality: 0.7, skipProcessing: false });
      const small = await manipulateAsync(photo.uri, [{ resize: { height: 1100 } }], {
        compress: 0.6,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!small.base64) throw new Error('no image');
      scanSession[p] = small.base64;
      buzz();
      if (!alive.current) return;
      if (p === 'front') {
        setPose('side');
        say('Got it. ' + COPY.side.say + ' Tap the button when you are ready.');
      } else {
        say('All done.');
        router.replace('/scan/analyzing');
      }
    } catch {
      if (alive.current) setError('That photo did not save. Try again.');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  useEffect(() => {
    if (count === null) return;
    if (count === 0) {
      setCount(null);
      shoot(pose);
      return;
    }
    if (count <= 3) say(String(count));
    const t = setTimeout(() => setCount((n) => (n === null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const start = () => {
    setError(null);
    say(COPY[pose].say + ' Hold still.');
    setCount(delay);
  };

  const idle = count === null && !busy;

  return (
    <View style={s.root}>
      <CameraView
        ref={cam}
        style={StyleSheet.absoluteFill}
        facing={facing}
        mirror={facing === 'front'}
        onCameraReady={() => setReady(true)}
      />
      <View style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 140, paddingBottom: insets.bottom + 190 }]} pointerEvents="none">
        <PoseOverlay pose={pose} ok={count !== null} />
      </View>

      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <View style={s.topRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close camera" onPress={() => router.back()} style={s.round}>
            <Text style={s.roundText}>✕</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Switch camera"
            onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))}
            style={s.pill}>
            <Text style={s.pillText}>{facing === 'front' ? 'Front camera' : 'Back camera'}</Text>
          </Pressable>
        </View>
        <View style={s.banner}>
          <Text style={s.title}>{COPY[pose].title}</Text>
          <Text style={s.text}>{error ?? COPY[pose].text}</Text>
        </View>
      </View>

      {count !== null && (
        <View style={s.countWrap} pointerEvents="none">
          <Text style={s.count}>{count}</Text>
        </View>
      )}

      <View style={[s.bottom, { paddingBottom: insets.bottom + space.md }]}>
        <View style={s.timerRow}>
          {[3, 5, 10].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`${n} second timer`}
              accessibilityState={{ selected: delay === n }}
              disabled={!idle}
              onPress={() => setDelay(n)}
              style={[s.timer, delay === n && s.timerOn]}>
              <Text style={[s.timerText, delay === n && { color: '#000' }]}>{n}s</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={count !== null ? 'Cancel timer' : `Start ${delay} second timer`}
          disabled={!ready || busy}
          onPress={() => (count !== null ? setCount(null) : start())}
          style={[s.shutter, (!ready || busy) && { opacity: 0.4 }]}>
          <View style={[s.shutterInner, count !== null && s.shutterStop]} />
        </Pressable>
        <Text style={s.hint}>
          {busy ? 'Saving…' : count !== null ? 'Tap to cancel' : `Tap, then step back. Photo in ${delay} seconds.`}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundText: { color: '#fff', fontSize: 18 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
  },
  pillText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  banner: {
    marginTop: 10,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  title: { color: '#fff', fontSize: 16, fontWeight: '700' },
  text: { color: 'rgba(255,255,255,0.85)', fontSize: 14, marginTop: 2 },
  countWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  count: {
    color: '#fff',
    fontSize: 140,
    fontWeight: '200',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 2 },
  },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', gap: 10 },
  timerRow: { flexDirection: 'row', gap: 8 },
  timer: {
    minWidth: 52,
    minHeight: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerOn: { backgroundColor: '#fff' },
  timerText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#fff' },
  shutterStop: { width: 28, height: 28, borderRadius: 6 },
  hint: { color: '#fff', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
});
