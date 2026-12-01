import { Link, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { serif, space } from '../theme';

const logo = require('../../assets/nyoni-logo.png');
const figure = require('../../assets/fit-figure.webp');
const scanGrid = require('../../assets/scan-grid.webp'); // 772 × 900: scan lines and corners

// The figure image is 506 × 1100. Where its glowing points sit, as fractions of its size.
const FIG_RATIO = 506 / 1100;
const DOT = { chest: [0.51, 0.258], arm: [0.834, 0.388], thigh: [0.379, 0.551] } as const;

const GOLD = '#C9A96A';
const GOLD_LIGHT = '#E9D29B';
const GOLD_DEEP = '#9C7A3E';
const INK = '#0B0B0C';
const TEXT = '#F4F0E8';
const MUTED = 'rgba(244,240,232,0.68)';

/** A size card: gold label pill and the size in serif, on dark glass with a gold edge. */
function SizeCard({ label, value, style, size = 30 }: { label: string; value: string; style: object; size?: number }) {
  return (
    <View style={[s.card, style]} accessibilityLabel={`${label} ${value}`}>
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="glass" x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor="#4A4743" />
            <Stop offset="0.55" stopColor="#2A2826" />
            <Stop offset="1" stopColor="#1C1B1A" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#glass)" />
      </Svg>
      <View style={s.pill}>
        <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="pill" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={GOLD_LIGHT} />
              <Stop offset="1" stopColor={GOLD_DEEP} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#pill)" />
        </Svg>
        <Text style={s.pillText}>{label}</Text>
      </View>
      <Text style={[s.cardValue, { fontSize: size, lineHeight: size * 1.2 }]}>{value}</Text>
    </View>
  );
}

/** The hero: the glowing figure, viewfinder corners and gold leader lines to three size cards. */
function Hero({ width }: { width: number }) {
  // Everything is laid out on a 340-wide grid and scaled to the screen.
  const k = width / 340;
  const H = 380 * k;
  const figH = 372 * k;
  const figW = figH * FIG_RATIO;
  const figX = (width - figW) / 2;
  const figY = (H - figH) / 2;
  const at = ([fx, fy]: readonly [number, number]) => [figX + fx * figW, figY + fy * figH] as const;
  const chest = at(DOT.chest);
  const arm = at(DOT.arm);
  const thigh = at(DOT.thigh);

  const jacket = { left: 226 * k, top: chest[1] - 70 * k, w: 112 * k };
  const trousers = { left: 0, top: thigh[1] - 38 * k, w: 118 * k };
  const shirt = { left: 214 * k, top: arm[1] + 74 * k, w: 124 * k };
  const elbowX = shirt.left + shirt.w * 0.72;
  const gridW = width * 0.66;

  return (
    <View style={{ width, height: H, alignSelf: 'center' }}>
      <Svg width={width} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="45%" r="50%">
            <Stop offset="0" stopColor={GOLD} stopOpacity={0.22} />
            <Stop offset="0.6" stopColor={GOLD} stopOpacity={0.06} />
            <Stop offset="1" stopColor={GOLD} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={H * 0.46} rx={width * 0.42} ry={H * 0.5} fill="url(#glow)" />
      </Svg>
      <Image source={scanGrid} style={{ position: 'absolute', left: (width - gridW) / 2, top: H * 0.17, width: gridW, height: gridW * (900 / 772) }} resizeMode="contain" />
      <Image source={figure} style={{ position: 'absolute', left: figX, top: figY, width: figW, height: figH }} resizeMode="contain" accessibilityIgnoresInvertColors />
      <Svg width={width} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Chest to the jacket card. */}
        <Path d={`M${chest[0]} ${chest[1]}H${jacket.left}`} stroke={GOLD} strokeWidth={1.4} />
        {/* Thigh to the trousers card. */}
        <Path d={`M${trousers.left + trousers.w} ${thigh[1]}H${thigh[0]}`} stroke={GOLD} strokeWidth={1.4} />
        {/* Forearm out, then down to the shirt card. */}
        <Path d={`M${arm[0]} ${arm[1]}H${elbowX - 10 * k}Q${elbowX} ${arm[1]} ${elbowX} ${arm[1] + 10 * k}V${shirt.top}`} stroke={GOLD} strokeWidth={1.4} fill="none" />
        {[chest, thigh, arm].map(([x, y], i) => (
          <Circle key={i} cx={x} cy={y} r={4.2 * k} fill={GOLD_LIGHT} />
        ))}
      </Svg>
      <SizeCard label="JACKET" value="40R" style={{ left: jacket.left, top: jacket.top, width: jacket.w }} size={34 * k} />
      <SizeCard label="TROUSERS" value="34 × 32" style={{ left: trousers.left, top: trousers.top, width: trousers.w }} size={27 * k} />
      <SizeCard label="SHIRT" value="15.5 / 34" style={{ left: shirt.left, top: shirt.top, width: shirt.w }} size={25 * k} />
    </View>
  );
}

