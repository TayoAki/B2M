import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MascotSays, Mood } from '../components/Mascot';
import { FadeInUp, useCountUp } from '../components/motion';
import { ExpenseRow } from '../components/ExpenseRow';
import { Ring } from '../components/Ring';
import { Card, EmptyState, IconCircle, Label, Money } from '../components/ui';
import { computeBudget, diffDays, fmt, longDate, ordinal, shortDate, startOfDay } from '../lib/budget';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const POKES = [
  'Hi! I keep an eye on today for you.',
  'Tap the plus when you buy something.',
  'Small spends count too. I never judge.',
  'Whatever is left rolls into tomorrow.',
];

export function Today() {
  const { state, pulse } = useStore();
  const { settings, bills, expenses } = state;
  const now = new Date();
  const b = computeBudget(state, now);
  const todayStart = startOfDay(now).getTime();
  const todays = expenses.filter((e) => e.ts >= todayStart).sort((a, z) => z.ts - a.ts);

  const over = b.leftToday < 0;
  const shownLeft = useCountUp(Math.abs(b.leftToday));
  const money = (c: number) => fmt(c, settings.currency, { trim: true });

  // Nia reacts when an expense is logged, and to being poked.
  const [flash, setFlash] = useState<string | null>(null);
  const [bounce, setBounce] = useState(0);
  const pokes = useRef(0);
  const seenPulse = useRef(pulse);
  useEffect(() => {
    if (pulse === seenPulse.current) return;
    seenPulse.current = pulse;
    setBounce((n) => n + 1);
    setFlash(over ? 'Logged. A bit over, but tomorrow evens it out.' : `Logged! ${money(b.leftToday)} still yours today.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulse]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 3200);
    return () => clearTimeout(t);
  }, [flash]);

  const lowLeft = !over && b.allowanceToday > 0 && b.leftToday / b.allowanceToday < 0.25;
  const mood: Mood = b.leftCycle < 0 || over ? 'over' : flash ? 'cheer' : lowLeft ? 'worried' : 'happy';
  const message =
    flash ??
    (b.leftCycle < 0
      ? 'We are past this cycle\'s money. Let\'s keep it tiny until payday.'
      : over
        ? `Over by ${money(-b.leftToday)} today. No stress, tomorrow adjusts.`
        : b.spentToday === 0
          ? `Fresh day! You have ${money(b.leftToday)} to spend.`
          : lowLeft
            ? `Nearly at today's number. ${money(b.leftToday)} left.`
            : `Looking good. ${money(b.leftToday)} left for today.`);
  const hero = over ? colors.coral : colors.lime;
  const ringValue = over ? b.allowanceToday : Math.max(0, b.leftToday);

  const upcoming = bills
    .map((bill) => {
      const d = now.getDate();
      const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const due = Math.min(bill.day, dim);
      const date =
        due >= d
          ? new Date(now.getFullYear(), now.getMonth(), due)
          : new Date(
              now.getFullYear(),
              now.getMonth() + 1,
              Math.min(bill.day, new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate()),
            );
      return { bill, inDays: diffDays(now, date) };
    })
    .sort((a, z) => a.inDays - z.inDays)
    .slice(0, 3);

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View>
        <Text style={type.sub}>{longDate(now)}</Text>
        <Text style={type.title}>Today</Text>
      </View>

      <MascotSays
        message={message}
        mood={mood}
        bounceKey={bounce}
        onPress={() => setFlash(POKES[pokes.current++ % POKES.length])}
      />

      <FadeInUp style={styles.hero}>
        <Ring
          size={232}
          stroke={14}
          track="rgba(255,255,255,0.12)"
          total={Math.max(1, b.allowanceToday)}
          segments={[{ value: ringValue, color: hero }]}
        >
          <Text style={[type.label, { color: hero }]}>{over ? 'Over today' : 'Left today'}</Text>
          <View testID="left-today">
            <Money cents={shownLeft} currency={settings.currency} size={50} color="#fff" />
          </View>
          <Text style={styles.heroSub}>of {fmt(Math.max(0, b.allowanceToday), settings.currency, { trim: true })}</Text>
        </Ring>
        <View style={[styles.pill, { backgroundColor: over ? 'rgba(232,84,62,0.22)' : 'rgba(200,241,105,0.16)' }]}>
          <Text style={[styles.pillText, { color: hero }]}>
            {b.leftCycle < 0
              ? `You are ${fmt(-b.leftCycle, settings.currency, { trim: true })} over for this cycle`
              : over
                ? `Tomorrow adjusts to ${fmt(b.tomorrowAllowance, settings.currency, { trim: true })}`
                : b.daysLeft > 1
                  ? `Spend nothing more and tomorrow is ${fmt(b.tomorrowAllowance, settings.currency, { trim: true })}`
                  : 'Payday is tomorrow'}
          </Text>
        </View>
        <View style={styles.stats}>
          <Stat label="Left this cycle" value={fmt(b.leftCycle, settings.currency, { trim: true })} />
          <View style={styles.divider} />
          <Stat label="Payday" value={`${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'}`} />
          <View style={styles.divider} />
          <Stat label="Spent today" value={fmt(b.spentToday, settings.currency, { trim: true })} />
        </View>
      </FadeInUp>

      <FadeInUp delay={90} style={{ gap: space.sm }}>
        <Label>{"Today's spending"}</Label>
        <Card style={{ paddingVertical: 4 }}>
          {todays.length === 0 ? (
            <EmptyState
              title="Nothing spent yet"
              body="Tap the plus button when you buy something. Your number updates right away."
            />
          ) : (
            todays.map((e, i) => (
              <ExpenseRow
                key={e.id}
                expense={e}
                currency={settings.currency}
                onPress={() => router.push({ pathname: '/expense', params: { id: e.id } })}
                last={i === todays.length - 1}
              />
            ))
          )}
        </Card>
      </FadeInUp>

      {upcoming.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Label>Bills coming up</Label>
          <Card style={{ paddingVertical: 4 }}>
            {upcoming.map(({ bill, inDays }, i) => (
              <View key={bill.id} style={[styles.billRow, i < upcoming.length - 1 && styles.border]}>
                <IconCircle icon="receipt-outline" />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '600' }]}>{bill.name}</Text>
                  <Text style={type.sub}>
                    {inDays === 0 ? 'Due today' : inDays === 1 ? 'Due tomorrow' : `Due in ${inDays} days`} · the{' '}
                    {ordinal(bill.day)}
                  </Text>
                </View>
                <Text style={styles.billAmount}>{fmt(bill.amountCents, settings.currency, { trim: true })}</Text>
              </View>
            ))}
          </Card>
          <Text style={[type.sub, { fontSize: 13 }]}>Already set aside. Bills never come out of your daily number.</Text>
        </View>
      ) : null}

      <Text style={styles.cycle}>
        Cycle {shortDate(b.start)} to {shortDate(new Date(b.end.getTime() - 86400000))}
      </Text>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.lg, paddingBottom: 120 },
  hero: {
    backgroundColor: colors.ink,
    borderRadius: radius.lg + 6,
    alignItems: 'center',
    paddingTop: space.lg,
    paddingBottom: space.md,
    paddingHorizontal: space.md,
    gap: space.md,
  },
  heroSub: { color: '#fff', opacity: 0.6, fontSize: 14, marginTop: 2 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  pillText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  stats: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
    paddingTop: space.md,
    marginTop: 4,
  },
  divider: { width: 1, backgroundColor: 'rgba(255,255,255,0.12)' },
  statValue: { color: '#fff', fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: '#fff', opacity: 0.55, fontSize: 12, marginTop: 2 },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  billAmount: { fontSize: 17, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  cycle: { ...type.sub, fontSize: 13, textAlign: 'center' },
});
