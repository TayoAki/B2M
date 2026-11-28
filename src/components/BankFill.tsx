import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Api from '../lib/bankApi';
import { findBills, findPay, type FoundBill, type FoundPay } from '../lib/bankSetup';
import { fmt, ordinal, type PaySchedule } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { useAccount } from './Account';
import { SignInForm } from './SignInForm';
import { StepUpSheet } from './StepUpSheet';
import { Button } from './ui';

const scheduleText = (p: PaySchedule, cur: string) =>
  p.kind === 'biweekly'
    ? `every other ${new Date(p.anchor).toLocaleDateString(undefined, { weekday: 'long' })}`
    : p.kind === 'semimonthly'
      ? 'on the 15th and the last day'
      : `monthly on the ${p.day === 31 ? 'last day' : ordinal(p.day)}`;

/**
 * "Fill it in from my bank": sign in if needed, confirm it is you, connect through Plaid, then
 * show the paycheck and bills found, each with a switch. Nothing is used until you tap Use these.
 */
export function BankFill({ onDone }: { onDone: () => void }) {
  const { state, updateSettings, saveBill } = useStore();
  const account = useAccount();
  const cur = state.settings.currency;
  const money = (c: number) => fmt(c, cur, { trim: true });
  const [phase, setPhase] = useState<'idle' | 'signin' | 'connecting' | 'importing' | 'review' | 'none'>('idle');
  const [error, setError] = useState('');
  const [pay, setPay] = useState<FoundPay | null>(null);
  const [bills, setBills] = useState<(FoundBill & { on: boolean })[]>([]);
  const [usePay, setUsePay] = useState(true);
  const [stepUp, setStepUp] = useState<{ resolve: (ok: boolean) => void } | null>(null);

  if (!account.bank) return null;

  const connect = async () => {
    setError('');
    const ok = await new Promise<boolean>((resolve) => setStepUp({ resolve }));
    if (!ok) return setPhase('idle');
    setPhase('connecting');
    try {
      const token = await Api.linkToken();
      let open: typeof import('../lib/plaidLink').openPlaidLink;
      try {
        open = (await import('../lib/plaidLink')).openPlaidLink;
      } catch {
        throw new Error('Connecting a bank needs the full Leftover app.');
      }
      const r = await open(token);
      if ('cancelled' in r) {
        setError(r.error ?? '');
        return setPhase('idle');
      }
      await Api.exchange(r.publicToken, r.institution);
      updateSettings({ bankConnected: true });
      setPhase('importing');
      // The first transactions usually arrive within seconds; give it up to about a minute.
      for (let i = 0; i < 20; i++) {
        const s = i % 4 === 0 ? await Api.syncBank() : await Api.getBank();
        const p = findPay(s.inbox);
        if (p || i === 19) {
          const b = findBills(s.inbox, state.bills.map((x) => x.name));
          setPay(p);
          setBills(b.map((x) => ({ ...x, on: true })));
          setPhase(p || b.length ? 'review' : 'none');
          return;
        }
        await new Promise((res) => setTimeout(res, 3000));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect the bank.');
      setPhase('idle');
    }
  };

  const start = () => {
    haptic.select();
    if (account.status !== 'signed-in') setPhase('signin');
    else connect();
  };

  const apply = () => {
    haptic.success();
    if (pay && usePay) updateSettings({ incomeCents: pay.incomeCents, pay: pay.pay, incomeKind: pay.varies ? 'varies' : 'steady' });
    for (const b of bills.filter((x) => x.on)) saveBill({ name: b.name, amountCents: b.amountCents, day: b.day, kind: b.kind, every: 1 });
    onDone();
  };

  const sheet = (
    <StepUpSheet
      visible={!!stepUp}
      reason="Confirm it is you before connecting a bank."
      onDone={(ok) => {
        stepUp?.resolve(ok);
        setStepUp(null);
      }}
    />
  );

  if (phase === 'idle')
    return (
      <View style={{ gap: 4 }}>
        <Pressable testID="bank-fill" accessibilityRole="button" onPress={start} style={({ pressed }) => [styles.offer, pressed && { opacity: 0.85 }]}>
          <Ionicons name="flash" size={20} color={colors.onLime} />
          <View style={{ flex: 1 }}>
            <Text style={styles.offerTitle}>Fill it in from my bank</Text>
            <Text style={styles.offerSub}>Finds your pay and bills. Read only, through Plaid.</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.onLime} />
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {sheet}
      </View>
    );

  if (phase === 'signin')
    return (
      <View style={styles.panel}>
        <Text style={type.h2}>First, your email</Text>
        <Text style={type.sub}>Your bank connection belongs to your account.</Text>
        <SignInForm cta="Email me a code" onSignedIn={() => connect()} />
        <Button title="Back" variant="ghost" onPress={() => setPhase('idle')} />
        {sheet}
      </View>
    );

  if (phase === 'connecting' || phase === 'importing')
    return (
      <View testID="bank-fill-busy" style={[styles.panel, { alignItems: 'center' }]}>
        <ActivityIndicator color={colors.ink} />
        <Text style={type.body}>{phase === 'connecting' ? 'Connecting…' : 'Looking for your pay and bills…'}</Text>
        {sheet}
      </View>
    );

  if (phase === 'none')
    return (
      <View style={styles.panel}>
        <Text style={type.body}>Connected. Nothing repeats yet, so fill in your pay below. New bills will show up on the bank screen.</Text>
      </View>
    );

  return (
    <View testID="bank-fill-review" style={styles.panel}>
      <Text style={type.h2}>Here is what I found</Text>
      {pay ? (
        <Toggle testID="bank-fill-pay" on={usePay} onPress={() => setUsePay(!usePay)} title={`Pay: ${money(pay.incomeCents)}${pay.varies ? ' (it varies)' : ''}`} sub={`${scheduleText(pay.pay, cur)}, from ${pay.name}`} />
      ) : (
        <Text style={type.sub}>No paycheck yet. Fill it in below.</Text>
      )}
      {bills.map((b, i) => (
        <Toggle
          key={b.name}
          testID={`bank-fill-bill-${i}`}
          on={b.on}
          onPress={() => setBills(bills.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))}
          title={`${b.name}: ${money(b.amountCents)}`}
          sub={`${b.kind === 'subscription' ? 'Subscription' : 'Bill'}, on the ${ordinal(b.day)}`}
        />
      ))}
      <Button testID="bank-fill-use" title="Use these" onPress={apply} />
    </View>
  );
}

function Toggle({ on, onPress, title, sub, testID }: { on: boolean; onPress: () => void; title: string; sub: string; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress} style={styles.row}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.accent : colors.sub} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '700' }]}>{title}</Text>
        <Text style={[type.sub, { fontSize: 13 }]}>{sub}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  offer: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.lime },
  offerTitle: { fontSize: 16, fontWeight: '800', color: colors.onLime },
  offerSub: { fontSize: 13, color: colors.onLime, opacity: 0.75 },
  panel: { gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52 },
  error: { color: colors.coral, fontWeight: '600' },
});
