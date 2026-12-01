import { CameraView } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PoseOverlay } from '../../components/figures';
import { lux } from '../../components/lux';
import { PoseEngine } from '../../components/pose-engine';
import { checkOnDevice, clearScanSession, ISSUE_TEXT, scanSession } from '../../lib/scan';
import { useLevel } from '../../lib/level';
import { space } from '../../theme';

type Pose = 'front' | 'side';
type Phase = 'setup' | 'countdown' | 'shooting' | 'checking';

// Time to walk back from the phone for the first photo, and to turn round for the second.
const FIRST_DELAY = 8;
const NEXT_DELAY = 6;
const MAX_TRIES = 3;

const guide = require('../../../assets/pose-guide.webp');
const GUIDE_RATIO = 568 / 1300;

const POSE: Record<Pose, { title: string; text: string }> = {
  front: { title: 'Photo 1 of 2: Face the camera', text: 'Feet apart, arms held out from your sides like an A.' },
  side: { title: 'Photo 2 of 2: Turn to your right', text: 'Side-on to the camera, arms straight down.' },
};

let lastSaid = '';
function say(t: string) {
  try {
    if (t === lastSaid) return;
    lastSaid = t;
    Speech.stop();
    Speech.speak(t, { rate: 1.0 });
  } catch {}
}
const buzz = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
};

