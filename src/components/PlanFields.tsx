import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ordinal } from '../lib/budget';
import { colors, radius, space } from '../theme';
import { Label, tap } from './ui';

export const CURRENCIES = ['$', '€', '£', '¥', '₹', 'kr', 'R$', 'A$', 'C$'];

export function CurrencyPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Label>Currency</Label>
      <View style={styles.wrap}>
        {CURRENCIES.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={`Currency ${c}`}
            accessibilityState={{ selected: value === c }}
            onPress={() => {
              tap();
              onChange(c);
            }}
            style={[styles.cell, { minWidth: 52 }, value === c && styles.on]}
          >
            <Text style={[styles.text, value === c && { color: '#fff' }]}>{c}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function PaydayPicker({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  const days = Array.from({ length: 28 }, (_, i) => i + 1);
  return (
    <View style={{ gap: space.xs }}>
      <Label>Payday each month</Label>
      <View style={styles.wrap}>
        {days.map((d) => (
          <Pressable
            key={d}
            testID={`payday-${d}`}
            accessibilityRole="button"
            accessibilityLabel={`The ${ordinal(d)}`}
            accessibilityState={{ selected: value === d }}
            onPress={() => {
              tap();
              onChange(d);
            }}
            style={[styles.cell, styles.day, value === d && styles.on]}
          >
            <Text style={[styles.text, value === d && { color: '#fff' }]}>{d}</Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Last day of the month"
          accessibilityState={{ selected: value === 31 }}
          onPress={() => {
            tap();
            onChange(31);
          }}
          style={[styles.cell, { paddingHorizontal: 14 }, value === 31 && styles.on]}
        >
          <Text style={[styles.text, value === 31 && { color: '#fff' }]}>Last day</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: {
    height: 42,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: { width: 42 },
  on: { backgroundColor: colors.ink, borderColor: colors.ink },
  text: { fontSize: 15, fontWeight: '600', color: colors.ink },
});
