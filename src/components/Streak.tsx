import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { haptic } from '../lib/haptics';
import { streakInfo } from '../lib/streak';
import { MILESTONES } from '../lib/streakData';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { Mascot } from './Mascot';
import { NATIVE, useAnimatedValue } from './motion';
import { Button } from './ui';

export const FLAME = colors.flameIcon;

/** Flame and day count. Glows when today is done, greys out and pulses when the streak is at risk. */
export function StreakPill() {
  const { state } = useStore();
  const s = streakInfo(state.streak);
  const pulse = useAnimatedValue(1);
  useEffect(() => {
    if (!s.atRisk) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, s.atRisk]);
  return (
    <Pressable
      testID="streak-pill"
      accessibilityRole="button"
      accessibilityLabel={`${s.current} day streak${s.atRisk ? ', at risk today' : ''}`}
      onPress={() => {
        haptic.select();
        router.push('/streak');
      }}
      style={[styles.pill, s.activeToday && { backgroundColor: colors.flameSoft }]}
    >
      <Animated.View style={{ transform: [{ scale: pulse }] }}>
        <Ionicons name="flame" size={20} color={s.activeToday ? FLAME : colors.faint} />
      </Animated.View>
      <Text style={[styles.pillText, s.activeToday && { color: colors.flame }]} maxFontSizeMultiplier={1.3}>{s.current}</Text>
    </Pressable>
  );
}

/** Full-screen celebration when a streak reaches a milestone. */
export function StreakCelebration() {
  const { state, celebrate } = useStore();
  const s = streakInfo(state.streak);
  const hit = [...MILESTONES].reverse().find((m) => m <= s.current && m > state.streak.celebrated);
  const visible = !!hit && s.activeToday;
  const pop = useAnimatedValue(0);
  useEffect(() => {
    if (!visible) return;
    haptic.success();
    setTimeout(() => haptic.thud(), 250);
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 90, useNativeDriver: NATIVE }).start();
  }, [visible, pop]);
  if (!visible || !hit) return null;
  const earnedFreeze = hit % 7 === 0;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => celebrate(hit)}>
      <View style={styles.scrim}>
        <View style={styles.card}>
          <Animated.View style={{ transform: [{ scale: pop }], alignItems: 'center' }}>
            <Ionicons name="flame" size={96} color={FLAME} />
            <Text testID="celebrate-count" style={styles.count}>
              {hit}
            </Text>
          </Animated.View>
          <Text style={[type.title, { textAlign: 'center', marginTop: -space.sm }]}>day streak!</Text>
          <Text style={[type.sub, { textAlign: 'center', fontSize: 16, lineHeight: 22 }]}>
            {hit >= 30
              ? 'A whole month of knowing where your money goes. That is rare.'
              : hit >= 7
                ? 'A full week of showing up for your money.'
                : 'Three days in a row. This is how habits start.'}
            {earnedFreeze ? ' You earned a streak freeze, so one missed day will not break it.' : ''}
          </Text>
          <Mascot size={110} mood="cheer" />
          <Button testID="celebrate-close" title="Keep it going" onPress={() => celebrate(hit)} style={{ alignSelf: 'stretch' }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, height: 44, borderRadius: radius.pill, backgroundColor: colors.card },
  pillText: { fontSize: 17, fontWeight: '800', color: colors.sub, fontVariant: ['tabular-nums'] },
  scrim: { flex: 1, backgroundColor: 'rgba(21,21,15,0.6)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  card: { backgroundColor: colors.card, borderRadius: radius.lg + 6, padding: space.lg, alignItems: 'center', gap: space.md, width: '100%', maxWidth: 380 },
  count: { fontSize: 64, fontWeight: '900', color: colors.flame, letterSpacing: -2, marginTop: -8 },
});
