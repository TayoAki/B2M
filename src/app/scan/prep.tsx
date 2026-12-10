import { useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GlassCard, GoldButton, lux, LuxLink, LuxScreen, LuxSteps, LuxText, LuxTitle } from '../../components/lux';
import { lidarSupported } from '../../../modules/nyoni-lidar';
import { config } from '../../lib/config';
import { estimateFromBasics } from '../../lib/estimate';
import { requestLevelPermission } from '../../lib/level';
import { goHome } from '../../lib/nav';
import { useStore } from '../../lib/store';
import { hush, say, speaking, unlockVoice } from '../../lib/voice';
import { SCRIPT, VOICE } from '../../lib/voice-lines';

const TIPS: [string, string][] = [
  ['Wear fitted clothes', 'A T-shirt and slim trousers or leggings, bare feet or socks. Take off jackets, hoodies, belts and anything baggy, and tie back long hair.'],
  ['Prop your phone upright at hip height', 'Lean it against something on a shelf, table or chair, screen facing you, camera at about hip height. Keep it straight up, not tilted. The level badge turns gold when it’s right.'],
  ['Walk back and follow the voice', 'Usually 6 to 9 feet (2 to 3 m) away. The voice tells you to step closer, step back or move left or right until your whole body fills the picture, then says “Perfect” and counts down.'],
  ['Photo 1: face the phone', 'Stand tall, feet hip-width apart, arms held out from your sides like an A, so there’s a gap between your arms and your waist.'],
  ['Photo 2: turn to your right', 'Side-on to the phone, arms straight down by your sides. The voice tells you if you need to turn more.'],
];

const ROOM: [string, string][] = [
  ['A plain wall behind you', 'And nothing on the floor around your feet.'],
  ['Good light in front of you', 'Face a window or a lamp; avoid bright light behind you.'],
  ['Only you in the picture', 'Ask anyone else to step out of view.'],
];


/** Side view: phone at hip height on a stand, the person a few steps back. */
function DistanceDiagram() {
  const gold = lux.gold;
  return (
    <View style={s.diagram} accessibilityLabel="Diagram: phone propped at hip height, you standing 6 to 9 feet away, whole body in view">
      <Svg width="100%" height={150} viewBox="0 0 320 150">
        <Line x1={10} y1={132} x2={310} y2={132} stroke={lux.line} strokeWidth={1.5} />
        {/* stand and phone */}
        <Rect x={36} y={86} width={34} height={46} fill="none" stroke={lux.muted} strokeWidth={1.2} />
        <Rect x={46} y={56} width={14} height={30} rx={3} fill="none" stroke={gold} strokeWidth={2} />
        <Circle cx={53} cy={61} r={1.6} fill={gold} />
        {/* view cone */}
        <Path d="M60 64 L268 16 M60 64 L268 132" stroke={gold} strokeWidth={1} strokeDasharray="3 4" opacity={0.6} />
        {/* person */}
        <Circle cx={262} cy={28} r={9} fill="none" stroke={lux.text} strokeWidth={1.8} />
        <Path d="M262 38 L262 88 M262 88 L254 130 M262 88 L270 130 M262 48 L246 78 M262 48 L278 78" stroke={lux.text} strokeWidth={1.8} fill="none" strokeLinecap="round" />
        {/* distance */}
        <Path d="M60 142 L262 142 M60 138 L60 146 M262 138 L262 146" stroke={gold} strokeWidth={1.2} />
        <SvgText x={161} y={140} fill={gold} fontSize={12} fontWeight="600" fontFamily="Helvetica, Arial, sans-serif" textAnchor="middle">6–9 ft (2–3 m)</SvgText>
        <SvgText x={53} y={48} fill={lux.muted} fontSize={10} fontFamily="Helvetica, Arial, sans-serif" textAnchor="middle">hip height</SvgText>
      </Svg>
    </View>
  );
}

