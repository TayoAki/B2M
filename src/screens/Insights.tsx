import React from 'react';
import { Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FadeInUp, useGrow } from '../components/motion';
import { Ring } from '../components/Ring';
import { Card, CategoryIcon, EmptyState, Label, Money } from '../components/ui';
import { addDays, computeBudget, diffDays, fmt, shortDate, startOfDay } from '../lib/budget';
import { CATEGORIES } from '../lib/categories';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

const BAR_H = 96;

export function Insights() {
  const { state } = useStore();
  const currency = state.settings.currency;
  const now = new Date();
  const b = computeBudget(state, now);

  const { byCat, byDay } = (() => {
    const cat = new Map<string, number>();
    const day = new Array<number>(b.daysTotal).fill(0);
    for (const e of state.expenses) {
      if (e.ts < b.start.getTime() || e.ts >= b.end.getTime()) continue;
      cat.set(e.category, (cat.get(e.category) ?? 0) + e.amountCents);
      day[diffDays(b.start, new Date(e.ts))] += e.amountCents;
    }
    const byCat = CATEGORIES.map((c) => ({ c, total: cat.get(c.id) ?? 0 }))
      .filter((x) => x.total > 0)
      .sort((a, z) => z.total - a.total);
    return { byCat, byDay: day };
  })();

  const grow = useGrow(800, 150);
  const todayIdx = diffDays(b.start, startOfDay(now));
  const elapsed = todayIdx + 1;
  const avg = Math.round(b.spentCycle / elapsed);
  const max = Math.max(b.baseDaily, ...byDay, 1);
  const baseY = (Math.max(0, b.baseDaily) / max) * BAR_H;

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View>
        <Text style={type.sub}>
          {shortDate(b.start)} to {shortDate(addDays(b.end, -1))}
        </Text>
        <Text style={type.title}>This cycle</Text>
      </View>

      {b.spentCycle === 0 ? (
        <Card>
          <EmptyState
            title="Nothing to show yet"
            body="Once you log some spending you will see where it goes and how each day compares to your number."
          />
        </Card>
      ) : (
        <>
          <Card style={{ alignItems: 'center', paddingVertical: space.lg, gap: space.md }}>
            <Ring
              size={200}
              stroke={22}
              track={colors.chip}
              total={b.spentCycle}
              segments={byCat.map((x) => ({ value: x.total, color: x.c.color }))}
            >
              <Text style={type.label}>Spent</Text>
              <Money cents={b.spentCycle} currency={currency} size={34} />
              <Text style={type.sub}>of {fmt(Math.max(0, b.spendable), currency, { trim: true })}</Text>
            </Ring>
            <View style={styles.twoStats}>
              <View style={styles.statBox}>
                <Text style={styles.statValue}>{fmt(avg, currency)}</Text>
                <Text style={type.sub}>Average per day</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, b.leftCycle < 0 && { color: colors.coral }]}>
                  {fmt(b.leftCycle, currency)}
                </Text>
                <Text style={type.sub}>Left until payday</Text>
              </View>
            </View>
          </Card>

          <FadeInUp delay={80} style={{ gap: space.sm }}>
            <Label>Day by day</Label>
            <Card>
              <View style={{ height: BAR_H, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
                <View style={[styles.baseline, { bottom: baseY }]} />
                {byDay.map((v, i) => (
                  <Animated.View
                    key={i}
                    style={{
                      flex: 1,
                      height: Animated.multiply(grow, Math.max(i <= todayIdx ? 3 : 0, (v / max) * BAR_H)),
                      borderRadius: 3,
                      backgroundColor: v > b.baseDaily ? colors.coral : i === todayIdx ? colors.ink : colors.accent,
                      opacity: i > todayIdx ? 0 : 1,
                    }}
                  />
                ))}
              </View>
              <View style={styles.legend}>
                <Text style={type.sub}>{shortDate(b.start)}</Text>
                <Text style={type.sub}>
                  Dashed line: {fmt(Math.max(0, b.baseDaily), currency, { trim: true })} a day
                </Text>
                <Text style={type.sub}>{shortDate(addDays(b.end, -1))}</Text>
              </View>
            </Card>
          </FadeInUp>

          <FadeInUp delay={160} style={{ gap: space.sm }}>
            <Label>Where it went</Label>
            <Card style={{ paddingVertical: 4 }}>
              {byCat.map(({ c, total }, i) => (
                <View key={c.id} style={[styles.catRow, i < byCat.length - 1 && styles.border]}>
                  <CategoryIcon category={c} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={[type.body, { fontWeight: '600' }]}>{c.label}</Text>
                      <Text style={styles.catAmount}>{fmt(total, currency)}</Text>
                    </View>
                    <View style={styles.track}>
                      <Animated.View
                        style={{
                          width: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${(total / b.spentCycle) * 100}%`] }),
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: c.color,
                        }}
                      />
                    </View>
                  </View>
                  <Text style={[type.sub, { width: 40, textAlign: 'right' }]}>{Math.round((total / b.spentCycle) * 100)}%</Text>
                </View>
              ))}
            </Card>
          </FadeInUp>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.lg, paddingBottom: 120 },
  twoStats: { flexDirection: 'row', gap: space.sm, alignSelf: 'stretch' },
  statBox: { flex: 1, backgroundColor: colors.bg, borderRadius: 16, padding: space.md, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  baseline: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1.5,
    borderColor: colors.faint,
    borderStyle: 'dashed',
  },
  legend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.sm },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  catAmount: { fontSize: 16, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.chip, overflow: 'hidden' },
});
