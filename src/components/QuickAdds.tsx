import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fmt } from '../lib/budget';
import { categoryById } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { quickAdds, quickKey, type QuickAdd } from '../lib/quickadd';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { Confirm, Label } from './ui';

/**
 * One tap logs something you buy often, with Undo. Long-press to remove it.
 * `onPick` replaces logging, for the expense sheet where a tap fills the form instead.
 */
export function QuickAdds({ onPick, title = 'Quick add' }: { onPick?: (q: QuickAdd) => void; title?: string }) {
  const { state, addExpense, updateSettings } = useStore();
  const list = quickAdds(state);
  const [removing, setRemoving] = useState<QuickAdd | null>(null);
  if (!list.length) return null;
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });

  return (
    <View style={{ gap: space.sm }}>
      {title ? <Label>{title}</Label> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
        {list.map((q) => {
          const c = categoryById(q.category);
          return (
            <Pressable
              key={q.id}
              testID={`quick-${q.label}`}
              accessibilityRole="button"
              accessibilityLabel={`${onPick ? 'Use' : 'Log'} ${q.label}, ${money(q.amountCents)}`}
              accessibilityHint="Long press to remove"
              onPress={() => {
                if (onPick) {
                  haptic.select();
                  onPick(q);
                  return;
                }
                haptic.success();
                addExpense({ amountCents: q.amountCents, category: q.category, note: q.note, ts: new Date().getTime() });
              }}
              onLongPress={() => setRemoving(q)}
              style={({ pressed }) => [styles.chip, pressed && { transform: [{ scale: 0.96 }] }]}
            >
              <View style={[styles.dot, { backgroundColor: c.color + '26' }]}>
                <Ionicons name={c.icon} size={14} color={c.color} />
              </View>
              <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {q.label}
              </Text>
              <Text style={styles.amount} maxFontSizeMultiplier={1.3}>{money(q.amountCents)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Confirm
        visible={!!removing}
        title={`Remove ${removing?.label ?? ''}?`}
        message={removing?.learned ? 'It will not be suggested again. Your past spending stays.' : 'It comes off your quick adds. Your past spending stays.'}
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const q = removing!;
          setRemoving(null);
          if (q.learned) updateSettings({ hiddenQuickAdds: [...(state.settings.hiddenQuickAdds ?? []), quickKey(q)] });
          else updateSettings({ quickAdds: (state.settings.quickAdds ?? []).filter((x) => x.id !== q.id) });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingRight: space.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingLeft: 6, paddingRight: 14, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, maxWidth: 240 },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  label: { ...type.body, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  amount: { fontSize: 15, fontWeight: '700', color: colors.sub, fontVariant: ['tabular-nums'] },
});
