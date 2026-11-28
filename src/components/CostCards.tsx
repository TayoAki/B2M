import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmt, paychecksPerMonth } from '../lib/budget';
import { monthlyCosts, type CostLine } from '../lib/costs';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Mascot, type Mood } from './Mascot';

/**
 * What a month costs you: the least you can get by on, this month's forecast, and life the way
 * you live it now. Tap a card to see what is in it. `plan` hides the forecast (nothing logged yet).
 */
export function CostCards({ plan }: { plan?: boolean }) {
  const { state } = useStore();
  const c = monthlyCosts(state);
  const cur = state.settings.currency;
  const money = (x: number) => fmt(x, cur, { trim: true });
  const takeHome = Math.round(state.settings.incomeCents * paychecksPerMonth(state.settings.pay));
  const counted = c.days >= 7;
  const share = (x: number) => (takeHome > 0 ? ` That is ${Math.round((x / takeHome) * 100)}% of what you take home.` : '');

  if (c.getBy === 0 && c.beYou === 0) return null;
  return (
    <View testID="cost-cards" style={{ gap: space.sm }}>
      <Animated.View entering={FadeInDown.duration(300)}>
        <CostCard
          id="getby"
          title="Cost to get by"
          cents={c.getBy}
          money={money}
          sub={`The least a month can cost.${share(c.getBy)}`}
          lines={c.getByLines}
          bg={colors.coralSoft}
          mood="worried"
          tilt="-1.5deg"
        />
      </Animated.View>
      {!plan && counted ? (
        <Animated.View entering={FadeInDown.delay(150).duration(300)}>
          <View
            testID="cost-month"
            style={[
              styles.card,
              {
                backgroundColor: colors.iceSoft,
                transform: [{ rotate: '1deg' }],
              },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.title}>{c.month.name} forecast</Text>
              <Text style={styles.amount}>{money(c.month.forecast)}</Text>
              <Text style={styles.sub}>About {money(c.month.weekly)} a week on spending, plus your bills</Text>
              <Text style={[styles.sub, { fontWeight: '700', marginTop: 6 }]}>
                {money(c.month.spent)} spent · day {c.month.day} of {c.month.days}
              </Text>
            </View>
            <Mascot size={72} mood="happy" />
          </View>
        </Animated.View>
      ) : null}
      <Animated.View entering={FadeInDown.delay(300).duration(300)}>
        <CostCard
          id="beyou"
          title="Cost to be you"
          cents={c.beYou}
          money={money}
          sub={`A month the way you live now, saving included.${share(c.beYou)}`}
          lines={c.beYouLines}
          bg={colors.greenSoft}
          mood="cheer"
          tilt="-0.5deg"
        />
      </Animated.View>
      {!counted ? (
        <Text testID="cost-early" style={[type.sub, { fontSize: 13 }]}>
          Bills and savings only for now. After a week of logging I add groceries, getting around and the rest
          {plan ? '' : `, and a forecast for ${c.month.name}`}.
        </Text>
      ) : null}
    </View>
  );
}

function CostCard(p: { id: string; title: string; cents: number; money: (c: number) => string; sub: string; lines: CostLine[]; bg: string; mood: Mood; tilt: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable
      testID={`cost-${p.id}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${p.title}, ${p.money(p.cents)} a month`}
      onPress={() => {
        haptic.select();
        setOpen(!open);
      }}
      style={[styles.card, { backgroundColor: p.bg, transform: [{ rotate: p.tilt }] }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={styles.title}>{p.title}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.ink} />
        </View>
        <Text style={styles.amount}>
          {p.money(p.cents)}
          <Text style={styles.per}> a month</Text>
        </Text>
        <Text style={styles.sub}>{p.sub}</Text>
        {open ? (
          <View testID={`cost-${p.id}-lines`} style={{ gap: 4, marginTop: space.sm }}>
            {p.lines.map((l) => (
              <View
                key={l.label}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: space.sm,
                }}
              >
                <Text style={[styles.sub, { flex: 1 }]}>{l.label}</Text>
                <Text style={[styles.sub, { fontWeight: '700', fontVariant: ['tabular-nums'] }]}>{p.money(l.cents)}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <Mascot size={72} mood={p.mood} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.ink },
  amount: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -1,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  per: { fontSize: 15, fontWeight: '600', letterSpacing: 0, color: colors.sub },
  sub: { fontSize: 14, color: colors.ink, opacity: 0.8, lineHeight: 19 },
});