export default function Capture() {
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraView>(null);
  const level = useLevel();
  const [pose, setPose] = useState<Pose>('front');
  const [phase, setPhase] = useState<Phase>('setup');
  const [count, setCount] = useState(FIRST_DELAY);
  const [countFrom, setCountFrom] = useState(FIRST_DELAY);
  const [message, setMessage] = useState<string | null>(null);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const tries = useRef(0);
  const alive = useRef(true);
  const sensorless = level.available === false;

  useEffect(() => {
    clearScanSession();
    say('Prop your phone up so it stands upright, at about hip height. The camera does the rest.');
    return () => {
      alive.current = false;
      Speech.stop();
    };
  }, []);

  const startCountdown = useCallback((seconds: number, line: string) => {
    setCount(seconds);
    setCountFrom(seconds);
    setPhase('countdown');
    say(line);
  }, []);

  // Hands-free start: as soon as the phone is propped upright and still.
  useEffect(() => {
    if (phase !== 'setup' || paused || !ready || !level.settled) return;
    const first = pose === 'front' && tries.current === 0;
    startCountdown(
      first ? FIRST_DELAY : NEXT_DELAY,
      first ? `Great, leave it there. Step back until your whole body fits the outline. Photo in ${FIRST_DELAY} seconds.` : 'Phone is steady again. Hold still.',
    );
  }, [phase, paused, ready, level.settled, pose, startCountdown]);

  const levelRef = useRef(level);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  const shoot = useCallback(async () => {
    setPhase('shooting');
    let small: string | undefined;
    try {
      const photo = await cam.current!.takePictureAsync({ quality: 0.7 });
      const out = await manipulateAsync(photo.uri, [{ resize: { height: 1100 } }], {
        compress: 0.6,
        format: SaveFormat.JPEG,
        base64: true,
      });
      small = out.base64 ?? undefined;
    } catch {}
    if (!alive.current) return;
    if (!small) {
      setMessage('That photo did not save. Trying again.');
      return startCountdown(NEXT_DELAY, 'That photo did not save. Trying again.');
    }
    buzz();
    setPhase('checking');
    setMessage('Checking the photo…');
    tries.current += 1;
    // Read on this phone; the photo itself is dropped as soon as this returns.
    const verdict = await checkOnDevice(small, pose);
    small = undefined;
    if (!alive.current) return;
    if (!verdict) {
      // The measuring engine could not run on this phone: the next screen offers an estimate.
      clearScanSession();
      return router.replace('/scan/analyzing');
    }
    if (!verdict.pass) {
      const why = ISSUE_TEXT[verdict.issue];
      // After the last try, a photo that can still be measured goes ahead; the results screen
      // asks for a retake if it can't be.
      setMessage(why);
      if (tries.current >= MAX_TRIES) {
        clearScanSession();
        return router.replace({ pathname: '/scan/analyzing', params: { issue: verdict.issue } });
      }
      return startCountdown(NEXT_DELAY, `${why} Trying again.`);
    }
    scanSession[pose] = verdict.view;
    tries.current = 0;
    setMessage(null);
    if (pose === 'front') {
      setPose('side');
      startCountdown(NEXT_DELAY, 'Got it. Now turn to your right, arms by your sides.');
    } else {
      say('All done. Reading your measurements.');
      router.replace('/scan/analyzing');
    }
  }, [pose, startCountdown]);

  useEffect(() => {
    if (phase !== 'countdown') return;
    if (count <= 3 && count > 0) say(String(count));
    const t = setTimeout(() => {
      // If the phone is knocked over or picked up mid-countdown, wait for it to be propped again.
      const lv = levelRef.current;
      if (lv.available && !lv.upright) {
        setPhase('setup');
        setMessage('The phone moved. Prop it back up.');
        say('The phone moved. Prop it back up.');
        return;
      }
      if (count <= 1) shoot();
      else setCount(count - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [phase, count, shoot]);

  const status =
    phase === 'setup'
      ? paused
        ? 'Paused.'
        : sensorless
        ? 'Prop your phone upright, then tap Start and step back.'
        : !level.upright
          ? level.tilt && level.tilt.lean > 25
            ? 'Stand the phone up straighter.'
            : 'Prop your phone upright, about hip height.'
          : 'Hold it there…'
      : phase === 'countdown'
        ? pose === 'front' && count > 3
          ? 'Step back until your whole body fits the outline.'
          : 'Hold still.'
        : phase === 'shooting'
          ? 'Taking the photo…'
          : 'Checking the photo…';

  const total = countFrom;
  const [title, step] = POSE[pose].title.split(': ');

  return (
    <View style={s.root}>
      <PoseEngine />
      <CameraView
        ref={cam}
        style={StyleSheet.absoluteFill}
        facing={facing}
        mirror={facing === 'front'}
        onCameraReady={() => setReady(true)}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.28)' }]} pointerEvents="none" />
      <Frame />
      <View style={[StyleSheet.absoluteFill, s.guideWrap, { paddingTop: insets.top + 120, paddingBottom: insets.bottom + 150 }]} pointerEvents="none">
        {pose === 'front' ? (
          <Image source={guide} style={[s.guide, phase === 'countdown' && { opacity: 1 }]} resizeMode="contain" accessibilityIgnoresInvertColors />
        ) : (
          <PoseOverlay pose="side" ok={phase === 'countdown'} />
        )}
      </View>

      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <View style={s.topRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close camera" hitSlop={10} onPress={() => router.back()} style={s.close}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path d="M6 6l12 12M18 6L6 18" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
            </Svg>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Switch camera"
            onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))}
            style={s.pill}>
            <Text style={s.pillText}>{facing === 'front' ? 'Front cam' : 'Back cam'}</Text>
          </Pressable>
        </View>
        <View style={s.banner}>
          <Text style={s.title}>
            {title}: <Text style={{ color: lux.goldLight }}>{step}</Text>
          </Text>
          <Text style={s.text}>{message ?? POSE[pose].text}</Text>
        </View>
      </View>

      {phase === 'countdown' && (
        <View style={s.countWrap} pointerEvents="none">
          <Text style={s.count}>{count}</Text>
        </View>
      )}

      <View style={[s.bottom, { paddingBottom: insets.bottom + space.md }]}>
        <View style={s.panel}>
          <View style={s.panelRow}>
            <View style={s.timerSlot} />
            {phase === 'setup' && paused && (
              <Pressable accessibilityRole="button" accessibilityLabel="Resume" onPress={() => setPaused(false)} style={s.start}>
                <Text style={s.startText}>Resume</Text>
              </Pressable>
            )}
            {phase === 'setup' && !paused && !sensorless && <LevelBadge upright={level.upright} settled={level.settled} />}
            {phase === 'setup' && !paused && sensorless && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Start, photo in ${FIRST_DELAY} seconds`}
                disabled={!ready}
                onPress={() =>
                  startCountdown(
                    pose === 'front' ? FIRST_DELAY : NEXT_DELAY,
                    pose === 'front' ? `Step back until your whole body fits the outline. Photo in ${FIRST_DELAY} seconds.` : 'Hold still.',
                  )
                }
                style={[s.start, !ready && { opacity: 0.4 }]}>
                <Text style={s.startText}>Start</Text>
              </Pressable>
            )}
            {phase === 'countdown' && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Pause"
                onPress={() => {
                  setPaused(true);
                  setPhase('setup');
                  Speech.stop();
                }}
                style={s.pause}>
                <Text style={s.pauseText}>Pause</Text>
              </Pressable>
            )}
            {(phase === 'shooting' || phase === 'checking') && <View style={{ minHeight: 48 }} />}
            <View style={s.timerSlot}>
              <Timer value={phase === 'countdown' ? count : total} total={total} running={phase === 'countdown'} />
            </View>
          </View>
          <Text style={s.hint} accessibilityLiveRegion="polite">{status}</Text>
        </View>
      </View>
    </View>
  );
}

/** Rule-of-thirds lines and focus corners over the camera picture. */
function Frame() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {[33.3, 66.6].map((p) => (
        <View key={`v${p}`} style={[s.gridV, { left: `${p}%` }]} />
      ))}
      {[30, 72].map((p) => (
        <View key={`h${p}`} style={[s.gridH, { top: `${p}%` }]} />
      ))}
      <View style={s.corners}>
        <View style={[s.corner, { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 8 }]} />
        <View style={[s.corner, { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2, borderTopRightRadius: 8 }]} />
        <View style={[s.corner, { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2, borderBottomLeftRadius: 8 }]} />
        <View style={[s.corner, { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2, borderBottomRightRadius: 8 }]} />
      </View>
    </View>
  );
}

/** Countdown ring: seconds left, with a gold arc that empties. */
function Timer({ value, total, running }: { value: number; total: number; running: boolean }) {
  const r = 20;
  const len = 2 * Math.PI * r;
  const left = running ? value / total : 1;
  return (
    <View style={s.timer} accessibilityLabel={`${value} seconds`}>
      <Svg width={48} height={48} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
        <Circle cx={24} cy={24} r={r} stroke="rgba(255,255,255,0.18)" strokeWidth={2.5} fill="none" />
        <Circle cx={24} cy={24} r={r} stroke={lux.gold} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeDasharray={`${len * left} ${len}`} transform="rotate(-90 24 24)" />
      </Svg>
      <Text style={s.timerText}>{value}s</Text>
    </View>
  );
}

/** Shows whether the phone is propped straight, like a spirit level. */
function LevelBadge({ upright, settled }: { upright: boolean; settled: boolean }) {
  return (
    <View style={[s.level, upright && s.levelOn]} accessibilityLabel={upright ? 'Phone is level' : 'Phone is not level yet'}>
      <View style={[s.bubble, upright && s.bubbleOn, settled && { transform: [{ scale: 1.15 }] }]} />
      <Text style={[s.levelText, upright && { color: '#0B0B0C' }]}>{upright ? 'Level' : 'Not level'}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  guideWrap: { alignItems: 'center', justifyContent: 'center' },
  guide: { height: '100%', aspectRatio: GUIDE_RATIO, maxWidth: '86%', opacity: 0.85 },
  gridV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.28)' },
  gridH: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.28)' },
  corners: { position: 'absolute', left: '12%', right: '12%', top: '26%', bottom: '30%' },
  corner: { position: 'absolute', width: 30, height: 30, borderColor: 'rgba(255,255,255,0.55)' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pill: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderWidth: 1,
    borderColor: lux.gold,
    justifyContent: 'center',
  },
  pillText: { color: lux.goldLight, fontSize: 13, fontWeight: '600' },
  banner: { marginTop: 6, paddingHorizontal: 4 },
  title: { color: '#fff', fontSize: 19, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6 },
  text: { color: 'rgba(255,255,255,0.88)', fontSize: 14, marginTop: 3, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6 },
  countWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  count: {
    color: '#fff',
    fontSize: 140,
    fontWeight: '200',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 2 },
  },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: space.md, alignItems: 'center' },
  panel: {
    width: '100%',
    maxWidth: 520,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(30,30,33,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    gap: 10,
  },
  panelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timerSlot: { width: 48, alignItems: 'center' },
  timer: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  timerText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  level: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  levelOn: { backgroundColor: lux.gold, borderColor: lux.gold },
  bubble: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#fff' },
  bubbleOn: { backgroundColor: '#0B0B0C', borderColor: '#0B0B0C' },
  levelText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  start: { minWidth: 150, minHeight: 48, borderRadius: 24, backgroundColor: lux.gold, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: lux.goldLight },
  startText: { color: '#0B0B0C', fontSize: 17, fontWeight: '700' },
  pause: {
    minWidth: 120,
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  hint: { color: 'rgba(255,255,255,0.9)', fontSize: 14, textAlign: 'center' },
});