export default function Prep() {
  const { profile, onboarded, setMeasurements } = useStore();
  const [permission, requestPermission] = useCameraPermissions();
  const blocked = permission && !permission.granted && !permission.canAskAgain;
  const [playing, setPlaying] = useState(false);
  // Stop the read-through when leaving the screen, unless the camera's voice has taken over.
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(async () => {
      if (!(await speaking())) setPlaying(false);
    }, 400);
    return () => clearInterval(t);
  }, [playing]);
  const listen = () => {
    if (playing) {
      hush();
      return setPlaying(false);
    }
    setPlaying(true);
    say(SCRIPT, true);
  };

  // iPhone and iPad Pro have a LiDAR depth sensor: offer the more accurate scan there.
  const [hasLidar] = useState(() => lidarSupported());
  const openCamera = async (withLidar = false) => {
    // Speak from this tap, before anything else: phone browsers only allow speech that starts
    // from a tap, and once it has, the camera screen can talk you through the scan.
    unlockVoice(VOICE.opening);
    // Ask for motion access on this tap too: mobile browsers only allow it from a tap.
    requestLevelPermission();
    const p = permission?.granted ? permission : await requestPermission();
    if (p.granted) router.push(withLidar ? { pathname: '/scan/capture', params: { lidar: '1' } } : '/scan/capture');
  };

  const useEstimate = () => {
    setMeasurements(estimateFromBasics(profile.heightCm, profile.weightKg, profile.usualJacket), 'estimate');
    goHome();
  };

  return (
    <LuxScreen
      footer={
        <>
          {blocked ? (
            <GoldButton label="Allow the camera in Settings" icon="none" onPress={() => (Platform.OS === 'web' ? undefined : Linking.openSettings())} />
          ) : (
            <GoldButton label={hasLidar ? 'Agree and start the LiDAR scan' : 'Agree and open camera'} icon="camera" onPress={() => openCamera(hasLidar)} />
          )}
          {hasLidar && !blocked ? <LuxLink label="Use the regular photo scan instead" onPress={() => openCamera(false)} /> : null}
          <LuxLink label="Skip photos, estimate from height and weight" onPress={useEstimate} />
        </>
      }>
      {!onboarded ? <Text style={s.step}>Step 2 of 3: Instructions</Text> : null}
      <LuxTitle size={30}>{'Prop it up.\nThe camera does the rest.'}</LuxTitle>
      <LuxText>Two hands-free photos: one facing the camera, one side-on. A voice talks you through every step, so turn your volume up and switch off silent mode.</LuxText>

      <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Stop the instructions' : 'Listen to the instructions'} onPress={listen} style={s.listen}>
        <Svg width={20} height={20} viewBox="0 0 24 24">
          {playing ? (
            <Rect x={6} y={6} width={12} height={12} rx={2} fill={lux.ink} />
          ) : (
            <Path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" stroke={lux.ink} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </Svg>
        <Text style={s.listenText}>{playing ? 'Stop' : 'Listen to the instructions'}</Text>
      </Pressable>

      {hasLidar ? (
        <GlassCard title="This iPhone can do a LiDAR scan" style={{ marginTop: 20 }}>
          Its depth sensor measures the real distance to your body, so sizes come out more accurate. It
          uses the back camera: prop the phone with the back facing you. You won&apos;t see the screen,
          so the voice guides you the whole way.
        </GlassCard>
      ) : null}

      <DistanceDiagram />

      <Text style={s.section}>How it works</Text>
      <LuxSteps items={TIPS} />

      <Text style={s.section}>Set up the room</Text>
      <LuxSteps items={ROOM} />

      <GlassCard title="Where your photos go" style={{ marginTop: 24 }}>
        Nowhere. Your measurements are worked out on this phone, and each photo is thrown away the
        moment it has been read. No photo is saved, uploaded or seen by anyone, including us. Only
        the measurements are kept. Tapping “Agree and open camera” means you agree to this.
      </GlassCard>

      {blocked ? (
        <LuxText style={{ color: lux.warn }}>
          Camera access is turned off for {config.appName}. Allow it in Settings, or skip the photos.
        </LuxText>
      ) : null}

      <View style={{ marginTop: 14 }}>
        <LuxLink underline label="I know my measurements, let me type them" onPress={() => router.push('/measurements')} />
      </View>
    </LuxScreen>
  );
}

const s = StyleSheet.create({
  section: { color: lux.gold, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', marginTop: 26, marginBottom: 12 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: lux.gold, marginTop: 16 },
  listenText: { color: lux.ink, fontSize: 15, fontWeight: '700' },
  diagram: { marginTop: 20, borderRadius: 16, borderWidth: 1, borderColor: lux.line, backgroundColor: 'rgba(255,255,255,0.03)', padding: 10 },
  step: { color: lux.gold, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 6 },
});
