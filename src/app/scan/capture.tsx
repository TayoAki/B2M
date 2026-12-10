import { CameraView } from 'expo-camera';
import { captureLidar, lidarSupported, NyoniLidarView, type LidarShot } from '../../../modules/nyoni-lidar';
import * as Haptics from 'expo-haptics';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PoseOverlay } from '../../components/figures';
import { lux } from '../../components/lux';
import { detectOnDevice, PoseEngine } from '../../components/pose-engine';
import { FILL, frameReport, type FrameReport, type View as BodyView } from '../../lib/pose-measure';
import { checkLidarOnDevice, checkOnDevice, clearScanSession, ISSUE_TEXT, scanSession, type FrameIssue } from '../../lib/scan';
import { hush, lastLine, say, sayNext, speaking } from '../../lib/voice';
import { ADVICE, VOICE } from '../../lib/voice-lines';
import { useLevel } from '../../lib/level';
import { space } from '../../theme';

type Pose = 'front' | 'side';
type Phase = 'setup' | 'framing' | 'countdown' | 'shooting' | 'checking';

// Time to walk back from the phone for the first photo, and to turn round for the second.
const FIRST_DELAY = 8;
const NEXT_DELAY = 6;
const MAX_TRIES = 3;
// Photos per pose; their measurements are combined by the median.
const BURST = 3;

const guide = require('../../../assets/pose-guide.webp');
const GUIDE_RATIO = 568 / 1300;

const POSE: Record<Pose, { title: string; text: string }> = {
  front: { title: 'Photo 1 of 2: Face the camera', text: VOICE.poseFront },
  side: { title: 'Photo 2 of 2: Turn to your right', text: VOICE.poseSide },
};

// What the voice says while it guides someone into place.


/** What to say for a reading: how far to move, when it's a distance problem. */
function adviceLine(r: FrameReport) {
  if (r.advice === 'back') return [VOICE.backSmall, ADVICE.back, VOICE.backTwo][r.steps];
  if (r.advice === 'closer') return [VOICE.closerSmall, ADVICE.closer, VOICE.closerTwo][r.steps];
  return ADVICE[r.advice];
}

// In the app, front-camera photos come out mirrored like the preview (the mirror prop). In a
// browser the preview is mirrored but photos aren't unless asked, which would flip the coach's
// "move left / right": ask for the same mirroring there.
const webMirror = (facing: 'front' | 'back') => Platform.OS === 'web' && facing === 'front';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const buzz = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
};

