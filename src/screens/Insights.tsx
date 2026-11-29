import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FadeInUp, useGrow } from '../components/motion';
import { Ring } from '../components/Ring';
import { Card, CategoryIcon, EmptyState, IconCircle, Label, Money } from '../components/ui';
import { addDays, allSpending, featuresOf, computeBudget, countedCents, tripOverflow, diffDays, findLeaks, fmt, lookAhead, recentCycles, runway, shortDate, startOfDay } from '../lib/budget';
import { allCategories, categoryById } from '../lib/categories';
import { netWorth } from '../lib/networth';
import { portfolioSummary } from '../lib/portfolio';
import { CostCards } from '../components/CostCards';
import { NiaInsights } from '../components/NiaInsights';
import { usePage } from '../lib/layout';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

const BAR_H = 96;

export function Insights() {
  const { state } = useStore();
  const page = usePage();
  const currency = state.settings.currency;
  const now = new Date();
  const b = computeBudget(state, now);
  const money = (c: number) => fmt(c, currency, { trim: true });
  const ahead = lookAhead(state, now, 3);
  const pace = b.spentCycle / Math.max(1, diffDays(b.start, startOfDay(now)) + 1);
  const projected = Math.round(b.spendable - pace * b.daysTotal);
  const cushion = runway(state, now);
  const history = recentCycles(state, now, 3).reverse();
  const histMax = Math.max(1, ...history.map((c) => c.total));
  const done = history.filter((c) => !c.current && c.total > 0);
  const histAvg = done.length ? Math.round(done.reduce((t, c) => t + c.total, 0) / done.length) : 0;
  const nw = netWorth(state, now);
  const invSummary = portfolioSummary(state, now);
  const inv = { holdings: state.portfolio.holdings.length, total: invSummary.total, gain: invSummary.gain };
  const leaks = findLeaks(state, now, (id) => categoryById(id).label);

  const { byCat, byDay } = (() => {
    const cat = new Map<string, number>();
    const day = new Array<number>(b.daysTotal).fill(0);
    // Match what the paycheck counts: trip spending within its budget and giving from the
    // sharing budget come out of their own pots, not this paycheck.
    const overflow = tripOverflow(state);
    for (const e of allSpending(state)) {
      if (e.ts < b.start.getTime() || e.ts >= b.end.getTime()) continue;
      if (state.settings.shareCents > 0 && e.category === 'giving') continue;
      const cents = countedCents(e, overflow);
      if (!cents) continue;
      cat.set(e.category, (cat.get(e.category) ?? 0) + cents);
      day[diffDays(b.start, new Date(e.ts))] += cents;
    }
    const byCat = allCategories().map((c) => ({ c, total: cat.get(c.id) ?? 0 }))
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
    <ScrollView contentContainerStyle={[styles.body, page]} showsVerticalScrollIndicator={false}>
      <View>
        <Text style={type.sub}>
          {shortDate(b.start)} to {shortDate(addDays(b.end, -1))}
        </Text>
        <Text style={type.title}>This paycheck</Text>
      </View>

      <NiaInsights />

      <CostCards />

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
      <Pressable
        testID="open-tools"
        accessibilityRole="button"
        accessibilityLabel="Money toolkit"
        onPress={() => router.push('/tools')}
        style={({ pressed }) => [styles.link, { backgroundColor: colors.lime }, pressed && { opacity: 0.7 }]}
      >
        <IconCircle icon="construct-outline" size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700', color: colors.onLime }]}>Money toolkit</Text>
          <Text style={[type.sub, { color: colors.onLime }]}>Check-ins, subscriptions, debts, credit and more</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.onLime} />
      </Pressable>

      <FadeInUp delay={120} style={{ gap: space.sm }}>
        <Label>Looking ahead</Label>
        <Card style={{ paddingVertical: 4 }}>
          <View style={[styles.aheadRow, styles.border]}>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '700' }]}>This paycheck</Text>
              <Text style={type.sub}>
                {b.spentCycle > 0 ? 'At your current pace, you finish with' : 'Free to spend until payday'}
              </Text>
            </View>
            <Text style={[styles.aheadValue, (b.spentCycle > 0 ? projected : b.spendable) < 0 && { color: colors.coral }]}>
              {money(b.spentCycle > 0 ? projected : b.spendable)}
            </Text>
          </View>
          {ahead.map((c, i) => (
            <View key={c.start.getTime()} style={[styles.aheadRow, i < ahead.length - 1 && styles.border]}>
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>Payday {shortDate(c.start)}</Text>
                <Text style={type.sub} numberOfLines={2}>
                  {c.due.length
                    ? `${c.due.map((d) => d.bill.name).slice(0, 3).join(', ')}${c.due.length > 3 ? ` and ${c.due.length - 3} more` : ''}: ${money(c.billsTotal)}`
                    : 'No bills due'}
                  {c.holdBack > 0 ? ` · holds back ${money(c.holdBack)} for the next one` : ''}
                  {c.received > 0 ? ` · gets ${money(c.received)} held back for its bills` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.aheadValue, c.free < 0 && { color: colors.coral }]}>{money(c.free)}</Text>
                <Text style={[type.sub, { fontSize: 12 }]}>free to spend</Text>
              </View>
            </View>
          ))}
        </Card>
        {ahead.some((c) => c.free < 0) ? (
          <Text style={[type.sub, { fontSize: 13, color: colors.coral }]}>
            One paycheck coming up has more bills than pay. Leave a little extra this time to cover it.
          </Text>
        ) : null}
      </FadeInUp>

      <FadeInUp delay={160} style={{ gap: space.sm }}>
        <Label>Net worth</Label>
        <Pressable testID="open-networth" accessibilityRole="button" accessibilityLabel="Net worth" onPress={() => router.push('/networth')}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <IconCircle icon="stats-chart-outline" size={44} color={colors.accent} />
            <View style={{ flex: 1 }}>
              {nw.empty ? (
                <>
                  <Text style={[type.body, { fontWeight: '700' }]}>What you own minus what you owe</Text>
                  <Text style={type.sub}>Savings, investments, a home or car, less your debts.</Text>
                </>
              ) : (
                <>
                  <Text style={[type.body, { fontWeight: '800', fontSize: 20 }, nw.net < 0 && { color: colors.coral }]}>{money(nw.net)}</Text>
                  <Text style={type.sub}>{nw.change !== null ? `${nw.change >= 0 ? 'Up' : 'Down'} ${money(Math.abs(nw.change))} since last month` : `${money(nw.assets)} owned · ${money(nw.debts)} owed`}</Text>
                </>
              )}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.faint} />
          </Card>
        </Pressable>
      </FadeInUp>

      {featuresOf(state.settings).investing ? (
      <FadeInUp delay={170} style={{ gap: space.sm }}>
        <Label>Investing</Label>
        <Pressable testID="open-invest" accessibilityRole="button" accessibilityLabel="Investing" onPress={() => router.push('/invest')}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <IconCircle icon="trending-up-outline" size={44} color={colors.accent} />
            <View style={{ flex: 1 }}>
              {inv.holdings ? (
                <>
                  <Text style={[type.body, { fontWeight: '800', fontSize: 20 }]}>{money(inv.total)}</Text>
                  <Text style={type.sub}>
                    {inv.gain !== null ? `${inv.gain >= 0 ? 'Up' : 'Down'} ${money(Math.abs(inv.gain))} on what you paid` : `${inv.holdings} ${inv.holdings === 1 ? 'holding' : 'holdings'}`}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={[type.body, { fontWeight: '700' }]}>Track what you own</Text>
                  <Text style={type.sub}>Crypto with live prices, plus stocks and your 401(k).</Text>
                </>
              )}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.faint} />
          </Card>
        </Pressable>
      </FadeInUp>
      ) : null}

      <FadeInUp delay={180} style={{ gap: space.sm }}>
        <Label>Your cushion</Label>
        <Pressable testID="open-cushion" accessibilityRole="button" onPress={() => router.push('/plan')}>
          <Card style={{ gap: space.sm }}>
            {state.settings.cushionCents > 0 ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                  <Text style={styles.runway}>{cushion.days}</Text>
                  <Text style={[type.body, { fontWeight: '700' }]}>{cushion.days === 1 ? 'day' : 'days'} covered</Text>
                </View>
                <Text style={type.sub}>
                  If money stopped coming in, your {money(state.settings.cushionCents)} in savings would cover about{' '}
                  {cushion.days} days at {money(cushion.dailyCost)} a day.
                </Text>
                <View style={styles.track}>
                  <View
                    style={{
                      width: `${Math.min(100, (cushion.days / cushion.goal) * 100)}%`,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: cushion.days >= cushion.goal ? colors.accent : colors.ink,
                    }}
                  />
                </View>
                <Text style={[type.sub, { fontSize: 13 }]}>
                  {cushion.days >= cushion.goal ? 'Six months covered. Strong.' : cushion.days >= 90 ? `Three months covered. ${cushion.goal - cushion.days} days to six.` : `${cushion.goal - cushion.days} days to a six-month cushion`}
                </Text>
              </>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <IconCircle icon="umbrella-outline" size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>How long would your savings last?</Text>
                  <Text style={type.sub}>Add what you have saved and see how many days it covers.</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
              </View>
            )}
          </Card>
        </Pressable>
      </FadeInUp>

      {done.length > 0 ? (
        <FadeInUp delay={220} style={{ gap: space.sm }}>
          <Label>Last three paychecks</Label>
          <Card style={{ gap: space.md }}>
            <View style={{ height: 120, flexDirection: 'row', alignItems: 'flex-end', gap: space.lg, paddingHorizontal: space.md }}>
              {histAvg > 0 ? <View style={[styles.avgLine, { bottom: (histAvg / histMax) * 90 }]} /> : null}
              {history.map((c) => (
                <View key={c.start.getTime()} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <Text style={[type.sub, { fontSize: 12, fontWeight: '700', color: colors.ink }]}>{money(c.total)}</Text>
                  <Animated.View
                    style={{
                      width: '100%',
                      height: Animated.multiply(grow, Math.max(4, (c.total / histMax) * 90)),
                      borderRadius: 8,
                      backgroundColor: c.current ? colors.ink : colors.accent,
                      opacity: c.current ? 0.85 : 1,
                    }}
                  />
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: space.lg, paddingHorizontal: space.md }}>
              {history.map((c) => (
                <Text key={c.start.getTime()} style={[type.sub, { flex: 1, textAlign: 'center', fontSize: 12 }]}>
                  {c.current ? 'So far' : shortDate(c.start)}
                </Text>
              ))}
            </View>
            {histAvg > 0 ? (
              <Text style={[type.sub, { fontSize: 13 }]}>Dotted line: your average, {money(histAvg)} a paycheck</Text>
            ) : null}
          </Card>
        </FadeInUp>
      ) : null}

      {/* Leaks need a few finished paychecks to compare; until then the section only explains itself. */}
      {done.length >= 2 || leaks.length > 0 ? (
      <FadeInUp delay={260} style={{ gap: space.sm }}>
        <Label>Leak check</Label>
        <Card style={{ paddingVertical: 4 }}>
          {leaks.length === 0 ? (
            <View style={styles.leakRow}>
              <IconCircle icon="water-outline" size={40} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>No leaks spotted</Text>
                <Text style={type.sub}>
                  {done.length < 2
                    ? 'After three paychecks, this flags any category that creeps up two paychecks in a row.'
                    : 'Nothing has crept up two paychecks in a row.'}
                </Text>
              </View>
            </View>
          ) : (
            leaks.map((l, i) => (
              <View key={l.id} style={[styles.leakRow, i < leaks.length - 1 && styles.border]}>
                <IconCircle icon={l.kind === 'trend' ? 'trending-up' : 'call-outline'} size={40} color={colors.coral} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{l.title}</Text>
                  <Text style={type.sub}>{l.body}</Text>
                </View>
              </View>
            ))
          )}
        </Card>
      </FadeInUp>
      ) : null}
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
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: 26, padding: space.md },
  aheadRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  aheadValue: { fontSize: 18, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  runway: { fontSize: 44, fontWeight: '800', color: colors.ink, letterSpacing: -1.5 },
  avgLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1.5, borderColor: colors.faint, borderStyle: 'dotted' },
  leakRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.chip, overflow: 'hidden' },
});
