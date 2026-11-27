import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FEATURE_LIST, Features } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { colors, radius, space, type } from '../theme';

/** Budgeting is always on; everything else is yours to switch on, now or later in Settings. */
export function FeaturePicker({ value, onChange }: { value: Features; onChange: (f: Features) => void }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={[styles.card, styles.on, { opacity: 0.9 }]}>
        <Ionicons name="wallet-outline" size={24} color={colors.onStrong} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '800', color: colors.onStrong }]}>Everyday budgeting</Text>
          <Text style={[type.sub, { color: colors.onStrong, opacity: 0.75 }]}>Your daily number, bills, goals and the money toolkit. Always on.</Text>
        </View>
        <Ionicons name="checkmark-circle" size={24} color={colors.lime} />
      </View>
      {FEATURE_LIST.map((f) => {
        const on = value[f.id];
        return (
          <Pressable
            key={f.id}
            testID={`feature-${f.id}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={f.title}
            onPress={() => {
              haptic.select();
              onChange({ ...value, [f.id]: !on });
            }}
            style={({ pressed }) => [styles.card, on && styles.on, pressed && { transform: [{ scale: 0.98 }] }]}
          >
            <Ionicons name={f.icon} size={24} color={on ? colors.onStrong : colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '800' }, on && { color: colors.onStrong }]}>{f.title}</Text>
              <Text style={[type.sub, on && { color: colors.onStrong, opacity: 0.75 }]}>{f.body}</Text>
            </View>
            <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.lime : colors.faint} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  on: { backgroundColor: colors.strong, borderColor: colors.strong },
});