export default function Capture() {
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraView>(null);
  // LiDAR mode (iPhone Pro, in the app): the back camera with depth, chosen on the Prep screen.
  const params = useLocalSearchParams<{ lidar?: string }>();
  const [lidar] = useState(() => params.lidar === '1' && lidarSupported());
  const level = useLevel();
  const [pose, setPose] = useState<Pose>('front');
  const [phase, setPhase] = useState<Phase>('setup');
  const [count, setCount] = useState(FIRST_DELAY);
  const [countFrom, setCountFrom] = useState(FIRST_DELAY);
  const [message, setMessage] = useState<string | null>(null);
  const [facing, setFacing] = useState<'front' | 'back'>(() => (params.lidar === '1' && lidarSupported() ? 'back' : 'front'));
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const tries = useRef(0);
  const alive = useRef(true);
  const finished = useRef(false);
  const [fill, setFill] = useState<number | null>(null);
  const [joints, setJoints] = useState<Joints | null>(null);
  const [inPlace, setInPlace] = useState(false);
  const sensorless = level.available === false;

  useEffect(() => {
    clearScanSession();
    // Spoken once the Prep screen's "Opening the camera" line has finished.
    sayNext(lidar ? VOICE.setupLidar : VOICE.setup);
    return () => {
      alive.current = false;
      // Let the closing "All done" finish; anything else stops with the screen.
      if (!finished.current) hush();
    };
    // lidar is fixed for the screen's life, so this still runs once.
  }, [lidar]);

  // Live coaching: read a quick preview shot on the phone, say what to do, repeat until in place.
  const beginFraming = useCallback((line: string | string[]) => {
    setMessage(null);
    setJoints(null);
    setInPlace(false);
    setPhase('framing');
    sayNext(line);
  }, []);

  const startCountdown = useCallback((seconds: number, line: string) => {
    setCount(seconds);
    setCountFrom(seconds);
    setPhase('countdown');
    say(line);
  }, []);

  // While the phone is being set up, remind every few seconds what's needed.
  const setupHint =
    sensorless
      ? VOICE.tapStart
      : !level.upright
        ? level.tilt && level.tilt.lean > 25
          ? VOICE.straighter
          : VOICE.propUp
        : VOICE.holdItThere;
  const hintRef = useRef(setupHint);
  useEffect(() => {
    hintRef.current = setupHint;
  }, [setupHint]);
  useEffect(() => {
    if (phase !== 'setup' || paused) return;
    const t = setInterval(async () => {
      if (await speaking()) return;
      say(hintRef.current, true);
    }, 9000);
    return () => clearInterval(t);
  }, [phase, paused]);

  // Hands-free start: as soon as the phone is propped upright and still.
  useEffect(() => {
    if (phase !== 'setup' || paused || !ready || !level.settled) return;
    const t = setTimeout(() =>
      beginFraming(
        pose === 'front'
          ? VOICE.walkBack
          : VOICE.steadySide,
      ),
    );
    return () => clearTimeout(t);
  }, [phase, paused, ready, level.settled, pose, beginFraming]);

  useEffect(() => {
    if (!lidar) return;
    const t = setTimeout(() => setReady(true), 1200);
    return () => clearTimeout(t);
  }, [lidar]);

  const levelRef = useRef(level);
  const poseRef = useRef(pose);
  const facingRef = useRef(facing);
  useEffect(() => {
    levelRef.current = level;
    poseRef.current = pose;
    facingRef.current = facing;
  }, [level, pose, facing]);

  /** A small silent preview shot for the coach, as base64. Never kept. */
  const grabFrame = useCallback(async () => {
    if (lidar) return (await captureLidar(480, false))?.jpeg ?? null;
    try {
      const photo = await cam.current!.takePictureAsync({ quality: 0.4, shutterSound: false, isImageMirror: webMirror(facingRef.current) });
      const out = await manipulateAsync(photo.uri, [{ resize: { height: 480 } }], { compress: 0.5, format: SaveFormat.JPEG, base64: true });
      return out.base64 ?? null;
    } catch {
      return null;
    }
  }, [lidar]);

  useEffect(() => {
    if (phase !== 'framing') return;
    let stopped = false;
    const live = () => alive.current && !stopped;
    (async () => {
      await wait(3000); // time to walk back or turn
      let good = 0;
      let misses = 0;
      let last = '';
      let saidAt = Date.now();
      let tooBig = 0; // readings in a row asking to step back
      let roomHint = false;
      while (live()) {
        const lv = levelRef.current;
        if (lv.available && !lv.upright) {
          setPhase('setup');
          setMessage(VOICE.phoneMoved);
          say(VOICE.phoneMoved);
          return;
        }
        const frame = await grabFrame();
        let rep: FrameReport | null = null;
        if (frame) {
          try {
            const found = await detectOnDevice(frame);
            setJoints(found.poses[0] ? { pts: found.poses[0], w: found.width, h: found.height } : null);
            rep = frameReport(found, poseRef.current, facingRef.current === 'front');
          } catch {
            rep = null;
          }
        }
        if (!live()) return;
        if (!rep) {
          // The coach can't run here: fall back to a plain countdown.
          if (++misses >= 2) return startCountdown(NEXT_DELAY + 1, VOICE.fallback);
          continue;
        }
        setFill(rep.fill);
        setInPlace(rep.advice === 'ok');
        if (rep.advice === 'ok') {
          // Two good readings in a row, then the photo straight away, before anyone drifts.
          if (++good >= 2) {
            setMessage(VOICE.perfect);
            return startCountdown(2, VOICE.perfect);
          }
          setMessage('That’s it. Stay there.');
          last = 'ok';
          continue; // read again at once to confirm
        }
        good = 0;
        tooBig = rep.advice === 'back' || rep.advice === 'head' || rep.advice === 'feet' ? tooBig + 1 : 0;
        const line = adviceLine(rep);
        setMessage(line);
        // A small room: after several tries of stepping back, suggest moving the phone instead.
        if (tooBig >= 8 && !roomHint && !(await speaking())) {
          roomHint = true;
          setMessage(VOICE.roomTooSmall);
          say(VOICE.roomTooSmall, true);
          saidAt = Date.now();
          last = VOICE.roomTooSmall;
        } else if ((line !== last || Date.now() - saidAt > 4500) && !(await speaking())) {
          // Say it when it changes and remind every few seconds, without cutting off a longer
          // instruction that is still being spoken.
          say(line, true);
          saidAt = Date.now();
          last = line;
        }
        await wait(250);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [phase, grabFrame, startCountdown]);

  const shoot = useCallback(async () => {
    setPhase('shooting');
    // A short burst: a few photos a moment apart, so one blurred or mid-blink frame can't
    // move the result (the measurements use the median of the good ones).
    let shots: string[] = [];
    let depthShots: LidarShot[] = [];
    for (let i = 0; i < BURST; i++) {
      if (lidar) {
        const shot = await captureLidar(1100, true);
        if (shot) {
          depthShots.push(shot);
          shots.push(shot.jpeg);
        }
        if (!alive.current) return;
        continue;
      }
      try {
        const photo = await cam.current!.takePictureAsync({ quality: 0.7, shutterSound: i === 0, isImageMirror: webMirror(facingRef.current) });
        const out = await manipulateAsync(photo.uri, [{ resize: { height: 1100 } }], { compress: 0.6, format: SaveFormat.JPEG, base64: true });
        if (out.base64) shots.push(out.base64);
      } catch {}
      if (!alive.current) return;
    }
    if (!shots.length) {
      setMessage(VOICE.didNotSave);
      return startCountdown(NEXT_DELAY, VOICE.didNotSave);
    }
    buzz();
    say(VOICE.gotIt, true);
    setPhase('checking');
    setMessage('Checking the photo…');
    tries.current += 1;
    // Read on this phone; each photo is dropped as soon as it has been read.
    const views: BodyView[] = [];
    let issue: FrameIssue | null = null;
    for (let i = 0; i < shots.length; i++) {
      const verdict = lidar ? await checkLidarOnDevice(depthShots[i], pose) : await checkOnDevice(shots[i], pose);
      if (!alive.current) return;
      if (!verdict) {
        // The measuring engine could not run on this phone: the next screen offers an estimate.
        clearScanSession();
        return router.replace('/scan/analyzing');
      }
      if (verdict.pass) views.push(verdict.view);
      else issue ??= verdict.issue;
    }
    shots = [];
    if (!views.length) {
      const why = ISSUE_TEXT[issue ?? 'no_person'];
      setMessage(why);
      if (tries.current >= MAX_TRIES) {
        clearScanSession();
        return router.replace({ pathname: '/scan/analyzing', params: { issue: issue ?? 'no_person' } });
      }
      return beginFraming([why, VOICE.again]);
    }
    scanSession[pose] = views;
    tries.current = 0;
    setMessage(null);
    if (pose === 'front') {
      setPose('side');
      beginFraming(VOICE.photoTwo);
    } else {
      finished.current = true;
      sayNext(VOICE.done);
      router.replace('/scan/analyzing');
    }
  }, [pose, startCountdown, beginFraming, lidar]);

  useEffect(() => {
    if (phase !== 'countdown') return;
    if (countFrom >= 4 && count <= 3 && count > 0) say([VOICE.one, VOICE.two, VOICE.three][count - 1], true);
    const t = setTimeout(() => {
      // If the phone is knocked over or picked up mid-countdown, wait for it to be propped again.
      const lv = levelRef.current;
      if (lv.available && !lv.upright) {
        setPhase('setup');
        setMessage(VOICE.phoneMoved);
        say(VOICE.phoneMoved);
        return;
      }
      if (count <= 1) shoot();
      else setCount(count - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [phase, count, countFrom, shoot]);

  const status =
    phase === 'setup'
      ? paused
        ? 'Paused.'
        : sensorless
        ? 'Prop your phone upright, then tap Start and step back.'
        : !level.upright
          ? level.tilt && level.tilt.lean > 25
            ? VOICE.straighter
            : 'Prop your phone upright, about hip height.'
          : 'Hold it there…'
      : phase === 'framing'
        ? 'Follow the voice. It tells you when you’re in the right spot.'
        : phase === 'countdown'
          ? 'Hold still.'
          : phase === 'shooting'
            ? 'Taking the photo…'
            : 'Checking the photo…';

  const total = countFrom;
  // The camera has found you (live stick figure) while it guides you in and counts down.
  const tracking = !!joints && (phase === 'framing' || phase === 'countdown');
  const [title, step] = POSE[pose].title.split(': ');

  return (
    <View style={s.root}>
      <PoseEngine />
      {lidar ? (
        <NyoniLidarView style={StyleSheet.absoluteFill} />
      ) : (
        <CameraView ref={cam} style={StyleSheet.absoluteFill} facing={facing} mirror={facing === 'front'} onCameraReady={() => setReady(true)} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.28)' }]} pointerEvents="none" />
      <Frame />
      {/* The outline shows the pose to strike until the camera finds you; then the live stick
          figure takes over and the outline fades right down. */}
      <View style={[StyleSheet.absoluteFill, s.guideWrap, { paddingTop: insets.top + 120, paddingBottom: insets.bottom + 150, opacity: tracking ? 0.15 : 1 }]} pointerEvents="none">
        {pose === 'front' ? (
          <Image source={guide} style={s.guide} resizeMode="contain" accessibilityIgnoresInvertColors />
        ) : (
          <PoseOverlay pose="side" />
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
            accessibilityLabel="Repeat the last instruction"
            onPress={() => say(lastLine() || (phase === 'setup' ? hintRef.current : message ?? POSE[pose].text), true)}
            style={s.pill}>
            <Text style={s.pillText}>🔊 Repeat</Text>
          </Pressable>
          {lidar ? (
            <View style={s.pill} accessibilityLabel="LiDAR scan">
              <Text style={s.pillText}>LiDAR</Text>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Switch camera"
              onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))}
              style={s.pill}>
              <Text style={s.pillText}>{facing === 'front' ? 'Front cam' : 'Back cam'}</Text>
            </Pressable>
          )}
        </View>
        <View style={s.banner}>
          <Text style={s.title}>
            {title}: <Text style={{ color: lux.goldLight }}>{step}</Text>
          </Text>
          <Text style={s.text}>{message ?? POSE[pose].text}</Text>
        </View>
      </View>

      {tracking && joints ? <Skeleton joints={joints} ok={inPlace || phase === 'countdown'} /> : null}
      {phase === 'framing' ? <DistanceMeter fill={fill} top={insets.top + 150} /> : null}

      {phase === 'framing' && message ? (
        <View style={[s.adviceWrap, { bottom: insets.bottom + 150 }]} pointerEvents="none">
          <Text style={s.advice} accessibilityLiveRegion="assertive">{message}</Text>
        </View>
      ) : null}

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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Resume"
                onPress={() => {
                  say(VOICE.resume, true);
                  setPaused(false);
                }}
                style={s.start}>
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
                  beginFraming(
                    pose === 'front'
                      ? VOICE.walkBackTapped
                      : VOICE.turnTapped,
                  )
                }
                style={[s.start, !ready && { opacity: 0.4 }]}>
                <Text style={s.startText}>Start</Text>
              </Pressable>
            )}
            {(phase === 'countdown' || phase === 'framing') && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Pause"
                onPress={() => {
                  setPaused(true);
                  setPhase('setup');
                  say(VOICE.paused, true);
                }}
                style={s.pause}>
                <Text style={s.pauseText}>Pause</Text>
              </Pressable>
            )}
            {(phase === 'shooting' || phase === 'checking') && <View style={{ minHeight: 48 }} />}
            <View style={s.timerSlot}>
              {phase === 'framing' ? (
                <Text style={s.live} accessibilityLabel="Voice guide on">● Live</Text>
              ) : (
                <Timer value={phase === 'countdown' ? count : total} total={total} running={phase === 'countdown'} />
              )}
            </View>
          </View>
          <Text style={s.hint} accessibilityLiveRegion="polite">{status}</Text>
          {phase === 'setup' ? <Text style={s.sound}>Can’t hear the voice? Turn off silent mode, turn the volume up, then tap Repeat.</Text> : null}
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

type Joints = { pts: [number, number, number][]; w: number; h: number };

// MediaPipe's body points joined into a stick figure (no face points).
const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];
const DOTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/**
 * The body points the camera found, as a stick figure over the picture: white while it's
 * finding you, gold once you're in the right spot. Points it isn't sure of are left out.
 * The preview fills the screen and crops the photo's edges, so points are placed the same way.
 */
function Skeleton({ joints, ok }: { joints: Joints; ok: boolean }) {
  const { width: W, height: H } = useWindowDimensions();
  const scale = Math.max(W / joints.w, H / joints.h);
  const dx = (W - joints.w * scale) / 2;
  const dy = (H - joints.h * scale) / 2;
  const at = (i: number) => {
    const [x, y, v] = joints.pts[i];
    return v < 0.4 ? null : { x: x * joints.w * scale + dx, y: y * joints.h * scale + dy };
  };
  const color = ok ? lux.goldLight : '#FFFFFF';
  return (
    <Svg width={W} height={H} style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {BONES.map(([a, b]) => {
        const p = at(a);
        const q = at(b);
        return p && q ? <Line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={color} strokeWidth={4} strokeLinecap="round" opacity={0.9} /> : null;
      })}
      {DOTS.map((i) => {
        const p = at(i);
        return p ? <Circle key={i} cx={p.x} cy={p.y} r={i === 0 ? 9 : 6} fill={ok ? lux.gold : '#FFFFFF'} stroke="#0B0B0C" strokeWidth={2} /> : null;
      })}
    </Svg>
  );
}

/**
 * How big you are in the picture, live: the dot moves up as you come closer and down as you
 * step back; the gold band is the right distance.
 */
function DistanceMeter({ fill, top }: { fill: number | null; top: number }) {
  const H = 240;
  const lo = 0.3;
  const hi = 1.1;
  const at = (f: number) => H - ((Math.min(hi, Math.max(lo, f)) - lo) / (hi - lo)) * H;
  const ok = fill != null && fill >= FILL.min && fill <= FILL.max;
  return (
    <View style={[s.meter, { top }]} pointerEvents="none" accessibilityLabel={fill == null ? 'Looking for you' : ok ? 'Right distance' : fill > FILL.max ? 'Too close' : 'Too far'}>
      <Text style={s.meterLabel}>Too{'\n'}close</Text>
      <View style={[s.meterTrack, { height: H }]}>
        <View style={[s.meterZone, { top: at(FILL.max), height: at(FILL.min) - at(FILL.max) }]} />
        {fill != null ? <View style={[s.meterDot, { top: at(fill) - 11 }, ok && s.meterDotOk]} /> : null}
      </View>
      <Text style={s.meterLabel}>Too{'\n'}far</Text>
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
  meter: { position: 'absolute', right: 10, alignItems: 'center', gap: 6 },
  meterLabel: { color: '#fff', fontSize: 11, fontWeight: '700', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 4 },
  meterTrack: { width: 14, borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  meterZone: { position: 'absolute', left: 1, right: 1, borderRadius: 6, backgroundColor: 'rgba(201,169,106,0.75)' },
  meterDot: { position: 'absolute', left: -5, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', borderWidth: 3, borderColor: '#0B0B0C' },
  meterDotOk: { backgroundColor: lux.goldLight },
  adviceWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  advice: {
    color: lux.goldLight,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 1 },
  },
  live: { color: lux.gold, fontSize: 12, fontWeight: '700' },
  sound: { color: 'rgba(255,255,255,0.6)', fontSize: 12, textAlign: 'center' },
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
