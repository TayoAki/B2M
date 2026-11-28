import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAccount } from '../components/Account';
import { BillsEditor } from '../components/BillsEditor';
import { Mascot, MascotSays } from '../components/Mascot';
import { ChooseBudget, SignInForm } from '../components/SignInForm';
import { parseBackup, pickBackup } from '../lib/backup';
import { FadeInUp } from '../components/motion';
import { CurrencyPicker, PaySchedulePicker } from '../components/PlanFields';
import { Button, Card, Field, Money } from '../components/ui';
import { addDays, centsToInput, computeBudget, fmt, parseCents, paychecksPerMonth, shortDate, startOfDay } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { QUESTIONS, settingsFrom, setUpLines, type Question, type QuizAnswers } from '../lib/quiz';
import { router } from 'expo-router';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

type StepId = 'welcome' | Question['id'] | 'pay' | 'savings' | 'bills' | 'number' | 'account';
const GOAL_AMOUNTS = [50000, 100000, 250000, 500000];

/**
 * Welcome, a few one-tap questions, pay, pay yourself first, bills, your number, then (optionally)
 * saving it all to an account. Everything else is offered later, on Today.
 */
export function Onboarding() {
  const { state, updateSettings, restore, setGoal } = useStore();
  const account = useAccount();
  const [restoreError, setRestoreError] = useState('');
  const { settings } = state;
  const [step, setStep] = useState(0);
  const [income, setIncome] = useState(centsToInput(settings.incomeCents));
  const [savings, setSavings] = useState(centsToInput(settings.savingsCents));
  const [answers, setAnswers] = useState<QuizAnswers>(settings.quiz ?? {});
  const [goalCents, setGoalCents] = useState(0);
  const [choosing, setChoosing] = useState(false);

  // Saving to an account is the last step, only when accounts exist and you are not signed in already.
  const flow: StepId[] = ['welcome', ...QUESTIONS.map((q) => q.id), 'pay', 'savings', 'bills', 'number', ...(account.available ? (['account'] as const) : [])];
  const signedInAlready = account.status === 'signed-in' && !choosing;
  const id = flow[step];
  const lastQuiz = QUESTIONS.length;
  const b = computeBudget(state);
  const next = () => setStep((s) => s + 1);
  const canContinue = id === 'pay' ? parseCents(income) > 0 : true;

  // The plan's reach: when this goal would be met at this paycheck's savings.
  const saveCents = parseCents(savings);
  const checksPerYear = paychecksPerMonth(settings.pay) * 12;
  const goalChecks = goalCents > 0 && saveCents > 0 ? Math.ceil(goalCents / saveCents) : 0;
  const goalDate = goalChecks ? addDays(new Date(), Math.round((goalChecks * 365) / checksPerYear)) : null;

  const finish = (pulled = false) => {
    // Everyday budgeting is always on; the rest starts off unless an answer turned it on.
    if (pulled) updateSettings({ onboarded: true });
    else updateSettings({ onboarded: true, startedAt: new Date().getTime(), features: settings.features ?? { business: false, investing: false, travel: false, together: false } });
  };

  const leaveQuiz = (a: QuizAnswers) => {
    updateSettings(settingsFrom(a, settings));
  };

  const answer = (q: Question, value: string) => {
    haptic.select();
    const a = { ...answers, [q.id]: value } as QuizAnswers;
    setAnswers(a);
    if (step === lastQuiz) leaveQuiz(a);
    // A beat to see the choice land; only moves on if you are still on this question.
    const from = step;
    setTimeout(() => setStep((s) => (s === from ? from + 1 : s)), 160);
  };
  const toggle = (q: Question, value: string) => {
    haptic.select();
    const list = ((answers[q.id] as string[] | undefined) ?? []).filter((v) => v !== value);
    if (!((answers[q.id] as string[] | undefined) ?? []).includes(value)) list.push(value);
    setAnswers({ ...answers, [q.id]: list } as QuizAnswers);
  };
  const skipQuestion = () => {
    if (step === lastQuiz) leaveQuiz(answers);
    next();
  };

  const onContinue = () => {
    const q = QUESTIONS.find((x) => x.id === id);
    if (q) return skipQuestion();
    if (id === 'pay') updateSettings({ incomeCents: parseCents(income) });
    if (id === 'savings') {
      updateSettings({ savingsCents: saveCents });
      if (goalCents > 0) {
        const now = startOfDay(new Date());
        setGoal({
          kind: 'save',
          targetCents: goalCents,
          deadline: (goalDate ?? addDays(now, 365)).getTime(),
          startedAt: now.getTime(),
          startCents: 0,
          deposits: [],
        });
      }
    }
    if (step === flow.length - 1 || (id === 'number' && signedInAlready)) finish();
    else next();
  };

  const question = QUESTIONS.find((x) => x.id === id);

  if (id === 'welcome') {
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
            <View style={[styles.progressFill, { width: `${(step / (flow.length - 1)) * 100}%` }]} />
          </View>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {question && (
            <>
              <MascotSays mood={step === 1 ? 'wave' : 'happy'} message={step === 1 ? `Hi, I'm Nia. ${question.ask}` : question.ask} compact />
              {question.help ? <Text style={styles.help}>{question.help}</Text> : null}
              <View style={{ gap: space.sm }}>
                {question.choices.map((c) => {
                  const picked = question.multi ? ((answers[question.id] as string[] | undefined) ?? []).includes(c.value) : answers[question.id] === c.value;
                  return (
                    <Pressable
                      key={c.value}
                      testID={`quiz-${question.id}-${c.value}`}
                      accessibilityRole={question.multi ? 'checkbox' : 'button'}
                      accessibilityState={question.multi ? { checked: picked } : { selected: picked }}
                      onPress={() => (question.multi ? toggle(question, c.value) : answer(question, c.value))}
                      style={({ pressed }) => [styles.choice, picked && styles.choiceOn, pressed && { opacity: 0.85 }]}
                    >
                      <Ionicons name={c.icon as React.ComponentProps<typeof Ionicons>['name']} size={22} color={picked ? colors.onStrong : colors.ink} />
                      <Text style={[styles.choiceText, picked && { color: colors.onStrong }]}>{c.label}</Text>
                      {question.multi ? <Ionicons name={picked ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={picked ? colors.lime : colors.sub} /> : null}
                    </Pressable>
                  );
                })}
                {question.multi ? (
                  <Pressable
                    testID={`quiz-${question.id}-none`}
                    accessibilityRole="button"
                    onPress={() => {
                      haptic.select();
                      const a = { ...answers, [question.id]: [] } as QuizAnswers;
                      setAnswers(a);
                      if (step === lastQuiz) leaveQuiz(a);
                      next();
                    }}
                    style={({ pressed }) => [styles.choice, { justifyContent: 'center' }, pressed && { opacity: 0.85 }]}
                  >
                    <Text style={[styles.choiceText, { flex: 0, color: colors.sub }]}>{question.none}</Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          )}
          {id === 'pay' && (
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
          {id === 'savings' && (
            <>
              <Text style={type.title}>Save some for you first.</Text>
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
                    ? `${fmt(settings.investCents, settings.currency, { trim: true })} to invest and ${fmt(settings.shareCents, settings.currency, { trim: true })} to share are put away too. Fine-tune it later in Settings.`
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
              {answers.aim === 'save' ? (
                <View style={{ gap: space.sm }}>
                  <Text style={type.label}>Saving up for something? Pick a goal</Text>
                  <View style={styles.quick}>
                    {GOAL_AMOUNTS.map((c) => (
                      <Pressable
                        key={c}
                        testID={`goal-${c / 100}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: goalCents === c }}
                        onPress={() => {
                          haptic.select();
                          setGoalCents(goalCents === c ? 0 : c);
                        }}
                        style={[styles.quickChip, goalCents === c && styles.quickOn]}
                      >
                        <Text style={[styles.quickPct, goalCents === c && { color: colors.onStrong }]}>{fmt(c, settings.currency, { trim: true })}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {goalCents > 0 ? (
                    <Text testID="goal-when" style={[type.body, { fontWeight: '700' }]}>
                      {goalDate
                        ? `At ${fmt(saveCents, settings.currency, { trim: true })} a paycheck, you get there around ${goalDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.`
                        : 'Pick how much to save above to see when you get there.'}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </>
          )}
          {id === 'bills' && (
            <>
              <Text style={type.title}>Which bills come out every month?</Text>
              <Text style={styles.help}>
                Tap the ones you pay. Each comes out of the paycheck it falls in, so your daily number is only money you
                can really spend.
              </Text>
              <BillsEditor />
            </>
          )}
          {id === 'number' && (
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
                <Line label="Saved for you" value={'-' + fmt(settings.savingsCents + settings.investCents, settings.currency, { trim: true })} />
                {settings.shareCents > 0 ? (
                  <Line label="Put away to share" value={'-' + fmt(settings.shareCents, settings.currency, { trim: true })} />
                ) : null}
                <Line label="Bills before next payday" value={'-' + fmt(b.billsTotal, settings.currency, { trim: true })} />
                {b.plannedTotal > 0 ? (
                  <Line label="Saving for yearly bills" value={'-' + fmt(b.plannedTotal, settings.currency, { trim: true })} />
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
                      ? 'Your bills and money put away add up to more than you take home.'
                      : 'After bills and money put away there is very little left for food and getting around.'}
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
              {setUpLines(settings.quiz).length || state.goal ? (
                <Card testID="plan-setup" style={{ gap: 10 }}>
                  <Text style={type.h2}>What I set up for you</Text>
                  {[
                    ...(state.goal ? [`A ${fmt(state.goal.targetCents, settings.currency, { trim: true })} goal, saved for from every paycheck.`] : []),
                    ...setUpLines(settings.quiz),
                  ].map((t) => (
                    <View key={t} style={{ flexDirection: 'row', gap: 10 }}>
                      <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
                      <Text style={[type.body, { flex: 1 }]}>{t}</Text>
                    </View>
                  ))}
                </Card>
              ) : null}
            </>
          )}
          {id === 'account' && (
            choosing ? (
              <ChooseBudget onDone={() => finish(true)} />
            ) : (
              <>
                <MascotSays compact mood="cheer" message="Want to keep this plan safe? Save it with your email." />
                <Text style={type.title}>Save your plan</Text>
                <Text style={styles.help}>
                  No password: we email you a code. Your budget is backed up, works on your other devices, and you can ask Claude or ChatGPT about it. Leftover works fine without it.
                </Text>
                <SignInForm
                  cta="Email me a code"
                  onSignedIn={(r) => {
                    if (r === 'choose') setChoosing(true);
                    else finish(r === 'pulled');
                  }}
                />
              </>
            )
          )}
        </ScrollView>

        <View style={styles.footer}>
          {question ? (
            <>
              {question.multi && ((answers[question.id] as string[] | undefined) ?? []).length > 0 ? (
                <Button testID="continue" title="Continue" onPress={onContinue} />
              ) : null}
              <Pressable testID="quiz-skip" accessibilityRole="button" onPress={skipQuestion} style={styles.skip}>
                <Text style={{ color: colors.sub, fontWeight: '700' }}>Skip</Text>
              </Pressable>
            </>
          ) : id === 'account' && choosing ? null : (
            <Button
              testID="continue"
              variant={id === 'account' ? 'ghost' : undefined}
              title={
                id === 'account'
                  ? 'Not now'
                  : id === 'number'
                    ? step === flow.length - 1 || signedInAlready
                      ? 'Start using Leftover'
                      : 'Continue'
                    : id === 'bills'
                      ? state.bills.length === 0
                        ? 'Skip, add them later'
                        : 'Show my number'
                      : id === 'savings' && saveCents === 0
                        ? 'Not right now'
                        : 'Continue'
              }
              onPress={onContinue}
              disabled={!canContinue}
            />
          )}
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
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 58,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  choiceOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  choiceText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.ink },
  skip: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.lg },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.md, paddingTop: space.sm },
});
