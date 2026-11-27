import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillsEditor } from '../components/BillsEditor';
import { Mascot } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { CurrencyPicker, PaydayPicker } from '../components/PlanFields';
import { Button, Card, Field, Money } from '../components/ui';
import { centsToInput, computeBudget, fmt, parseCents } from '../lib/budget';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const STEPS = 5;

export function Onboarding() {
  const { state, updateSettings } = useStore();
  const { settings } = state;
  const [step, setStep] = useState(0);
  const [income, setIncome] = useState(centsToInput(settings.incomeCents));
  const [savings, setSavings] = useState(centsToInput(settings.savingsCents));

  const b = computeBudget(state);
  const next = () => setStep((s) => s + 1);
  const canContinue = step === 1 ? parseCents(income) > 0 : true;

  const onContinue = () => {
    if (step === 1) updateSettings({ incomeCents: parseCents(income) });
    if (step === 3) updateSettings({ savingsCents: parseCents(savings) });
    if (step === STEPS - 1) updateSettings({ onboarded: true });
    else next();
  };

  if (step === 0) {
    return (
      <SafeAreaView style={[styles.wrap, { backgroundColor: colors.ink }]}>
        <StatusBar style="light" />
        <View style={styles.welcome}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: space.xl }}>
            <FadeInUp style={styles.badge}>
              <Text style={styles.badgeText}>Left today</Text>
              <Money cents={4250} currency="$" size={56} color={colors.ink} />
            </FadeInUp>
            <View style={styles.halo}>
              <Mascot size={112} mood="wave" onPress={() => {}} />
            </View>
          </View>
          <Text style={styles.welcomeTitle}>One number.{'\n'}Every day.</Text>
          <Text style={styles.welcomeBody}>
            Meet Nia. Together you will always know what you can spend today and still make it to payday. Logging a
            purchase takes about three seconds.
          </Text>
          <View style={{ gap: 10, marginTop: space.lg }}>
            {['No bank login', 'No account or sign-up', 'Your data stays on this phone'].map((t) => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="checkmark-circle" size={20} color={colors.lime} />
                <Text style={{ color: '#fff', fontSize: 16 }}>{t}</Text>
              </View>
            ))}
          </View>
        </View>
        <View style={styles.footer}>
          <Pressable
            testID="get-started"
            accessibilityRole="button"
            accessibilityLabel="Get started"
            onPress={next}
            style={({ pressed }) => [styles.limeButton, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.limeButtonText}>Get started</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.wrap}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          <Pressable onPress={() => setStep((s) => s - 1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </Pressable>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${(step / (STEPS - 1)) * 100}%` }]} />
          </View>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {step === 1 && (
            <>
              <Text style={type.title}>What do you take home each month?</Text>
              <Text style={styles.help}>After tax. A rough number is fine, and you can change it any time.</Text>
              <Field
                label="Monthly income"
                prefix={settings.currency}
                value={income}
                onChangeText={setIncome}
                placeholder="3,000"
                keyboardType="decimal-pad"
                autoFocus
                testID="income"
              />
              <CurrencyPicker value={settings.currency} onChange={(c) => updateSettings({ currency: c })} />
              <PaydayPicker value={settings.payday} onChange={(d) => updateSettings({ payday: d })} />
            </>
          )}
          {step === 2 && (
            <>
              <Text style={type.title}>Which bills come out every month?</Text>
              <Text style={styles.help}>
                These are set aside first, so your daily number only covers money you can actually spend.
              </Text>
              <BillsEditor />
            </>
          )}
          {step === 3 && (
            <>
              <Text style={type.title}>Want to put some aside?</Text>
              <Text style={styles.help}>Optional. Anything you save is kept out of your daily number.</Text>
              <Field
                label="Save each month"
                prefix={settings.currency}
                value={savings}
                onChangeText={setSavings}
                placeholder="0"
                keyboardType="decimal-pad"
                autoFocus
                testID="savings"
              />
            </>
          )}
          {step === 4 && (
            <>
              <View style={{ alignItems: 'center', marginBottom: -space.md }}>
                <Mascot size={110} mood="cheer" onPress={() => {}} />
              </View>
              <Text style={type.title}>Here is your number.</Text>
              <Text style={styles.help}>
                It resets every morning. Spend less today and tomorrow goes up. Spend more and it evens out over the
                days left.
              </Text>
              <Card style={{ backgroundColor: colors.ink, alignItems: 'center', paddingVertical: space.xl }}>
                <Text style={[type.label, { color: colors.lime }]}>You can spend today</Text>
                <Money cents={b.allowanceToday} currency={settings.currency} size={60} color="#fff" />
                <Text style={{ color: '#fff', opacity: 0.7, marginTop: 4 }}>
                  {b.daysLeft} {b.daysLeft === 1 ? 'day' : 'days'} until payday
                </Text>
              </Card>
              <Card style={{ gap: 12 }}>
                <Line label="Monthly income" value={fmt(settings.incomeCents, settings.currency, { trim: true })} />
                <Line label="Bills" value={'-' + fmt(b.billsTotal, settings.currency, { trim: true })} />
                <Line label="Savings" value={'-' + fmt(settings.savingsCents, settings.currency, { trim: true })} />
                <View style={{ height: 1, backgroundColor: colors.line }} />
                <Line label="Free to spend this cycle" value={fmt(b.spendable, settings.currency, { trim: true })} bold />
              </Card>
              {b.spendable <= 0 ? (
                <Text style={[styles.help, { color: colors.coral }]}>
                  Your bills and savings are more than your income. Go back and adjust them to get a daily number.
                </Text>
              ) : null}
            </>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <Button
            testID="continue"
            title={step === STEPS - 1 ? 'Start using Leftover' : step === 2 && state.bills.length === 0 ? 'Skip for now' : 'Continue'}
            onPress={onContinue}
            disabled={!canContinue}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[type.body, bold && { fontWeight: '700' }]}>{label}</Text>
      <Text style={[type.body, { fontVariant: ['tabular-nums'] }, bold && { fontWeight: '700' }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  welcome: { flex: 1, padding: space.lg, justifyContent: 'center' },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    transform: [{ rotate: '-3deg' }],
  },
  halo: {
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space.sm,
  },
  badgeText: { ...type.label, color: colors.ink },
  welcomeTitle: { color: '#fff', fontSize: 44, fontWeight: '800', letterSpacing: -1.5, lineHeight: 46 },
  welcomeBody: { color: '#fff', opacity: 0.75, fontSize: 17, lineHeight: 25, marginTop: space.md },
  limeButton: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  limeButtonText: { fontSize: 17, fontWeight: '700', color: colors.ink },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.md },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  body: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
  help: { ...type.sub, fontSize: 16, lineHeight: 23, marginTop: -space.sm },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.md, paddingTop: space.sm },
});
