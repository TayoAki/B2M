import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MascotSays, Mood } from '../components/Mascot';
import { FadeInUp, useCountUp } from '../components/motion';
import { ExpenseRow } from '../components/ExpenseRow';
import { Ring } from '../components/Ring';
import { Button, Card, EmptyState, IconCircle, Label, Money } from '../components/ui';
import { computeBudget, diffDays, fmt, longDate, paidToYou, shortDate, startOfDay, weekSummary } from '../lib/budget';
import { goalProgress } from '../lib/goal';
import { yearProgress } from '../lib/tools';
import { streakInfo } from '../lib/streak';
import { haptic } from '../lib/haptics';
import { StreakPill } from '../components/Streak';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const POKES = [
  'Hi! I keep an eye on today for you.',
  'Tap the plus when you buy something.',
  'Small spends count too. I never judge.',
  'Whatever is left rolls into tomorrow.',
];

export function Today() {
  const { state, pulse, logNoSpend, decideRollover } = useStore();
  const { settings, bills, expenses } = state;
  const now = new Date();
  const b = computeBudget(state, now);
  const todayStart = startOfDay(now).getTime();
  const todays = expenses.filter((e) => e.ts >= todayStart).sort((a, z) => z.ts - a.ts);

  // Short: the paycheck cannot cover its own bills, before any spending. Over: spending went past today's number.
  const short = b.shortfall > 0;
  const over = !short && b.leftToday < 0;
  const shownLeft = useCountUp(short ? b.shortfall : Math.abs(b.leftToday));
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

  const notes = [
    b.carry < 0 ? `Includes ${money(b.carry)} overspent last paycheck` : '',
    b.carry > 0 ? `Includes ${money(b.carry)} left over from last paycheck` : '',
    b.received > 0 ? `Includes ${money(b.received)} held back last paycheck for these bills` : '',
    b.holdBack > 0 ? `Holding ${money(b.holdBack)} back for next paycheck's bills` : '',
    ...b.otherIncome.map((o) => `Includes ${money(o.amountCents)} from ${o.source.name} on ${shortDate(o.date)}`),
  ].filter(Boolean);
  const roll = state.rollovers[String(b.prevStart.getTime())];
  const offerRollover = b.prevLeft >= 500 && !roll;
  const lowLeft = !over && b.allowanceToday > 0 && b.leftToday / b.allowanceToday < 0.25;
  const mood: Mood = short ? 'worried' : b.leftCycle < 0 || over ? 'over' : flash ? 'cheer' : lowLeft ? 'worried' : 'happy';
  const message =
    flash ??
    (short
      ? `Bills are ${money(b.shortfall)} more than this paycheck. Keep spending tiny until payday.${settings.smoothBills ? ' From now on I will hold money back from lighter paychecks so this does not happen again.' : ''}`
      : b.leftCycle < 0
      ? 'This paycheck is spent. Let\'s keep it tiny until payday.'
      : over
        ? `Over by ${money(-b.leftToday)} today. No stress, tomorrow adjusts.`
        : b.spentToday === 0
          ? `Fresh day! You have ${money(b.leftToday)} to spend.`
          : lowLeft
            ? `Nearly at today's number. ${money(b.leftToday)} left.`
            : `Looking good. ${money(b.leftToday)} left for today.`);
  const hero = over ? colors.coral : colors.lime;
  const ringValue = over ? b.allowanceToday : Math.max(0, b.leftToday);

  const upcoming = b.due.filter((d) => d.date.getTime() >= todayStart);
  const paid = paidToYou(state, now);
  const week = weekSummary(state, now);
  const weekend = now.getDay() === 5 || now.getDay() === 6 || now.getDay() === 0;
  const subs = bills.filter((x) => x.kind === 'subscription');
  const staleSubs = subs.filter((x) => !x.reviewedAt || now.getTime() - x.reviewedAt > 30 * 86400000);
  const waiting = state.wishlist.filter((w) => w.status === 'waiting');
  const readyToDecide = waiting.filter((w) => w.addedAt + w.waitHours * 3600000 <= now.getTime());
  const year = yearProgress(state, now);
  const streak = streakInfo(state.streak, now);
  const adjust = state.goal?.lastAdjust && !state.goal.lastAdjust.seen ? state.goal.lastAdjust : null;

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Text style={type.sub}>{longDate(now)}</Text>
          <Text style={type.title}>Today</Text>
        </View>
        <StreakPill />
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
          <Text style={[type.label, { color: hero }]}>{short ? 'Short this paycheck' : over ? 'Over today' : 'Left today'}</Text>
          <View testID="left-today">
            <Money cents={shownLeft} currency={settings.currency} size={50} color="#fff" />
          </View>
          <Text style={styles.heroSub}>
            {short ? `bills ${fmt(b.billsTotal, settings.currency, { trim: true })}` : `of ${fmt(Math.max(0, b.allowanceToday), settings.currency, { trim: true })}`}
          </Text>
        </Ring>
        <View style={[styles.pill, { backgroundColor: over ? 'rgba(232,84,62,0.22)' : 'rgba(200,241,105,0.16)' }]}>
          <Text style={[styles.pillText, { color: hero }]}>
            {short
              ? 'Nothing to spend until payday'
              : b.leftCycle < 0
              ? `You are ${fmt(-b.leftCycle, settings.currency, { trim: true })} over for this paycheck`
              : over
                ? `Tomorrow adjusts to ${fmt(b.tomorrowAllowance, settings.currency, { trim: true })}`
                : b.daysLeft > 1
                  ? `Spend nothing more and tomorrow is ${fmt(b.tomorrowAllowance, settings.currency, { trim: true })}`
                  : 'Payday is tomorrow'}
          </Text>
        </View>
        {notes.length ? (
          <View testID="hero-notes" style={{ alignSelf: 'stretch', gap: 2 }}>
            {notes.map((n) => (
              <Text key={n} style={styles.note}>
                {n}
              </Text>
            ))}
          </View>
        ) : null}
        <View style={styles.stats}>
          <Stat label="Left this paycheck" value={fmt(b.leftCycle, settings.currency, { trim: true })} />
          <View style={styles.divider} />
          <Stat label="Payday" value={`${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'}`} />
          <View style={styles.divider} />
          <Stat label="Spent today" value={fmt(b.spentToday, settings.currency, { trim: true })} />
        </View>
      </FadeInUp>

      {offerRollover ? (
        <Card style={{ gap: space.sm, backgroundColor: colors.greenSoft }}>
          <Text style={[type.body, { fontWeight: '800' }]}>Last paycheck ended with {money(b.prevLeft)} left</Text>
          <Text style={type.sub}>Nice. Give it a job before it disappears into everyday spending.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {state.goal ? (
              <Button testID="roll-goal" title="Toward my goal" style={styles.rollBtn} onPress={() => { decideRollover(b.prevStart.getTime(), 'goal', b.prevLeft); haptic.success(); }} />
            ) : null}
            <Button testID="roll-cushion" title="Emergency fund" variant={state.goal ? 'ghost' : 'primary'} style={styles.rollBtn} onPress={() => { decideRollover(b.prevStart.getTime(), 'cushion', b.prevLeft); haptic.success(); }} />
            <Button testID="roll-spend" title="Spend it this paycheck" variant="ghost" style={styles.rollBtn} onPress={() => { decideRollover(b.prevStart.getTime(), 'spend', b.prevLeft); haptic.press(); }} />
          </View>
          <Text testID="roll-keep" onPress={() => decideRollover(b.prevStart.getTime(), 'keep', b.prevLeft)} style={[type.sub, { fontSize: 13, textAlign: 'center' }]}>
            Not now
          </Text>
        </Card>
      ) : null}

      <FadeInUp delay={90} style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label>{"Today's spending"}</Label>
          <Pressable testID="see-history" accessibilityRole="button" accessibilityLabel="See all spending" onPress={() => router.push('/history')} hitSlop={10}>
            <Text style={styles.seeAll}>See all</Text>
          </Pressable>
        </View>
        <Card style={{ paddingVertical: 4 }}>
          {todays.length === 0 ? (
            <View style={{ paddingBottom: space.md, gap: space.sm }}>
              <EmptyState
                title={streak.activeToday ? 'No spending today' : 'Nothing spent yet'}
                body={
                  streak.activeToday
                    ? 'Your streak is safe for today. Log anything you buy later and your number updates.'
                    : 'Tap the plus button when you buy something. Spent nothing? Say so to keep your streak.'
                }
              />
              {!streak.activeToday ? (
                <Button
                  testID="no-spend"
                  title="I spent nothing today"
                  variant="ghost"
                  onPress={() => {
                    logNoSpend();
                    haptic.success();
                  }}
                />
              ) : null}
            </View>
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

      <FadeInUp delay={120}>
        <GoalCard />
      </FadeInUp>

      <FadeInUp delay={140}>
        <Pressable
          testID="pay-first"
          accessibilityRole="button"
          accessibilityLabel="Pay yourself first"
          onPress={() => router.push('/plan')}
          style={({ pressed }) => [styles.payFirst, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.payIcon}>
            <Ionicons name="shield-checkmark" size={22} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[type.label, { color: colors.ink }]}>Paid to you first</Text>
            {paid.perCheck > 0 ? (
              <>
                <Text style={styles.payValue}>{money(paid.perCheck)} this paycheck</Text>
                <Text style={styles.paySub}>
                  {settings.investCents > 0
                    ? `${money(settings.savingsCents)} saved · ${money(settings.investCents)} invested`
                    : `${money(paid.total)} set aside over ${paid.checks} ${paid.checks === 1 ? 'paycheck' : 'paychecks'}`}
                  {settings.shareCents > 0 ? ` · ${money(Math.max(0, b.sharingLeft))} left to share` : ''}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.payValue}>Nothing yet</Text>
                <Text style={styles.paySub}>Set aside even a little from every paycheck, before anything else.</Text>
              </>
            )}
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.ink} />
        </Pressable>
      </FadeInUp>

      {(weekend && !week.done) || staleSubs.length > 0 || waiting.length > 0 || !!year?.nextTask || !state.notify.asked || !!adjust ? (
        <View style={{ gap: space.sm }}>
          <Label>For you</Label>
          {weekend && !week.done ? (
            <Nudge
              testID="nudge-checkin"
              icon="calendar"
              title="Your Friday check-in"
              body={`Thirty seconds to look back at the week.${week.streak ? ` Keep your ${week.streak}-week streak.` : ''}`}
              onPress={() => router.push('/checkin')}
            />
          ) : null}
          {staleSubs.length > 0 ? (
            <Nudge
              testID="nudge-audit"
              icon="cut-outline"
              title="Check your subscriptions"
              body={`${subs.length} ${subs.length === 1 ? 'subscription' : 'subscriptions'}, ${money(subs.reduce((t, x) => t + x.amountCents, 0) * 12)} a year. Still using them all?`}
              onPress={() => router.push('/audit')}
            />
          ) : null}
          {adjust ? (
            <Nudge
              testID="nudge-adjust"
              icon="flag-outline"
              title="Payday adjustment"
              body={`To keep your goal on track, paid to you first went from ${money(adjust.from)} to ${money(adjust.to)} a paycheck.`}
              onPress={() => router.push('/goal')}
            />
          ) : null}
          {!state.notify.asked ? (
            <Nudge
              testID="nudge-remind"
              icon="notifications-outline"
              title="Protect your streak"
              body="Let Nia remind you at night if you have not logged."
              onPress={() => router.push('/remind')}
            />
          ) : null}
          {year?.nextTask ? (
            <Nudge
              testID="nudge-year"
              icon="map-outline"
              title={`Month ${year.month} of your year`}
              body={`${year.current.title}. Next: ${year.nextTask.title.toLowerCase()}.`}
              onPress={() => router.push('/year')}
            />
          ) : null}
          {waiting.length > 0 ? (
            <Nudge
              testID="nudge-wait"
              icon="hourglass-outline"
              title={readyToDecide.length ? 'Ready to decide' : 'Waiting list'}
              body={
                readyToDecide.length
                  ? `${readyToDecide.length} ${readyToDecide.length === 1 ? 'thing has' : 'things have'} waited long enough. Still want ${readyToDecide.length === 1 ? 'it' : 'them'}?`
                  : `${waiting.length} ${waiting.length === 1 ? 'thing' : 'things'} cooling off, ${money(waiting.reduce((t, w) => t + w.amountCents, 0))} in all.`
              }
              onPress={() => router.push('/wait')}
            />
          ) : null}
        </View>
      ) : null}

      {upcoming.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Label>Bills before payday</Label>
          <Card style={{ paddingVertical: 4 }}>
            {upcoming.map(({ bill, date }, i) => {
              const inDays = diffDays(now, date);
              return (
                <View key={bill.id + date.getTime()} style={[styles.billRow, i < upcoming.length - 1 && styles.border]}>
                  <IconCircle icon={bill.kind === 'subscription' ? 'repeat' : 'receipt-outline'} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { fontWeight: '600' }]}>{bill.name}</Text>
                    <Text style={type.sub}>
                      {inDays === 0 ? 'Due today' : inDays === 1 ? 'Due tomorrow' : `Due in ${inDays} days`} · {shortDate(date)}
                    </Text>
                  </View>
                  <Text style={styles.billAmount}>{money(bill.amountCents)}</Text>
                </View>
              );
            })}
          </Card>
          <Text style={[type.sub, { fontSize: 13 }]}>Already set aside from this paycheck. They never come out of your daily number.</Text>
        </View>
      ) : null}

      <Text style={styles.cycle}>
        This paycheck runs {shortDate(b.start)} to {shortDate(new Date(b.end.getTime() - 86400000))} · next payday {shortDate(b.end)}
      </Text>
    </ScrollView>
  );
}

