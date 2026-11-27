import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme';
import { haptic } from '../lib/haptics';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];

/** Applies a key press to an amount string like "12.5". */
export function applyKey(value: string, key: string) {
  if (key === 'del') return value.slice(0, -1);
  if (key === '.') return value.includes('.') ? value : (value || '0') + '.';
  const [whole, frac] = value.split('.');
  if (frac !== undefined && frac.length >= 2) return value;
  if (frac === undefined && whole.length >= 6) return value;
  if (value === '0') return key;
  return value + key;
}

export function Keypad({ onKey }: { onKey: (key: string) => void }) {
  return (
    <View style={styles.grid}>
      {KEYS.map((k) => (
        <Pressable
          key={k}
          testID={`key-${k}`}
          accessibilityRole="button"
          accessibilityLabel={k === 'del' ? 'Delete' : k === '.' ? 'Decimal point' : k}
          onPress={() => {
            haptic.key();
            onKey(k);
          }}
          style={({ pressed }) => [styles.key, pressed && { backgroundColor: colors.line, transform: [{ scale: 0.94 }] }]}
        >
          {k === 'del' ? (
            <Ionicons name="backspace-outline" size={26} color={colors.ink} />
          ) : (
            <Text style={styles.keyText} maxFontSizeMultiplier={1.2}>{k}</Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  key: {
    width: '31.5%',
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: { fontSize: 24, fontWeight: '600', color: colors.ink },
});
