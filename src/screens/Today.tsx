import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MascotSays, Mood } from '../components/Mascot';
import { FadeInUp, useCountUp } from '../components/motion';
import { ExpenseRow } from '../components/ExpenseRow';
import { Ring } from '../components/Ring';
import { Button, Card, EmptyState, IconCircle, Label, Money } from '../components/ui';
import { allSpending, computeBudget, diffDays, uid, everyOf, fmt, longDate, monthlyCost, paidToYou, shortDate, startOfDay, weekSummary } from '../lib/budget';
import { taxSummary } from '../lib/business';
import { goalProgress } from '../lib/goal';
import { activeTrip, tripSummary } from '../lib/trips';
import { householdView } from '../lib/householdData';
import { checklist } from '../lib/tools';
import { dayKey, streakInfo } from '../lib/streak';
import { haptic } from '../lib/haptics';
import { StreakPill } from '../components/Streak';
import { QuickAdds } from '../components/QuickAdds';
import { BankNudge } from '../components/BankNudge';
import { SetupCard } from '../components/SetupCard';
import { useWide } from '../lib/layout';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const POKES = [
  'Hi! I keep an eye on today for you.',
  'Tap the plus when you buy something.',
  'Small spends count too. I never judge.',
  'Whatever is left rolls into tomorrow.',
];

