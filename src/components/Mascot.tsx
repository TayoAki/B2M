import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { IconName } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { colors, radius, space } from '../theme';
import { NATIVE, useAnimatedValue } from './motion';

/**
 * Nia is the app's mascot. She is a single illustration (assets/mascot.png), so her
 * mood shows through motion and a small badge rather than a change of expression.
 * happy: on track. cheer: just logged, or a great day. worried: nearly out.
 * over: past today's number. wave: saying hello.
 */
export type Mood = 'happy' | 'cheer' | 'worried' | 'over' | 'wave';

const ART = require('../../assets/mascot.png');
const RATIO = 407 / 640;

const BADGE: Record<Mood, { icon: IconName; color: string; bg: string } | null> = {
  happy: null,
  wave: { icon: 'hand-left', color: '#B7791F', bg: '#FDF1C7' },
  cheer: { icon: 'sparkles', color: '#B7791F', bg: '#FDF1C7' },
  worried: { icon: 'alert', color: '#B45309', bg: '#FFE8C2' },
  over: { icon: 'trending-down', color: colors.onCoral, bg: colors.coral },
};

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
  const bob = useAnimatedValue(0);
  const jump = useAnimatedValue(0);
  const tilt = useAnimatedValue(0);
  const badge = useAnimatedValue(0);

  // Idle breathing.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
        Animated.timing(bob, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob]);

  // Each mood has its own movement: a friendly sway, a happy wiggle, or a head shake.
  useEffect(() => {
    const to = (v: number, d: number) =>
      Animated.timing(tilt, { toValue: v, duration: d, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE });
    let anim: Animated.CompositeAnimation;
    if (mood === 'wave') {
      anim = Animated.loop(Animated.sequence([to(1, 380), to(-1, 380), to(1, 380), to(0, 300), Animated.delay(1600)]));
    } else if (mood === 'cheer') {
      anim = Animated.sequence([to(1, 110), to(-1, 110), to(1, 110), to(-1, 110), to(0, 110)]);
    } else if (mood === 'over') {
      anim = Animated.sequence([to(-0.7, 90), to(0.7, 90), to(-0.7, 90), to(0.7, 90), to(0, 90)]);
    } else if (mood === 'worried') {
      anim = to(-0.6, 400);
    } else {
      anim = to(0, 300);
    }
    anim.start();
    return () => anim.stop();
  }, [tilt, mood]);

  // The mood badge pops in whenever the mood changes.
  useEffect(() => {
    badge.setValue(0);
    Animated.spring(badge, { toValue: 1, friction: 4.5, tension: 170, useNativeDriver: NATIVE }).start();
  }, [badge, mood]);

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
    bob.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.02] }),
    jump.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.16] }),
  );
  const scaleY = Animated.multiply(
    bob.interpolate({ inputRange: [0, 1], outputRange: [1, 1.015] }),
    jump.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.94, 1.05] }),
  );
  const scaleX = jump.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.05, 0.97] });
  const rotate = tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-5deg', '5deg'] });

  const b = BADGE[mood];
  const badgeSize = Math.max(20, size * 0.3);

  const body = (
    <View
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Nia, looking ${label(mood)}`}
    >
      <Animated.View style={{ transformOrigin: 'bottom center', transform: [{ translateY }, { rotate }, { scaleX }, { scaleY }] }}>
        <Image source={ART} style={{ height: size, width: size * RATIO }} resizeMode="contain" />
      </Animated.View>
      {b ? (
        <Animated.View
          style={[
            styles.badge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
              backgroundColor: b.bg,
              opacity: badge.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [{ scale: badge }],
            },
          ]}
        >
          <Ionicons name={b.icon} size={badgeSize * 0.58} color={b.color} />
        </Animated.View>
      ) : null}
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
  ({ happy: 'happy', cheer: 'delighted', worried: 'a little worried', over: 'concerned', wave: 'friendly' })[m];

/** Nia with a speech bubble. The bubble pops whenever the message changes. */
export function MascotSays({
  message,
  mood,
  bounceKey,
  onPress,
  dark,
  compact,
}: {
  message: string;
  mood: Mood;
  bounceKey?: number;
  onPress?: () => void;
  dark?: boolean;
  /** A smaller Nia for tool screens, where the content should lead. */
  compact?: boolean;
}) {
  const pop = useAnimatedValue(1);
  useEffect(() => {
    pop.setValue(0.85);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 160, useNativeDriver: NATIVE }).start();
  }, [pop, message]);
  return (
    <View style={styles.says}>
      <Mascot size={compact ? 64 : 104} mood={mood} bounceKey={bounceKey} onPress={onPress} />
      <Animated.View
        style={[
          styles.bubble,
          dark && { backgroundColor: 'rgba(255,255,255,0.1)' },
          { transformOrigin: 'left center', transform: [{ scale: pop }] },
        ]}
      >
        <View style={[styles.tail, dark && { backgroundColor: '#2C2C26' }]} />
        <Text testID="mascot-message" style={[styles.bubbleText, compact && { fontSize: 14, lineHeight: 19 }, dark && { color: colors.onStrong }]} maxFontSizeMultiplier={1.4}>
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.card,
  },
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
