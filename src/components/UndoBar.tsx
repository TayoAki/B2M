import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmt } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space } from '../theme';
import { NATIVE, useAnimatedValue } from './motion';

const SHOW_MS = 6000;

/** "Logged $12.50 · Undo" for a few seconds after each purchase, so a slip is one tap to fix. */
export function UndoBar() {
  const { state, lastAdded, deleteExpense } = useStore();
  const insets = useSafeAreaInsets();
  const slide = useAnimatedValue(0);
  const [hidden, setHidden] = useState<string | null>(null);
  const visible = !!lastAdded && hidden !== lastAdded.id && state.expenses.some((e) => e.id === lastAdded.id);

  useEffect(() => {
    if (!visible || !lastAdded) return;
    Animated.spring(slide, { toValue: 1, friction: 7, tension: 90, useNativeDriver: NATIVE }).start();
    const t = setTimeout(() => {
      Animated.timing(slide, { toValue: 0, duration: 200, useNativeDriver: NATIVE }).start(() => setHidden(lastAdded.id));
    }, SHOW_MS);
    return () => clearTimeout(t);
  }, [visible, lastAdded, slide]);

  if (!visible || !lastAdded) return null;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { bottom: Math.max(insets.bottom, 10) + 78, opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] },
      ]}
    >
      <View style={styles.bar}>
        <Text style={styles.text}>Logged {fmt(lastAdded.amountCents, state.settings.currency)}</Text>
        <Pressable
          testID="undo"
          accessibilityRole="button"
          accessibilityLabel="Undo"
          hitSlop={10}
          onPress={() => {
            haptic.thud();
            deleteExpense(lastAdded.id);
            setHidden(lastAdded.id);
          }}
        >
          <Text style={styles.undo}>Undo</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.strong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 14,
  },
  text: { color: colors.onStrong, fontSize: 15, fontWeight: '600' },
  undo: { color: colors.lime, fontSize: 15, fontWeight: '800' },
});
