import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillsEditor } from '../components/BillsEditor';
import { Mascot } from '../components/Mascot';
import { ReminderAsk } from '../components/ReminderAsk';
import { FeaturePicker } from '../components/FeaturePicker';
import { parseBackup, pickBackup } from '../lib/backup';
import { FadeInUp } from '../components/motion';
import { CurrencyPicker, PaySchedulePicker } from '../components/PlanFields';
import { Button, Card, Field, Money } from '../components/ui';
import { centsToInput, computeBudget, Features, fmt, parseCents, shortDate } from '../lib/budget';
import { useAccount } from '../components/Account';
import { SignInForm } from '../components/SignInForm';
import { router } from 'expo-router';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const STEPS = 8;

export function Onboarding() {
  const { state, updateSettings, restore } = useStore();
  const account = useAccount();
  const [restoreError, setRestoreError] = useState('');
  const { settings } = state;
  const [step, setStep] = useState(0);
  const [income, setIncome] = useState(centsToInput(settings.incomeCents));
  const [savings, setSavings] = useState(centsToInput(settings.savingsCents));

  const b = computeBudget(state);
  const next = () => setStep((s) => s + 1);
  // Everyday budgeting is always on; the rest starts off so the app stays simple until you want more.
  const [features, setFeatures] = useState<Features>({ business: false, investing: false, travel: false, together: false });
  const canContinue = step === 1 ? parseCents(income) > 0 : true;

  const onContinue = () => {
    if (step === 1) updateSettings({ incomeCents: parseCents(income) });
    if (step === 2) updateSettings({ savingsCents: parseCents(savings) });
    if (step === 5) updateSettings({ features });
    if (step === STEPS - 1) updateSettings({ onboarded: true, startedAt: Date.now() });
    else next();
  };

  if (step === 0) {
    return (
      <SafeAreaView style={[styles.wrap, { backgroundColor: colors.strong }]}>
        <StatusBar style="light" />
        <View style={styles.welcome}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: space.xl }}>
            <FadeInUp style={styles.badge}>
              <Text style={styles.badgeText}>Left today</Text>
              <Money cents={4250} currency="$" size={56} color={colors.onLime} />
            </FadeInUp>
            <View style={styles.halo}>
              <Mascot size={150} mood="wave" onPress={() => {}} />
            </View>
          </View>
          <Text style={styles.welcomeTitle}>One number.{'\n'}Every day.</Text>
          <Text style={styles.welcomeBody}>
            Meet Nia. Together you will always know what you can spend today and still make it to payday. Logging a
            purchase takes about three seconds.
          </Text>
          <View style={{ gap: 10, marginTop: space.lg }}>
            {['No bank login', 'No password, just your email', 'Ask Claude or ChatGPT about your budget'].map((t) => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Ionicons name="checkmark-circle" size={20} color={colors.lime} />
                <Text style={{ color: colors.onStrong, fontSize: 16 }}>{t}</Text>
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
          <Pressable
            testID="welcome-restore"
            accessibilityRole="button"
            accessibilityLabel="Restore from a backup"
            onPress={async () => {
              try {
                const text = await pickBackup();
                if (text) restore(parseBackup(text).data);
              } catch (e) {
                setRestoreError(e instanceof Error ? e.message : 'Could not read that file.');
              }
            }}
            style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, marginTop: space.xs }}
          >
            <Text style={{ color: colors.onStrong, opacity: 0.75, fontWeight: '600' }}>Restore from a backup</Text>
          </Pressable>
          <Pressable
            testID="welcome-signin"
            accessibilityRole="button"
            accessibilityLabel="I already have an account"
            onPress={() => router.push('/signin')}
            style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md }}
          >
            <Text style={{ color: colors.onStrong, opacity: 0.75, fontWeight: '600' }}>I already have an account</Text>
          </Pressable>
          {restoreError ? <Text style={{ color: colors.coralBright, textAlign: 'center' }}>{restoreError}</Text> : null}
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
              <Text style={type.title}>What do you take home each paycheck?</Text>
              <Text style={styles.help}>After tax. Use a typical paycheck. You can change it any time.</Text>
              <Field
                label={settings.incomeKind === 'varies' ? 'A paycheck you can count on' : 'Take-home pay per paycheck'}
                prefix={settings.currency}
                value={income}
                onChangeText={setIncome}
                placeholder="1,600"
                keyboardType="decimal-pad"
                autoFocus
                testID="income"
              />
              <Pressable
                testID="income-varies"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: settings.incomeKind === 'varies' }}
                onPress={() => updateSettings({ incomeKind: settings.incomeKind === 'varies' ? 'steady' : 'varies' })}
                style={styles.varies}
              >
                <Ionicons name={settings.incomeKind === 'varies' ? 'checkbox' : 'square-outline'} size={22} color={settings.incomeKind === 'varies' ? colors.accent : colors.sub} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>My pay changes from paycheck to paycheck</Text>
                  <Text style={[type.sub, { fontSize: 13 }]}>
                    {settings.incomeKind === 'varies'
                      ? 'Use a lean paycheck. Anything above it goes to a buffer that tops up the short ones.'
                      : 'Gig work, tips, commission or your own business.'}
                  </Text>
                </View>
              </Pressable>
              <PaySchedulePicker value={settings.pay} onChange={(pay) => updateSettings({ pay })} />
              <CurrencyPicker value={settings.currency} onChange={(c) => updateSettings({ currency: c })} />
            </>
          )}
          {step === 2 && (
            <>
              <Text style={type.title}>Pay yourself first.</Text>
              <Text style={styles.help}>
                Before any bill or purchase, decide what goes to future you. It comes off the top of every paycheck, so
                your daily number never touches it. Even a little counts.
              </Text>
              <Field
                label="Paid to you, each paycheck"
                prefix={settings.currency}
                value={savings}
                onChangeText={setSavings}
                placeholder="0"
                keyboardType="decimal-pad"
                autoFocus
                testID="savings"
              />
              <Pressable
                testID="save-eyl"
                accessibilityRole="button"
                accessibilityLabel="Use the 55 20 15 10 plan"
                onPress={() => {
                  const inc = parseCents(income);
                  setSavings(centsToInput(Math.round(inc * 0.15)));
                  updateSettings({ investCents: Math.round(inc * 0.2), shareCents: Math.round(inc * 0.1) });
                }}
                style={[styles.eyl, settings.investCents > 0 && styles.eylOn]}
              >
                <Text style={[styles.eylTitle, settings.investCents > 0 && { color: colors.onAccent }]}>Use the 55 / 20 / 15 / 10 plan</Text>
                <Text style={[styles.eylBody, settings.investCents > 0 && { color: colors.onAccent, opacity: 0.8 }]}>
                  {settings.investCents > 0
                    ? `${fmt(settings.investCents, settings.currency, { trim: true })} to invest and ${fmt(settings.shareCents, settings.currency, { trim: true })} to share are set aside too. Fine-tune it later in Settings.`
                    : '15% saved, 20% invested, 10% shared, 55% to live on. From You Deserve to Be Rich.'}
                </Text>
              </Pressable>
              <Text style={[type.label, { marginTop: -4 }]}>Or just save</Text>
              <View style={styles.quick}>
                {[5, 10, 15].map((pct) => {
                  const cents = Math.round((parseCents(income) * pct) / 100);
                  return (
                    <Pressable
                      key={pct}
                      testID={`save-${pct}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${pct} percent`}
                      onPress={() => {
                        setSavings(centsToInput(cents));
                        updateSettings({ investCents: 0, shareCents: 0 });
                      }}
                      style={[styles.quickChip, parseCents(savings) === cents && cents > 0 && styles.quickOn]}
                    >
                      <Text style={[styles.quickPct, parseCents(savings) === cents && cents > 0 && { color: colors.onStrong }]}>{pct}%</Text>
                      <Text style={[styles.quickAmt, parseCents(savings) === cents && cents > 0 && { color: colors.onStrong }]}>
                        {fmt(cents, settings.currency, { trim: true })}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          {step === 3 && (
            <>
              <Text style={type.title}>Which bills come out every month?</Text>
              <Text style={styles.help}>
                Each bill is set aside from the paycheck it falls in, so your daily number only covers money you can
                actually spend. Mark subscriptions so you can check them later.
              </Text>
              <BillsEditor />
            </>
          )}
          {step === 5 && (
            <>
              <Text style={type.title}>What else can I help with?</Text>
              <Text style={styles.help}>Pick what fits your life. The rest stays out of your way, and you can change this any time in Settings.</Text>
              <FeaturePicker value={features} onChange={setFeatures} />
              <Text
                testID="feature-all"
                onPress={() => setFeatures({ business: true, investing: true, travel: true, together: true })}
                style={[styles.help, { textAlign: 'center', color: colors.accent, fontWeight: '700', paddingVertical: space.sm }]}
              >
                Show me everything
              </Text>
            </>
          )}
          {step === 6 && (
            <>
              <Text style={type.title}>Save your budget</Text>
              <Text style={styles.help}>
                {account.status === 'signed-in'
                  ? `You're signed in as ${account.user?.email ?? 'your email'}. Your budget is saved to your account.`
                  : 'Sign in with your email to keep your budget safe if you lose your phone, and to ask Claude or ChatGPT about it.'}
              </Text>
              {account.status === 'signed-in' ? null : account.available === false ? (
                <Card>
                  <Text style={type.body}>Accounts are not available right now. You can sign in later from Settings.</Text>
                </Card>
              ) : (
                <SignInForm cta="Email me a link" onSignedIn={(r) => r === 'pushed' && next()} />
              )}
            </>
          )}
          {step === 7 && (
            <ReminderAsk onDone={() => updateSettings({ onboarded: true, startedAt: Date.now() })} />
          )}
          {step === 4 && (
            <>
              <View style={{ alignItems: 'center', marginBottom: -space.md }}>
                <Mascot size={140} mood="cheer" onPress={() => {}} />
              </View>
              <Text style={type.title}>Here is your number.</Text>
              <Text style={styles.help}>
                It resets every morning. Spend less today and tomorrow goes up. Spend more and it evens out over the
                days left.
              </Text>
              <Card style={{ backgroundColor: colors.strong, alignItems: 'center', paddingVertical: space.xl }}>
                <Text style={[type.label, { color: colors.lime }]}>You can spend today</Text>
                <Money cents={b.allowanceToday} currency={settings.currency} size={60} color={colors.onStrong} />
                <Text style={{ color: colors.onStrong, opacity: 0.7, marginTop: 4 }}>
                  {b.daysLeft} {b.daysLeft === 1 ? 'day' : 'days'} until payday
                </Text>
              </Card>
              <Card style={{ gap: 12 }}>
                <Line label="This paycheck" value={fmt(settings.incomeCents, settings.currency, { trim: true })} />
                <Line label="Paid to you first" value={'-' + fmt(settings.savingsCents + settings.investCents, settings.currency, { trim: true })} />
                {settings.shareCents > 0 ? (
                  <Line label="Set aside to share" value={'-' + fmt(settings.shareCents, settings.currency, { trim: true })} />
                ) : null}
                <Line label="Bills before next payday" value={'-' + fmt(b.billsTotal, settings.currency, { trim: true })} />
                {b.plannedTotal > 0 ? (
                  <Line label="Saving ahead for yearly bills" value={'-' + fmt(b.plannedTotal, settings.currency, { trim: true })} />
                ) : null}
                {b.otherIncome.map((o) => (
                  <Line key={o.source.id + o.date.getTime()} label={`${o.source.name}, ${shortDate(o.date)}`} value={'+' + fmt(o.amountCents, settings.currency, { trim: true })} />
                ))}
                {b.holdBack > 0 ? (
                  <Line label="Held back for next paycheck's bills" value={'-' + fmt(b.holdBack, settings.currency, { trim: true })} />
                ) : null}
                <View style={{ height: 1, backgroundColor: colors.line }} />
                <Line label="Free to spend this paycheck" value={fmt(b.spendable, settings.currency, { trim: true })} bold />
              </Card>
              {b.spendable <= 0 || b.spendable < settings.incomeCents * 0.15 ? (
                <Card testID="plan-warning" style={{ gap: space.sm, backgroundColor: colors.coralSoft }}>
                  <Text style={[type.body, { fontWeight: '800', color: colors.coral }]}>
                    {b.spendable <= 0 ? 'This plan does not fit your paycheck' : `Only ${fmt(b.allowanceToday, settings.currency)} a day to live on`}
                  </Text>
                  <Text style={[type.sub, { color: colors.ink }]}>
                    {b.spendable <= 0
                      ? 'Your bills and money set aside add up to more than you take home.'
                      : 'After bills and money set aside there is very little left for food and getting around.'}
                    {settings.investCents > 0 || settings.shareCents > 0
                      ? ' Start smaller: save 10% for now and grow it later.'
                      : ' Go back and lower your savings or check your bills.'}
                  </Text>
                  {settings.investCents > 0 || settings.shareCents > 0 || settings.savingsCents > settings.incomeCents * 0.1 ? (
                    <Button
                      testID="plan-smaller"
                      title={`Save ${fmt(Math.round(settings.incomeCents * 0.1), settings.currency, { trim: true })} instead`}
                      onPress={() => {
                        const ten = Math.round(settings.incomeCents * 0.1);
                        setSavings(centsToInput(ten));
                        updateSettings({ savingsCents: ten, investCents: 0, shareCents: 0 });
                      }}
                    />
                  ) : null}
                </Card>
              ) : null}
            </>
          )}
        </ScrollView>

        <View style={[styles.footer, step === 7 && { display: 'none' }]}>
          <Button
            testID="continue"
            title={step === 6 ? (account.status === 'signed-in' ? 'Continue' : 'Not now') : step === 5 ? 'Almost done' : step === 4 ? 'Continue' : step === 3 && state.bills.length === 0 ? 'Skip for now' : step === 2 && parseCents(savings) === 0 ? 'Not right now' : 'Continue'}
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
  varies: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 },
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
  halo: { marginLeft: space.sm, marginBottom: -6 },
  badgeText: { ...type.label, color: colors.onLime },
  welcomeTitle: { color: colors.onStrong, fontSize: 44, fontWeight: '800', letterSpacing: -1.5, lineHeight: 46 },
  welcomeBody: { color: colors.onStrong, opacity: 0.75, fontSize: 17, lineHeight: 25, marginTop: space.md },
  limeButton: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  limeButtonText: { fontSize: 17, fontWeight: '700', color: colors.onLime },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.md },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.strong },
  body: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
  help: { ...type.sub, fontSize: 16, lineHeight: 23, marginTop: -space.sm },
  quick: { flexDirection: 'row', gap: space.sm },
  eyl: { padding: space.md, borderRadius: radius.lg, backgroundColor: colors.greenSoft, gap: 4, borderWidth: 1.5, borderColor: colors.greenSoft },
  eylOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  eylTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  eylBody: { ...type.sub, fontSize: 13, lineHeight: 18 },
  quickChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  quickOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  quickPct: { fontSize: 16, fontWeight: '800', color: colors.ink },
  quickAmt: { ...type.sub, fontSize: 13, marginTop: 2 },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.md, paddingTop: space.sm },
});