export function Today() {
  const { state, pulse, logNoSpend, decideRollover, updateSettings, setGoal, updateFunds } = useStore();
  const wide = useWide();
  const { settings, bills } = state;
  const now = new Date();
  const b = computeBudget(state, now);
  const todayStart = startOfDay(now).getTime();
  // Your own spending today, plus your half of anything shared.
  const todays = allSpending(state).filter((e) => e.ts >= todayStart).sort((a, z) => z.ts - a.ts);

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

  const pc = b.paycheck;
  // Your partner's newest note you have not seen yet.
  const hv = state.household ? householdView(state.household) : null;
  const partnerNote = hv?.notes.filter((n) => n.createdBy !== state.household!.me && !(n.list && n.done) && n.createdAt > (settings.notesSeenAt ?? 0)).sort((a, z) => z.createdAt - a.createdAt)[0] ?? null;
  const partnerName = hv?.partnerName ?? 'Your partner';
  const notes = [
    pc.toBuffer > 0 ? `${money(pc.toBuffer)} above your usual pay went to your buffer` : '',
    pc.fromBuffer > 0 ? `${money(pc.fromBuffer)} from your buffer topped up a short paycheck` : '',
    pc.different && settings.incomeKind !== 'varies' ? `This paycheck was ${money(pc.actual)} instead of ${money(settings.incomeCents)}` : '',
    pc.different && settings.incomeKind === 'varies' && pc.budgeted < settings.incomeCents ? `Short paycheck: budgeting ${money(pc.budgeted)}` : '',
    b.carry < 0 ? `Includes ${money(b.carry)} overspent last paycheck` : '',
    b.carry > 0 ? `Includes ${money(b.carry)} left over from last paycheck` : '',
    b.received > 0 ? `Includes ${money(b.received)} held back last paycheck for these bills` : '',
    b.holdBack > 0 ? `Holding ${money(b.holdBack)} back for next paycheck's bills` : '',
    b.plannedTotal > 0
      ? `Putting away ${money(b.plannedTotal)} for ${b.planned.map((x) => x.name).slice(0, 2).join(' and ')}${b.planned.length > 2 ? ` and ${b.planned.length - 2} more` : ''}`
      : '',
    ...b.otherIncome.map((o) => `Includes ${money(o.amountCents)} from ${o.source.name} on ${shortDate(o.date)}`),
  ].filter(Boolean);
  const roll = state.rollovers[String(b.prevStart.getTime())];
  const offerRollover = b.prevLeft >= 500 && !roll;
  // A leftover is only real if spending was logged. Count the days you showed up last paycheck.
  const prevFrom = Math.max(b.prevStart.getTime(), startOfDay(settings.startedAt || now.getTime()).getTime());
  const prevDays = Math.max(1, diffDays(new Date(prevFrom), b.start));
  const loggedDays = state.streak.days.filter((k) => k >= dayKey(prevFrom) && k < dayKey(b.start)).length;
  const [trustLeftover, setTrustLeftover] = useState(false);
  const askLogged = offerRollover && !trustLeftover && loggedDays / prevDays < 0.5;
  const [showAll, setShowAll] = useState(false);
  const snoozed = settings.snoozed ?? {};
  const snooze = (key: string) => {
    haptic.select();
    // A partner's note is dismissed by marking it seen.
    if (key.startsWith('note-') && partnerNote) {
      updateSettings({ notesSeenAt: partnerNote.createdAt });
      return;
    }
    // A dismissed payday adjustment is done with, not just hidden for a few days.
    if (key.startsWith('adjust-') && state.goal?.lastAdjust) {
      setGoal({ ...state.goal, lastAdjust: { ...state.goal.lastAdjust, seen: true } });
      return;
    }
    // Keep only snoozes that are still running, so old keys do not pile up.
    const live = Object.fromEntries(Object.entries(snoozed).filter(([, until]) => until > now.getTime()));
    updateSettings({ snoozed: { ...live, [key]: now.getTime() + 3 * 86400000 } });
  };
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
  const hero = over ? colors.coralBright : colors.lime;
  const ringValue = over ? b.allowanceToday : Math.max(0, b.leftToday);

  const upcoming = b.due.filter((d) => d.date.getTime() >= todayStart);
  const paid = paidToYou(state, now);
  const week = weekSummary(state, now);
  const weekend = now.getDay() === 5 || now.getDay() === 6 || now.getDay() === 0;
  const subs = bills.filter((x) => x.kind === 'subscription');
  const staleSubs = subs.filter((x) => !x.reviewedAt || now.getTime() - x.reviewedAt > 30 * 86400000);
  const waiting = state.wishlist.filter((w) => w.status === 'waiting');
  const readyToDecide = waiting.filter((w) => w.addedAt + w.waitHours * 3600000 <= now.getTime());
  const year = checklist(state, now);
  const streak = streakInfo(state.streak, now);
  const taxAll = state.business && settings.currency === '$' ? taxSummary(state.business, now) : null;
  const tax = taxAll && taxAll.left >= 5000 && diffDays(now, taxAll.next.date) <= 14 ? taxAll : null;
  const trip = activeTrip(state, now);
  const tripNow = trip ? tripSummary(state, trip, now) : null;
  const adjust = state.goal?.lastAdjust && !state.goal.lastAdjust.seen ? state.goal.lastAdjust : null;

  type Suggestion = { key: string; testID: string; icon: NudgeIcon; title: string; body: string; onPress: () => void };
  const all: (Suggestion | false)[] = [
    !!adjust && {
      key: `adjust-${adjust.ts}`,
      testID: 'nudge-adjust',
      icon: 'flag-outline',
      title: 'Payday adjustment',
      body: `To keep your goal on track, what is saved for you went from ${money(adjust.from)} to ${money(adjust.to)} a paycheck.`,
      onPress: () => router.push('/goal'),
    },
    settings.incomeKind === 'varies' && !pc.different && diffDays(b.start, now) <= 2 && {
      key: `paycheck-${b.start.getTime()}`,
      testID: 'nudge-paycheck',
      icon: 'cash-outline',
      title: 'Payday: how much came in?',
      body: `Your budget uses your ${money(settings.incomeCents)} usual pay. Tell me the real amount so extra goes to your buffer.`,
      onPress: () => router.push('/paycheck'),
    },
    !!partnerNote && {
      key: `note-${partnerNote.id}`,
      testID: 'nudge-note',
      icon: partnerNote.list ? 'checkbox-outline' : 'chatbubble-ellipses-outline',
      title: partnerNote.list ? `${partnerName} added to your list` : `Note from ${partnerName}`,
      body: partnerNote.text,
      onPress: () => {
        updateSettings({ notesSeenAt: partnerNote.createdAt });
        router.push('/together');
      },
    },
    !!settings.pendingInvite && !state.household && {
      key: 'invite',
      testID: 'nudge-invite',
      icon: 'people-outline',
      title: 'You were invited to budget together',
      body: 'Join to share spending with your partner. Your own budget stays private.',
      onPress: () => router.push({ pathname: '/together', params: { code: settings.pendingInvite! } }),
    },
    !!tax && {
      key: `tax-${tax.year}-${tax.next.label}`,
      testID: 'nudge-tax',
      icon: 'document-text-outline',
      title: `Business taxes due ${shortDate(tax.next.date)}`,
      body: `About ${money(tax.left)} for ${tax.year} is still to pay. Set it aside before it is spent.`,
      onPress: () => router.navigate('/business'),
    },
    readyToDecide.length > 0 && {
      key: 'wait-ready',
      testID: 'nudge-wait',
      icon: 'hourglass-outline',
      title: 'Ready to decide',
      body: `${readyToDecide.length} ${readyToDecide.length === 1 ? 'thing has' : 'things have'} waited long enough. Still want ${readyToDecide.length === 1 ? 'it' : 'them'}?`,
      onPress: () => router.push('/wait'),
    },
    weekend && !week.done && {
      key: `checkin-${dayKey(b.start)}`,
      testID: 'nudge-checkin',
      icon: 'calendar',
      title: 'Your weekly check-in',
      body: `Thirty seconds to look back at the week.${week.streak ? ` Keep your ${week.streak}-week streak.` : ''}`,
      onPress: () => router.push('/checkin'),
    },
    !state.notify.asked && {
      key: 'remind',
      testID: 'nudge-remind',
      icon: 'notifications-outline',
      title: 'Protect your streak',
      body: 'Let Nia remind you at night if you have not logged.',
      onPress: () => router.push('/remind'),
    },
    staleSubs.length > 0 && {
      key: 'audit',
      testID: 'nudge-audit',
      icon: 'cut-outline',
      title: 'Check your subscriptions',
      body: `${subs.length} ${subs.length === 1 ? 'subscription' : 'subscriptions'}, ${money(subs.reduce((t, x) => t + monthlyCost(x), 0) * 12)} a year. Still using them all?`,
      onPress: () => router.push('/audit'),
    },
    // Only for people who opened the checklist: the next step, until all are done.
    year.started && !!year.next && {
      key: `checklist-${year.next.id}`,
      testID: 'nudge-year',
      icon: 'checkmark-done-outline',
      title: year.next.title,
      body: `${year.next.why} Step ${year.done + 1} of ${year.total} on your money checklist.`,
      onPress: () => router.push('/year'),
    },
    waiting.length > 0 && readyToDecide.length === 0 && {
      key: 'wait',
      testID: 'nudge-wait',
      icon: 'hourglass-outline',
      title: 'Waiting list',
      body: `${waiting.length} ${waiting.length === 1 ? 'thing' : 'things'} cooling off, ${money(waiting.reduce((t, w) => t + w.amountCents, 0))} in all.`,
      onPress: () => router.push('/wait'),
    },
  ];
  const suggestions = all.filter((x): x is Suggestion => !!x && !((snoozed[x.key] ?? 0) > now.getTime()));

  return (
    <ScrollView contentContainerStyle={[styles.body, wide && styles.bodyWide]} showsVerticalScrollIndicator={false}>
      {/* Desktop: the number on the left, everything else on the right. On a phone the two stack. */}
      <View style={[styles.col, wide && styles.colLeft]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Text style={type.sub}>{longDate(now)}</Text>
          <Text style={type.title}>Today</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Pressable testID="open-voice" accessibilityRole="button" accessibilityLabel="Log by voice" onPress={() => router.push({ pathname: '/ask', params: { voice: '1' } })} style={styles.askBtn}>
            <Ionicons name="mic" size={20} color={colors.ink} />
          </Pressable>
          <Pressable testID="open-ask" accessibilityRole="button" accessibilityLabel="Ask Nia" onPress={() => router.push('/ask')} style={styles.askBtn}>
            <Ionicons name="chatbubble-ellipses" size={20} color={colors.ink} />
          </Pressable>
          <StreakPill />
        </View>
      </View>

      <MascotSays
        message={message}
        mood={mood}
        bounceKey={bounce}
        onPress={() => setFlash(POKES[pokes.current++ % POKES.length])}
      />

      {trip && tripNow ? (
        <Pressable
          testID="trip-today"
          accessibilityRole="button"
          accessibilityLabel={`${trip.name}: ${money(Math.max(0, tripNow.leftToday))} left today`}
          onPress={() => router.push({ pathname: '/trips', params: { id: trip.id } })}
          style={({ pressed }) => [styles.trip, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="airplane" size={22} color={colors.onLime} />
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '800', color: colors.onLime }]}>
              {trip.name} · day {tripNow.dayNumber} of {tripNow.days}
            </Text>
            <Text style={[type.sub, { color: colors.onLime, opacity: 0.85 }]}>
              {tripNow.leftToday >= 0 ? `${money(tripNow.leftToday)} left today from the trip budget` : `${money(-tripNow.leftToday)} over today's trip number`} · {money(Math.max(0, tripNow.left))} left in all
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.onLime} />
        </Pressable>
      ) : null}

      <FadeInUp style={styles.hero}>
        <Ring
          size={232}
          stroke={14}
          track="rgba(255,255,255,0.12)"
          total={Math.max(1, b.allowanceToday)}
          segments={[{ value: ringValue, color: hero }]}
        >
          <Text style={[type.label, { color: hero }]} maxFontSizeMultiplier={1.3}>{short ? 'Short this paycheck' : over ? 'Over budget today' : 'Left today'}</Text>
          <Pressable testID="left-today" accessibilityRole="button" accessibilityHint="Shows how your number is worked out" onPress={() => router.push('/how')}>
            <Money cents={shownLeft} currency={settings.currency} size={50} color={colors.onStrong} />
          </Pressable>
          <Text style={styles.heroSub} maxFontSizeMultiplier={1.3}>
            {short
              ? `bills are ${money(b.billsTotal)}`
              : over
                ? `today's number was ${money(Math.max(0, b.allowanceToday))}`
                : `left of ${money(Math.max(0, b.allowanceToday))}`}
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

      </View>
      <View style={[styles.col, wide && styles.colRight]}>
      {askLogged ? (
        <Card testID="roll-ask" style={{ gap: space.sm }}>
          <Text style={[type.body, { fontWeight: '800' }]}>Did you log everything last paycheck?</Text>
          <Text style={type.sub}>
            It shows {money(b.prevLeft)} left, but you only logged on {loggedDays} of {prevDays} days. If some spending is missing, that money is already gone.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button testID="roll-yes" title="Yes, it's all there" style={styles.rollBtn} onPress={() => { haptic.press(); setTrustLeftover(true); }} />
            <Button testID="roll-missed" title="No, I missed some" variant="ghost" style={styles.rollBtn} onPress={() => { decideRollover(b.prevStart.getTime(), 'keep', 0); haptic.press(); }} />
          </View>
        </Card>
      ) : offerRollover ? (
        <Card testID="roll-card" style={{ gap: space.sm, backgroundColor: colors.greenSoft }}>
          <Text style={[type.body, { fontWeight: '800' }]}>Last paycheck ended with {money(b.prevLeft)} left</Text>
          <Text style={type.sub}>Nice. Give it a job before it disappears into everyday spending.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {state.goal ? (
              <Button testID="roll-goal" title="Toward my goal" style={styles.rollBtn} onPress={() => { decideRollover(b.prevStart.getTime(), 'goal', b.prevLeft); haptic.success(); }} />
            ) : null}
            <Button testID="roll-cushion" title="Emergency fund" variant={state.goal ? 'ghost' : 'primary'} style={styles.rollBtn} onPress={() => { decideRollover(b.prevStart.getTime(), 'cushion', b.prevLeft); haptic.success(); }} />
            {state.funds.filter((f) => !f.closedAt).slice(0, 2).map((f) => (
              <Button
                key={f.id}
                testID={`roll-fund-${f.name}`}
                title={`Into ${f.name}`}
                variant="ghost"
                style={styles.rollBtn}
                onPress={() => {
                  decideRollover(b.prevStart.getTime(), 'keep', b.prevLeft);
                  updateFunds((l) => l.map((x) => (x.id === f.id ? { ...x, moves: [...x.moves, { id: uid(), amountCents: b.prevLeft, ts: now.getTime(), note: 'Left over from last paycheck' }] } : x)));
                  haptic.success();
                }}
              />
            ))}
            <Button testID="roll-spend" title="Spend it this paycheck" variant="ghost" style={styles.rollBtn} onPress={() => { decideRollover(b.prevStart.getTime(), 'spend', b.prevLeft); haptic.press(); }} />
          </View>
          <Pressable testID="roll-keep" accessibilityRole="button" onPress={() => decideRollover(b.prevStart.getTime(), 'keep', b.prevLeft)} style={styles.textBtn}>
            <Text style={[type.sub, { fontSize: 14, fontWeight: '600' }]}>Not now</Text>
          </Pressable>
        </Card>
      ) : null}

      <BankNudge />

      <SetupCard />

      <QuickAdds />

      <FadeInUp delay={90} style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label>{"Today's spending"}</Label>
          <Pressable testID="see-history" accessibilityRole="button" accessibilityLabel="See all spending" onPress={() => router.push('/history')} style={styles.seeAllBtn}>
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
                onPress={() => (e.shared ? router.push('/together') : router.push({ pathname: '/expense', params: { id: e.id } }))}
                last={i === todays.length - 1}
              />
            ))
          )}
        </Card>
      </FadeInUp>

      <FadeInUp delay={120} style={styles.tiles}>
        <GoalCard />
        <Pressable
          testID="pay-first"
          accessibilityRole="button"
          accessibilityLabel={`Saved for you, ${paid.perCheck > 0 ? `${money(paid.perCheck)} this paycheck` : 'nothing yet'}`}
          onPress={() => router.push('/plan')}
          style={({ pressed }) => [styles.tile, { backgroundColor: colors.lime }, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.tileHead}>
            <Ionicons name="shield-checkmark" size={18} color={colors.onLime} />
            <Text style={[styles.tileLabel, { color: colors.onLime }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>Paid to you</Text>
          </View>
          <Text style={[styles.tileValue, { color: colors.onLime }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
            {paid.perCheck > 0 ? money(paid.perCheck) : 'Nothing yet'}
          </Text>
          <Text style={[styles.tileSub, { color: colors.onLime }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {paid.perCheck > 0
              ? settings.shareCents > 0
                ? `each paycheck · ${money(Math.max(0, b.sharingLeft))} left to share`
                : `each paycheck · ${money(paid.total)} so far`
              : 'Set some aside before anything else'}
          </Text>
        </Pressable>
      </FadeInUp>

      {suggestions.length ? (
        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Label>For you</Label>
            {suggestions.length > 1 ? (
              <Pressable testID="see-suggestions" accessibilityRole="button" onPress={() => { haptic.select(); setShowAll((v) => !v); }} style={styles.seeAllBtn}>
                <Text style={styles.seeAll}>{showAll ? 'Show less' : `See all (${suggestions.length})`}</Text>
              </Pressable>
            ) : null}
          </View>
          {(showAll ? suggestions : suggestions.slice(0, 1)).map(({ key, ...n }) => (
            <Nudge key={key} {...n} onDismiss={() => snooze(key)} />
          ))}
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
                      {everyOf(bill) > 1 ? ' · saved up ahead' : ''}
                    </Text>
                  </View>
                  <Text style={styles.billAmount}>{money(bill.amountCents)}</Text>
                </View>
              );
            })}
          </Card>
          <Text style={[type.sub, { fontSize: 13 }]}>Already taken out of this paycheck. They never come out of your daily number.</Text>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
        <Pressable testID="today-add-bill" accessibilityRole="button" onPress={() => router.push('/bills')} style={styles.quickLink}>
          <Ionicons name="receipt-outline" size={16} color={colors.accent} />
          <Text style={styles.quickLinkText}>Add a bill</Text>
        </Pressable>
        <Pressable testID="today-save-for" accessibilityRole="button" onPress={() => router.push('/funds')} style={styles.quickLink}>
          <Ionicons name="layers-outline" size={16} color={colors.accent} />
          <Text style={styles.quickLinkText}>Save for something</Text>
        </Pressable>
      </View>

      <Pressable testID="paycheck-different" accessibilityRole="button" onPress={() => router.push('/paycheck')} style={styles.textBtn}>
        <Text style={[type.sub, { fontSize: 14, fontWeight: '700', color: colors.accent }]}>
          {settings.incomeKind === 'varies' ? 'How much came in this paycheck?' : 'Paycheck different this time?'}
        </Text>
      </Pressable>
      <Text style={styles.cycle}>
        This paycheck runs {shortDate(b.start)} to {shortDate(new Date(b.end.getTime() - 86400000))} · next payday {shortDate(b.end)}
      </Text>
      </View>
    </ScrollView>
  );
}

function GoalCard() {
  const { state } = useStore();
  const p = goalProgress(state);
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  if (!p) {
    return (
      <Pressable testID="goal-card" accessibilityRole="button" accessibilityLabel="Set a goal" onPress={() => router.push('/goal')} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}>
        <View style={styles.tileHead}>
          <Ionicons name="flag-outline" size={18} color={colors.accent} />
          <Text style={styles.tileLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>Goal</Text>
        </View>
        <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>Set a goal</Text>
        <Text style={styles.tileSub} numberOfLines={2} maxFontSizeMultiplier={1.3}>Save or make {money(2000000)}</Text>
      </Pressable>
    );
  }
  const g = p.goal;
  return (
    <Pressable
      testID="goal-card"
      accessibilityRole="button"
      accessibilityLabel={`Goal: ${g.kind === 'save' ? 'save' : 'make'} ${money(g.targetCents)}, ${Math.round(p.pct * 100)}% there`}
      onPress={() => router.push('/goal')}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.tileHead}>
        <Ionicons name={g.kind === 'save' ? 'flag' : 'trending-up'} size={18} color={colors.accent} />
        <Text style={styles.tileLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {g.kind === 'save' ? 'Save' : 'Make'} {money(g.targetCents)}
        </Text>
      </View>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{money(p.total)}</Text>
      <View style={styles.goalTrack}>
        <View style={[styles.goalFill, { width: `${Math.max(2, p.pct * 100)}%` }]} />
      </View>
      <Text style={[styles.tileSub, !p.onTrack && !p.done && { color: colors.coral }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
        {p.done
          ? 'Goal reached!'
          : p.expired
            ? 'The date has passed'
            : `${p.onTrack ? 'On track' : 'Behind'} · by ${shortDate(new Date(g.deadline))}`}
      </Text>
    </Pressable>
  );
}

type NudgeIcon = React.ComponentProps<typeof Ionicons>['name'];

function Nudge({
  icon,
  title,
  body,
  onPress,
  onDismiss,
  testID,
}: {
  icon: NudgeIcon;
  title: string;
  body: string;
  onPress: () => void;
  onDismiss: () => void;
  testID?: string;
}) {
  return (
    <View style={styles.nudge}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={body}
        onPress={onPress}
        style={({ pressed }) => [styles.nudgeMain, pressed && { opacity: 0.7 }]}
      >
        <IconCircle icon={icon} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>{title}</Text>
          <Text style={[type.sub, { marginTop: 2 }]}>{body}</Text>
        </View>
      </Pressable>
      <Pressable
        testID={testID ? `${testID}-dismiss` : undefined}
        accessibilityRole="button"
        accessibilityLabel={`Not now: ${title}`}
        onPress={onDismiss}
        style={styles.dismiss}
      >
        <Ionicons name="close" size={20} color={colors.faint} />
      </Pressable>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.statValue} maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.statLabel} maxFontSizeMultiplier={1.3}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  quickLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card },
  quickLinkText: { color: colors.ink, fontWeight: '700', fontSize: 14 },
  body: { padding: space.md, gap: space.lg, paddingBottom: 120 },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 32, padding: 32, paddingBottom: 64, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  col: { gap: space.lg },
  colLeft: { flex: 5, minWidth: 0, position: 'sticky' as 'relative', top: 0 },
  colRight: { flex: 6, minWidth: 0 },
  hero: {
    backgroundColor: colors.strong,
    borderRadius: radius.lg + 6,
    alignItems: 'center',
    paddingTop: space.lg,
    paddingBottom: space.md,
    paddingHorizontal: space.md,
    gap: space.md,
  },
  heroSub: { color: colors.onStrong, opacity: 0.6, fontSize: 14, marginTop: 2 },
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
  statValue: { color: colors.onStrong, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: colors.onStrong, opacity: 0.55, fontSize: 12, marginTop: 2 },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  billAmount: { fontSize: 17, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  note: { color: colors.onStrong, opacity: 0.6, fontSize: 12, textAlign: 'center' },
  rollBtn: { height: 44, paddingHorizontal: 16 },
  seeAll: { fontSize: 14, fontWeight: '700', color: colors.accent },
  seeAllBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end', marginVertical: -10 },
  textBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  askBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  trip: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.lime, borderRadius: radius.lg, padding: space.md },
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: 6, minHeight: 132 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tileLabel: { ...type.label, color: colors.ink, flex: 1 },
  tileValue: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  tileSub: { fontSize: 13, color: colors.sub, lineHeight: 17 },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: colors.chip, overflow: 'hidden' },
  goalFill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  nudge: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg },
  nudgeMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingRight: 0 },
  dismiss: { width: 48, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  cycle: { ...type.sub, fontSize: 13, textAlign: 'center' },
});
