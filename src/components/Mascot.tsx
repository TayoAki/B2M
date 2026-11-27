import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { haptic } from '../lib/haptics';
import { colors, radius, space } from '../theme';
import { NATIVE, useAnimatedValue } from './motion';

/**
 * Nia is the app's mascot: a millennial Black woman with natural hair, gold hoops
 * and a lime sweater, who reacts to how today is going.
 * happy: on track. cheer: just logged, or a great day. worried: nearly out.
 * over: past today's number. wave: saying hello.
 */
export type Mood = 'happy' | 'cheer' | 'worried' | 'over' | 'wave';

const SKIN = '#7B4B2A';
const SKIN_SHADE = '#693E22';
const HAIR = '#1F1512';
const HAIR_LIGHT = '#3A2A22';
const TOP = '#C8F169';
const TOP_SHADE = '#A9D645';
const GOLD = '#E9B949';
const LIP = '#4A1420';
const BLUSH = '#C4573F';
const INK = '#15150F';

export function Mascot({
  size = 96,
  mood = 'happy',
  bounceKey = 0,
  onPress,
}: {
  size?: number;
  mood?: Mood;
  /** Change this number to make Nia jump. */
  bounceKey?: number;
  onPress?: () => void;
}) {
  const k = size / 120;
  const bob = useAnimatedValue(0);
  const jump = useAnimatedValue(0);
  const blink = useAnimatedValue(1);
  const wave = useAnimatedValue(0);
  const arms = useAnimatedValue(mood === 'cheer' ? 1 : 0);

  // Idle breathing.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
        Animated.timing(bob, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob]);

  // Blinking at slightly irregular intervals.
  useEffect(() => {
    let alive = true;
    const run = () => {
      Animated.sequence([
        Animated.delay(2200 + Math.random() * 2600),
        Animated.timing(blink, { toValue: 0.1, duration: 70, useNativeDriver: NATIVE }),
        Animated.timing(blink, { toValue: 1, duration: 110, useNativeDriver: NATIVE }),
      ]).start(({ finished }) => {
        if (finished && alive) run();
      });
    };
    run();
    return () => {
      alive = false;
      blink.stopAnimation();
    };
  }, [blink]);

  // Arms go up for a cheer.
  useEffect(() => {
    Animated.spring(arms, { toValue: mood === 'cheer' ? 1 : 0, friction: 5, tension: 120, useNativeDriver: NATIVE }).start();
  }, [arms, mood]);

  // Waving loop.
  useEffect(() => {
    if (mood !== 'wave') {
      wave.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, { toValue: 1, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(wave, { toValue: 0, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(wave, { toValue: 1, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(wave, { toValue: 0, duration: 260, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.delay(1400),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [wave, mood]);

  const doJump = () => {
    jump.setValue(0);
    Animated.sequence([
      Animated.timing(jump, { toValue: 1, duration: 170, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }),
      Animated.spring(jump, { toValue: 0, friction: 3.2, tension: 150, useNativeDriver: NATIVE }),
    ]).start();
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    doJump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounceKey]);

  const translateY = Animated.add(
    bob.interpolate({ inputRange: [0, 1], outputRange: [0, -2 * k] }),
    jump.interpolate({ inputRange: [0, 1], outputRange: [0, -22 * k] }),
  );
  const scaleY = Animated.multiply(
    bob.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }),
    jump.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.9, 1.08] }),
  );
  const scaleX = jump.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.08, 0.95] });
  const shadowScale = jump.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] });

  const leftArm = arms.interpolate({ inputRange: [0, 1], outputRange: ['12deg', '150deg'] });
  const rightArm =
    mood === 'wave'
      ? wave.interpolate({ inputRange: [0, 1], outputRange: ['-135deg', '-165deg'] })
      : arms.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '-150deg'] });

  const sad = mood === 'worried' || mood === 'over';
  const closedHappy = mood === 'cheer';

  const body = (
    <View style={{ width: size, height: size }} accessible accessibilityRole="image" accessibilityLabel={`Nia, looking ${label(mood)}`}>
      <Animated.View style={[styles.shadow, { width: 64 * k, height: 8 * k, borderRadius: 4 * k, left: 28 * k, top: 110 * k, transform: [{ scaleX: shadowScale }] }]} />
      <Animated.View style={{ width: size, height: size, transform: [{ translateY }, { scaleX }, { scaleY }] }}>
        {/* Arms sit behind the body and pivot at the shoulder. */}
        <Animated.View style={[arm(k), { left: 25 * k, top: 90 * k, transformOrigin: 'top center', transform: [{ rotate: leftArm }] }]}>
          <View style={hand(k)} />
        </Animated.View>
        <Animated.View style={[arm(k), { left: 83 * k, top: 90 * k, transformOrigin: 'top center', transform: [{ rotate: rightArm }] }]}>
          <View style={hand(k)} />
        </Animated.View>

        <Svg width={size} height={size} viewBox="0 0 120 120" style={StyleSheet.absoluteFill}>
          {/* natural hair, behind the face */}
          <Circle cx="60" cy="40" r="33" fill={HAIR} />
          <Circle cx="31" cy="50" r="15" fill={HAIR} />
          <Circle cx="89" cy="50" r="15" fill={HAIR} />
          <Circle cx="38" cy="24" r="14" fill={HAIR} />
          <Circle cx="82" cy="24" r="14" fill={HAIR} />
          <Circle cx="60" cy="14" r="14" fill={HAIR} />
          {/* sweater */}
          <Path d="M26 116c0-20 14-30 34-30s34 10 34 30z" fill={TOP} />
          <Path d="M50 87q10 9 20 0l-2-3H52z" fill={TOP_SHADE} />
          {/* neck */}
          <Rect x="52" y="72" width="16" height="16" rx="6" fill={SKIN_SHADE} />
          {/* ears and gold hoops */}
          <Circle cx="37" cy="56" r="5" fill={SKIN} />
          <Circle cx="83" cy="56" r="5" fill={SKIN} />
          <Circle cx="36" cy="66" r="5" fill="none" stroke={GOLD} strokeWidth="2.200" />
          <Circle cx="84" cy="66" r="5" fill="none" stroke={GOLD} strokeWidth="2.200" />
          {/* face */}
          <Ellipse cx="60" cy="54" rx="23" ry="25" fill={SKIN} />
          {/* curls framing the forehead */}
          <Circle cx="44" cy="33" r="9" fill={HAIR} />
          <Circle cx="56" cy="29" r="9" fill={HAIR} />
          <Circle cx="68" cy="29" r="9" fill={HAIR} />
          <Circle cx="78" cy="34" r="8" fill={HAIR} />
          <Circle cx="48" cy="20" r="3" fill={HAIR_LIGHT} />
          <Circle cx="74" cy="16" r="3" fill={HAIR_LIGHT} />
          <Circle cx="88" cy="42" r="2.500" fill={HAIR_LIGHT} />
          {/* blush */}
          <Circle cx="44" cy="63" r="5" fill={BLUSH} opacity={0.55} />
          <Circle cx="76" cy="63" r="5" fill={BLUSH} opacity={0.55} />
          {/* brows */}
          {sad ? (
            <>
              <Path d="M43 47l10-4" stroke={INK} strokeWidth="2.600" strokeLinecap="round" />
              <Path d="M77 47l-10-4" stroke={INK} strokeWidth="2.600" strokeLinecap="round" />
            </>
          ) : (
            <>
              <Path d="M43 45q5-4 10-1" stroke={INK} strokeWidth="2.600" strokeLinecap="round" fill="none" />
              <Path d="M67 44q5-3 10 1" stroke={INK} strokeWidth="2.600" strokeLinecap="round" fill="none" />
            </>
          )}
          {/* eyes when squeezed shut with joy */}
          {closedHappy ? (
            <>
              <Path d="M44 56q5-7 10 0" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
              <Path d="M66 56q5-7 10 0" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
            </>
          ) : null}
          {/* mouth */}
          {mood === 'cheer' ? (
            <>
              <Path d="M51 66q9 13 18 0z" fill={LIP} />
              <Path d="M53.500 66.500h13q-6.500 4-13 0z" fill="#fff" />
            </>
          ) : mood === 'over' ? (
            <Path d="M53 72q7-6 14 0" stroke={LIP} strokeWidth="3" strokeLinecap="round" fill="none" />
          ) : mood === 'worried' ? (
            <Path d="M54 70h12" stroke={LIP} strokeWidth="3" strokeLinecap="round" />
          ) : (
            <Path d="M52 67q8 8 16 0" stroke={LIP} strokeWidth="3" strokeLinecap="round" fill="none" />
          )}
          {/* a bead of sweat when over */}
          {mood === 'over' ? <Path d="M90 60c3 5 4 7 4 9a4 4 0 01-8 0c0-2 1-4 4-9z" fill="#8FD3FF" /> : null}
        </Svg>

        {!closedHappy ? (
          <>
            <Animated.View style={[eye(k), { left: 45 * k, top: 49 * k, transform: [{ scaleY: blink }] }]}>
              <View style={glint(k)} />
            </Animated.View>
            <Animated.View style={[eye(k), { left: 67 * k, top: 49 * k, transform: [{ scaleY: blink }] }]}>
              <View style={glint(k)} />
            </Animated.View>
          </>
        ) : null}
      </Animated.View>
    </View>
  );

  if (!onPress) return body;
  return (
    <Pressable
      testID="mascot"
      accessibilityRole="button"
      accessibilityLabel="Nia"
      accessibilityHint="Tap to say hi"
      onPress={() => {
        haptic.poke();
        doJump();
        onPress();
      }}
    >
      {body}
    </Pressable>
  );
}