/** The gold call to action, with a camera badge. */
function GoldButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.cta, pressed && { opacity: 0.85 }]}>
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={GOLD_DEEP} />
            <Stop offset="0.45" stopColor={GOLD_LIGHT} />
            <Stop offset="1" stopColor={GOLD} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#gold)" />
      </Svg>
      <Text style={s.ctaText}>{label}</Text>
      <View style={s.ctaBadge}>
        <Svg width={22} height={22} viewBox="0 0 24 24">
          <Path d="M4 8.5A1.5 1.5 0 015.5 7h2l1.3-2h6.4l1.3 2h2A1.5 1.5 0 0120 8.5v9A1.5 1.5 0 0118.5 19h-13A1.5 1.5 0 014 17.5v-9z" fill={INK} />
          <Path d="M9.5 13h5M12.5 11l2 2-2 2" stroke={GOLD_LIGHT} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </View>
    </Pressable>
  );
}

/** Step marker: the first of four. */
function Steps() {
  return (
    <View style={s.steps} accessibilityLabel="Step 1 of 4">
      <View style={s.stepLine} />
      <View style={[s.dot, s.dotOn]} />
      <View style={s.dot} />
      <View style={s.dot} />
      <View style={s.dot} />
      <View style={s.stepLine} />
    </View>
  );
}

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // The figure takes what the header, words and button leave, so it all fits on short phones too.
  const short = height < 740;
  const room = height - insets.top - insets.bottom - (short ? 400 : 440);
  const heroW = Math.max(230, Math.min(width - space.lg * 2, 380, (room * 340) / 380));
  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <View style={s.top}>
        <View style={{ width: 52 }} />
        <Image source={logo} accessibilityLabel="Nyoni Couture" style={s.logo} resizeMode="contain" />
        <Pressable accessibilityRole="button" accessibilityLabel="Sign in" onPress={() => router.push('/sign-in')} hitSlop={8} style={s.account}>
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Circle cx={12} cy={8} r={4} stroke={TEXT} strokeWidth={1.7} fill="none" />
            <Path d="M4.5 20c1.3-3.6 4.2-5.5 7.5-5.5s6.2 1.9 7.5 5.5" stroke={TEXT} strokeWidth={1.7} fill="none" strokeLinecap="round" />
          </Svg>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <Steps />
        <Text style={[s.title, short && { fontSize: 32, lineHeight: 37 }]} accessibilityRole="header">
          Your suit size from two photos.
        </Text>
        <Text style={[s.body, short && { fontSize: 14.5, lineHeight: 20 }]}>No tape measure, no guessing. Stand in front of your camera to get your instant jacket and trouser size.</Text>
        <Hero width={heroW} />
      </ScrollView>
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <GoldButton label="Get my size" onPress={() => router.push('/basics')} />
        <Text style={s.signIn} accessibilityRole="link" onPress={() => router.push('/sign-in')}>
          I already have an account — Sign in
        </Text>
        <Text style={s.fine}>
          Free. No account required. By continuing, you agree to the{' '}
          <Link href="/legal/terms" style={s.link}>
            Terms
          </Link>{' '}
          &amp;{' '}
          <Link href="/legal/privacy" style={s.link}>
            Privacy Policy
          </Link>
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: INK },
  top: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  logo: { width: 132, height: 56 },
  account: { width: 52, height: 40, borderRadius: 20, backgroundColor: 'rgba(244,240,232,0.08)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(244,240,232,0.2)', alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: space.lg, paddingBottom: space.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  steps: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 4, marginBottom: space.md },
  stepLine: { width: 64, height: 1.5, backgroundColor: GOLD, opacity: 0.55 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: GOLD, opacity: 0.45 },
  dotOn: { width: 9, height: 9, borderRadius: 5, opacity: 1 },
  title: { fontFamily: serif, fontSize: 38, lineHeight: 44, color: TEXT, textAlign: 'center', letterSpacing: -0.3 },
  body: { fontSize: 15.5, lineHeight: 22, color: MUTED, marginTop: space.sm, textAlign: 'center', paddingHorizontal: 4 },
  card: {
    position: 'absolute',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(233,210,155,0.6)',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, overflow: 'hidden' },
  pillText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: INK },
  cardValue: { fontFamily: serif, color: TEXT, marginTop: 4 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: 6, width: '100%', maxWidth: 560, alignSelf: 'center' },
  cta: { height: 62, borderRadius: 31, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', shadowColor: GOLD, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  ctaText: { fontSize: 19, fontWeight: '700', color: INK },
  ctaBadge: { position: 'absolute', right: 8, width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(11,11,12,0.12)', alignItems: 'center', justifyContent: 'center' },
  signIn: { fontFamily: serif, color: GOLD, fontSize: 17, textAlign: 'center', paddingVertical: 10 },
  fine: { fontSize: 12.5, lineHeight: 18, color: 'rgba(244,240,232,0.55)', textAlign: 'center' },
  link: { textDecorationLine: 'underline', color: GOLD },
});
