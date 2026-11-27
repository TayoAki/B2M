import { router } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MascotSays } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { closeRoute, RouteSheet } from '../components/RouteSheet';
import { Button, Card, EmptyState, IconCircle, Label } from '../components/ui';
import { fmt, monthlyCost, nextDue, shortDate } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

type Item = { id: string; name: string; amountCents: number; day: number };

export function SubscriptionCheck() {
  const { state, deleteBill, reviewBill } = useStore();
  const currency = state.settings.currency;
  const money = (c: number, trim = false) => fmt(c, currency, { trim });
  // Freeze the list when the check starts, so removing one does not reshuffle the rest.
  const [queue] = useState<Item[]>(() =>
    state.bills
      .filter((b) => b.kind === 'subscription')
      .sort((a, z) => monthlyCost(z) - monthlyCost(a))
      // Yearly subscriptions are compared by what they cost a month on average.
      .map((b) => ({ id: b.id, name: b.name, amountCents: monthlyCost(b), day: b.day })),
  );
  const [step, setStep] = useState(-1); // -1 overview, 0..n-1 cards, n summary
  const [cut, setCut] = useState<Item[]>([]);
  const [bounce, setBounce] = useState(0);

  const monthly = queue.reduce((s, x) => s + x.amountCents, 0);
  const saved = cut.reduce((s, x) => s + x.amountCents, 0);
  const perDay = Math.round((saved * 12) / 365);

  if (queue.length === 0) {
    return (
      <RouteSheet title="Subscription check" footer={<Button title="Add a subscription" onPress={() => router.replace('/bills')} />}>
        <Card>
          <EmptyState
            title="No subscriptions yet"
            body="Add the ones you pay for, like streaming, music or the gym, and mark them as subscriptions. Then check them here every month."
          />
        </Card>
      </RouteSheet>
    );
  }

  const decide = (item: Item, keep: boolean) => {
    if (keep) {
      haptic.select();
      reviewBill(item.id);
    } else {
      haptic.thud();
      deleteBill(item.id);
      setCut((c) => [...c, item]);
    }
    if (step + 1 >= queue.length) {
      haptic.success();
      setBounce((n) => n + 1);
    }
    setStep((s) => s + 1);
  };

  if (step === -1) {
    return (
      <RouteSheet title="Subscription check" footer={<Button testID="audit-start" title="Start the check" onPress={() => setStep(0)} />}>
        <MascotSays
          compact
          mood="happy"
          message={`Let's make sure every subscription still earns its spot. ${queue.length} to go, about a minute.`}
        />
        <Card style={{ gap: space.md }}>
          <Text style={type.h2}>
            You have {queue.length} {queue.length === 1 ? 'subscription' : 'subscriptions'} costing {money(monthly)} a month.
          </Text>
          <View style={styles.yearBox}>
            <Text style={styles.yearValue}>{money(monthly * 12)}</Text>
            <Text style={type.sub}>every year</Text>
          </View>
          <View>
            {queue.map((x, i) => (
              <View key={x.id} style={[styles.row, i < queue.length - 1 && styles.border]}>
                <IconCircle icon="repeat" size={34} />
                <Text style={[type.body, { flex: 1, fontWeight: '600' }]}>{x.name}</Text>
                <Text style={styles.amount}>{money(x.amountCents)}</Text>
              </View>
            ))}
          </View>
        </Card>
        <Text style={[type.sub, { fontSize: 13 }]}>
          Cancelling here removes it from your plan. You still need to cancel with the company so the charge stops.
        </Text>
      </RouteSheet>
    );
  }

  if (step >= queue.length) {
    return (
      <RouteSheet title="Subscription check" footer={<Button testID="audit-done" title="Done" onPress={closeRoute} />}>
        <MascotSays
          compact
          mood="cheer"
          bounceKey={bounce}
          message={
            cut.length
              ? `You just gave yourself ${money(perDay)} more to spend every day.`
              : 'Everything stays. You know exactly what you pay for.'
          }
        />
        {cut.length ? (
          <Card style={{ gap: space.md }}>
            <Label>Cut this time</Label>
            <Text style={styles.big}>{money(saved)} a month back</Text>
            <Text style={type.sub}>
              That is {money(saved * 12, true)} a year, or about {money(perDay)} a day.
            </Text>
            {cut.map((x) => (
              <View key={x.id} style={styles.row}>
                <IconCircle icon="cut-outline" size={34} color={colors.coral} />
                <Text style={[type.body, { flex: 1, fontWeight: '600' }]}>{x.name}</Text>
                <Text style={styles.amount}>{money(x.amountCents)}</Text>
              </View>
            ))}
            <Text style={[type.sub, { fontSize: 13 }]}>Now cancel each of these with the company, so the charge actually stops.</Text>
          </Card>
        ) : null}
        <Text style={[type.sub, { textAlign: 'center' }]}>
          Kept {queue.length - cut.length} of {queue.length}. Check again next month.
        </Text>
      </RouteSheet>
    );
  }

  const item = queue[step];
  const bill = state.bills.find((b) => b.id === item.id);
  const next = nextDue(bill ?? { ...item, kind: 'subscription', updatedAt: 0 });
  return (
    <RouteSheet
      title="Subscription check"
      footer={
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button testID="audit-cancel" title="Cancel it" variant="danger" style={{ flex: 1 }} onPress={() => decide(item, false)} />
          <Button testID="audit-keep" title="Keep it" style={{ flex: 1 }} onPress={() => decide(item, true)} />
        </View>
      }
    >
      <View style={{ gap: space.xs }}>
        <Text style={type.sub}>
          {step + 1} of {queue.length}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${((step + 1) / queue.length) * 100}%` }]} />
        </View>
      </View>
      <FadeInUp key={item.id}>
        <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
          <IconCircle icon="repeat" size={64} />
          <Text style={[type.title, { textAlign: 'center' }]}>{item.name}</Text>
          <Text style={styles.big}>{money(item.amountCents)} a month</Text>
          <Text style={type.sub}>
            {money(item.amountCents * 12, true)} a year · renews next {shortDate(next)}
          </Text>
        </Card>
      </FadeInUp>
      <Text style={[type.h2, { textAlign: 'center' }]}>Did you use it this month?</Text>
      <Text style={[type.sub, { textAlign: 'center', marginTop: -space.md }]}>
        If you would not sign up for it again today, it is probably time to let it go.
      </Text>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  amount: { fontSize: 16, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  yearBox: { backgroundColor: colors.coralSoft, borderRadius: radius.md, padding: space.md, alignItems: 'center' },
  yearValue: { fontSize: 32, fontWeight: '800', color: colors.coral, letterSpacing: -1 },
  big: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.strong },
});