function GoalCard() {
  const { state } = useStore();
  const p = goalProgress(state);
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  if (!p) {
    return (
      <Pressable testID="goal-card" accessibilityRole="button" accessibilityLabel="Set a goal" onPress={() => router.push('/goal')} style={styles.goalEmpty}>
        <IconCircle icon="flag-outline" size={44} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>Set a goal</Text>
          <Text style={type.sub}>Save {money(2000000)} or make {money(2000000)}. Leftover maps out each paycheck.</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </Pressable>
    );
  }
  const g = p.goal;
  return (
    <Pressable testID="goal-card" accessibilityRole="button" accessibilityLabel="Your goal" onPress={() => router.push('/goal')} style={styles.goal}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Ionicons name={g.kind === 'save' ? 'flag' : 'trending-up'} size={18} color={colors.accent} />
        <Text style={[type.label, { flex: 1, color: colors.ink }]}>
          {g.kind === 'save' ? 'Save' : 'Make'} {money(g.targetCents)} by {shortDate(new Date(g.deadline))}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <Text style={styles.goalValue}>{money(p.total)}</Text>
        <Text style={type.sub}>{Math.round(p.pct * 100)}% there</Text>
      </View>
      <View style={styles.goalTrack}>
        <View style={[styles.goalFill, { width: `${Math.max(2, p.pct * 100)}%` }]} />
      </View>
      <Text style={[type.sub, { fontSize: 13 }, !p.onTrack && { color: colors.coral }]}>
        {p.done
          ? 'Goal reached!'
          : p.expired
            ? 'The date has passed. Extend it or close it.'
          : `${p.onTrack ? 'On track' : 'Behind'} · ${g.kind === 'save' ? `${money(p.perPaycheck)} a paycheck` : `${money(p.perMonth)} profit a month`} to finish on time`}
      </Text>
    </Pressable>
  );
}

function Nudge({
  icon,
  title,
  body,
  onPress,
  testID,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  body: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.nudge, pressed && { opacity: 0.7 }]}
    >
      <IconCircle icon={icon} size={44} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '700' }]}>{title}</Text>
        <Text style={[type.sub, { marginTop: 2 }]}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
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
  note: { color: '#fff', opacity: 0.6, fontSize: 12, textAlign: 'center' },
  rollBtn: { height: 44, paddingHorizontal: 16 },
  seeAll: { fontSize: 14, fontWeight: '700', color: colors.accent },
  goal: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: 8 },
  goalEmpty: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md },
  goalValue: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: colors.chip, overflow: 'hidden' },
  goalFill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  payFirst: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    padding: space.md,
  },
  payIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.55)', alignItems: 'center', justifyContent: 'center' },
  payValue: { fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 2 },
  paySub: { fontSize: 13, color: colors.ink, opacity: 0.75, marginTop: 2 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md },
  cycle: { ...type.sub, fontSize: 13, textAlign: 'center' },
});
