import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Chips, Tip } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Card, Label } from '../components/ui';
import { fmt } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { baseline } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function BaselineScreen() {
  const { state, updateTools } = useStore();
  const money = (c: number) => fmt(Math.round(c / 100) * 100, state.settings.currency, { trim: true });
  const b = baseline(state);
  const total = Math.max(1, b.takeHome);

  return (
    <RouteSheet title="What your life costs">
      <MascotSays
        compact
        mood={b.gap >= 0 ? 'happy' : 'worried'}
        message={
          b.gap >= 0
            ? `Your pay covers your life and your goals, with ${money(b.gap)} a month to spare.`
            : `You are ${money(-b.gap)} a month short of the life you have planned. Earn more or trim the plan.`
        }
      />
      <Card style={{ gap: space.sm }}>
        <Label>You need to earn about</Label>
        <Text testID="baseline-year" style={styles.big}>
          {money(b.beforeTaxYear)} a year
        </Text>
        <Text style={type.sub}>
          before tax, or {money(b.takeHome)} a month take-home. You bring home {money(b.current)} a month now.
        </Text>
        <View style={styles.stack}>
          {b.rows.map((r) => (
            <View key={r.id} style={{ flex: r.amount / total, backgroundColor: r.color }} />
          ))}
        </View>
        {b.rows.map((r) => (
          <View key={r.id} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: r.color }]} />
            <Text style={[type.body, { flex: 1 }]}>{r.label}</Text>
            <Text style={styles.amount}>{money(r.amount)}</Text>
          </View>
        ))}
        <View style={[styles.row, { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm }]}>
          <Text style={[type.body, { flex: 1, fontWeight: '800' }]}>Take-home needed each month</Text>
          <Text style={styles.amount}>{money(b.takeHome)}</Text>
        </View>
      </Card>

      <View style={{ gap: space.sm }}>
        <Label>Roughly how much goes to tax?</Label>
        <Chips
          testPrefix="tax"
          options={[15, 22, 30].map((t) => ({ id: t, label: `${t}%` }))}
          value={state.tools.taxRate}
          onChange={(t) => updateTools((x) => ({ ...x, taxRate: t }))}
        />
        <Text style={[type.sub, { fontSize: 13 }]}>A rough guess is fine. A tax professional can give you the real number.</Text>
      </View>

      {state.tools.debts.length ? (
        <Pressable
          testID="baseline-debt"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: state.tools.includeDebtMins }}
          onPress={() => {
            haptic.select();
            updateTools((x) => ({ ...x, includeDebtMins: !x.includeDebtMins }));
          }}
          style={styles.toggle}
        >
          <Ionicons name={state.tools.includeDebtMins ? 'checkbox' : 'square-outline'} size={22} color={colors.ink} />
          <Text style={[type.body, { flex: 1 }]}>Count debt minimums (turn off if they are already bills)</Text>
        </Pressable>
      ) : null}
      <Tip>
        Work backward from the life you want, not forward from the pay you have. If the gap is big, it tells you how
        much your side income needs to make.
      </Tip>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 32, fontWeight: '800', color: colors.ink, letterSpacing: -1 },
  stack: { flexDirection: 'row', height: 14, borderRadius: radius.pill, overflow: 'hidden', marginVertical: space.sm, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  amount: { fontSize: 16, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.card, borderRadius: radius.md, padding: space.md },
});
