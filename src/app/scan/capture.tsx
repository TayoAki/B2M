import { CameraView } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PoseOverlay } from '../../components/figures';
import { checkFrame, clearScanSession, scanSession, type FrameIssue } from '../../lib/api';
import { useLevel } from '../../lib/level';
import { c, space } from '../../theme';

type Pose = 'front' | 'side';
type Phase = 'setup' | 'countdown' | 'shooting' | 'checking';

// Time to walk back from the phone for the first photo, and to turn round for the second.
const FIRST_DELAY = 8;
const NEXT_DELAY = 6;
const MAX_TRIES = 3;

const POSE: Record<Pose, { title: string; text: string }> = {
  front: { title: 'Photo 1 of 2: face the camera', text: 'Feet apart, arms held out from your sides like an A.' },
  side: { title: 'Photo 2 of 2: turn to your right', text: 'Side-on to the camera, arms straight down.' },
};

const ISSUE: Record<FrameIssue, string> = {
  no_person: 'I could not see you. Stand in the middle of the picture.',
  arms_too_close: 'Hold your arms out from your sides, so there is a gap at your waist.',
  too_far: 'You are too far away. Take a step closer.',
  too_close: 'You are too close. Take a step back.',
  feet_cut_off: 'Your feet are cut off. Take a step back.',
  head_cut_off: 'Your head is cut off. Take a step back.',
  not_facing: 'Face the camera straight on.',
  not_side_on: 'Turn fully sideways to the camera.',
  too_dark: 'It is too dark. Turn on a light or face a window.',
  baggy_clothes: 'Your clothes look loose. Fitted clothes give a better size.',
  more_than_one: 'Make sure only you are in the picture.',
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
    const verdict = await checkFrame(small, pose);
    if (!alive.current) return;
    // Accept on a pass, when the check is unavailable, after the last try, or for advice-only issues.
    const accept = !verdict || verdict.pass || tries.current >= MAX_TRIES || verdict.issue === 'baggy_clothes';
    if (!accept) {
      const why = ISSUE[verdict!.issue ?? 'no_person'];
      setMessage(why);
      return startCountdown(NEXT_DELAY, `${why} Trying again.`);
    }
    scanSession[pose] = small;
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

  return (
    <View style={s.root}>
      <CameraView
        ref={cam}
        style={StyleSheet.absoluteFill}
        facing={facing}
        mirror={facing === 'front'}
        onCameraReady={() => setReady(true)}
      />
      <View style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 140, paddingBottom: insets.bottom + 170 }]} pointerEvents="none">
        <PoseOverlay pose={pose} ok={phase === 'countdown'} />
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
          <Text style={s.title}>{POSE[pose].title}</Text>
          <Text style={s.text}>{message ?? POSE[pose].text}</Text>
        </View>
      </View>

      {phase === 'countdown' && (
        <View style={s.countWrap} pointerEvents="none">
          <Text style={s.count}>{count}</Text>
        </View>
      )}

      <View style={[s.bottom, { paddingBottom: insets.bottom + space.md }]}>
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
          <Pressable accessibilityRole="button" accessibilityLabel="Pause" onPress={() => {
              setPaused(true);
              setPhase('setup');
              Speech.stop();
            }}
            style={s.pause}>
            <Text style={s.pauseText}>Pause</Text>
          </Pressable>
        )}
        <Text style={s.hint} accessibilityLiveRegion="polite">{status}</Text>
      </View>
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
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', gap: 12, paddingHorizontal: space.lg },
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
  levelOn: { backgroundColor: c.gold, borderColor: c.gold },
  bubble: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#fff' },
  bubbleOn: { backgroundColor: '#0B0B0C', borderColor: '#0B0B0C' },
  levelText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  start: { minWidth: 160, minHeight: 54, borderRadius: 27, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' },
  startText: { color: '#0B0B0C', fontSize: 17, fontWeight: '700' },
  pause: {
    minWidth: 120,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  hint: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
});