const label = (m: Mood) =>
  ({ happy: 'happy', cheer: 'delighted', worried: 'a little worried', over: 'stressed', wave: 'friendly' })[m];

const arm = (k: number) => ({
  position: 'absolute' as const,
  width: 12 * k,
  height: 24 * k,
  borderRadius: 6 * k,
  backgroundColor: TOP_SHADE,
});
const hand = (k: number) => ({
  position: 'absolute' as const,
  width: 12 * k,
  height: 11 * k,
  borderRadius: 6 * k,
  bottom: -3 * k,
  backgroundColor: SKIN,
});
const eye = (k: number) => ({
  position: 'absolute' as const,
  width: 8 * k,
  height: 11 * k,
  borderRadius: 5 * k,
  backgroundColor: INK,
});
const glint = (k: number) => ({
  position: 'absolute' as const,
  width: 3 * k,
  height: 3 * k,
  borderRadius: 2 * k,
  backgroundColor: '#fff',
  left: 1.5 * k,
  top: 2 * k,
});

/** Nia with a speech bubble. The bubble pops whenever the message changes. */
export function MascotSays({
  message,
  mood,
  bounceKey,
  onPress,
  dark,
}: {
  message: string;
  mood: Mood;
  bounceKey?: number;
  onPress?: () => void;
  dark?: boolean;
}) {
  const pop = useAnimatedValue(1);
  useEffect(() => {
    pop.setValue(0.85);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 160, useNativeDriver: NATIVE }).start();
  }, [pop, message]);
  return (
    <View style={styles.says}>
      <Mascot size={84} mood={mood} bounceKey={bounceKey} onPress={onPress} />
      <Animated.View
        style={[
          styles.bubble,
          dark && { backgroundColor: 'rgba(255,255,255,0.1)' },
          { transformOrigin: 'left center', transform: [{ scale: pop }] },
        ]}
      >
        <View style={[styles.tail, dark && { backgroundColor: '#2C2C26' }]} />
        <Text testID="mascot-message" style={[styles.bubbleText, dark && { color: '#fff' }]}>
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { position: 'absolute', backgroundColor: 'rgba(21,21,15,0.14)' },
  says: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bubble: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
  },
  tail: {
    position: 'absolute',
    left: -5,
    top: '50%',
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: colors.card,
    transform: [{ rotate: '45deg' }],
  },
  bubbleText: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: colors.ink },
});
