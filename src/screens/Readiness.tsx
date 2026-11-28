import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MascotSays } from '../components/Mascot';
import { Ring } from '../components/Ring';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Label } from '../components/ui';
import { fmt, runway } from '../lib/budget';
import { readiness } from '../lib/business';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function Readiness() {
  const { state, updateBusiness } = useStore();
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  const [now] = useState(() => Date.now());
  if (!state.business) {
    return (
      <RouteSheet title="Ready to go full-time?">
        <Text style={type.body}>This works once your business is set up: its name, what you sell and a typical price.</Text>
        <Button testID="setup-business" title="Set up my business" onPress={() => router.replace('/business')} />
      </RouteSheet>
    );
  }
  const cushion = runway(state);
  const items = readiness(state.business, {
    now,
    monthlyNeed: Math.round((cushion.dailyCost * 30.44) / 100) * 100,
    cushionDays: cushion.days,
    money,
  });
  const passed = items.filter((i) => i.passed).length;
  const verdict =
    passed === items.length
      ? 'Ready when you are. You have built the base.'
      : passed >= 4
        ? 'Getting close. Knock out the rest before you hand in notice.'
        : passed >= 2
          ? 'Keep building on the side. Your job is funding the business for now.'
          : 'Not yet. Test it with real customers while you still have a paycheck.';

  const toggle = (key: 'health' | 'backup') => {
    haptic.select();
    updateBusiness((b) => {
      const r = b.readiness ?? { health: false, backup: false };
      return { ...b, readiness: { ...r, [key]: !r[key] } };
    });
  };

  return (
    <RouteSheet title="Ready to go full-time?">
      <MascotSays compact mood={passed === items.length ? 'cheer' : passed >= 4 ? 'happy' : 'worried'} message={verdict} />
      <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.lg }}>
        <Ring size={170} stroke={16} track={colors.chip} total={items.length} segments={[{ value: passed, color: colors.accent }]}>
          <Text testID="ready-score" style={styles.score}>
            {passed}/{items.length}
          </Text>
          <Text style={type.sub}>checks passed</Text>
        </Ring>
        <Text style={[type.sub, { textAlign: 'center' }]}>
          Based on the last three months of {state.business.name}, your cost of living and your savings.
        </Text>
      </Card>

      <View style={{ gap: space.sm }}>
        <Label>The checks</Label>
        <Card style={{ paddingVertical: 4 }}>
          {items.map((it, i) => {
            const body = (
              <View style={[styles.row, i < items.length - 1 && styles.border]}>
                <Ionicons
                  name={it.passed ? 'checkmark-circle' : it.manual ? 'ellipse-outline' : 'close-circle-outline'}
                  size={26}
                  color={it.passed ? colors.accent : colors.faint}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{it.title}</Text>
                  <Text style={[type.sub, { fontSize: 13, lineHeight: 18 }]}>{it.detail}</Text>
                  {it.progress !== undefined && !it.passed ? (
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${Math.max(2, it.progress * 100)}%` }]} />
                    </View>
                  ) : null}
                  {it.manual ? (
                    <Text style={[styles.tapHint, it.passed && { color: colors.accent }]}>{it.passed ? 'Done. Tap to undo' : 'Tap when this is sorted'}</Text>
                  ) : null}
                </View>
              </View>
            );
            return it.manual ? (
              <Pressable
                key={it.id}
                testID={`ready-${it.id}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: it.passed }}
                onPress={() => toggle(it.manual!)}
              >
                {body}
              </Pressable>
            ) : (
              <View key={it.id}>{body}</View>
            );
          })}
        </Card>
      </View>
      <Text style={[type.sub, { fontSize: 13 }]}>
        Keeping your job while the business grows is a strategy, not a failure. This check is a guide, not financial
        advice.
      </Text>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  score: { fontSize: 40, fontWeight: '800', color: colors.ink, letterSpacing: -1 },
  row: { flexDirection: 'row', gap: space.md, paddingVertical: 14, alignItems: 'flex-start' },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.chip, overflow: 'hidden', marginTop: 4 },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.strong },
  tapHint: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 2 },
});
