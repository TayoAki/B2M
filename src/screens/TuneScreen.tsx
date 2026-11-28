import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { BillsEditor } from '../components/BillsEditor';
import { CostCards } from '../components/CostCards';
import { MascotSays } from '../components/Mascot';
import { NumberSummary } from '../components/NumberSummary';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field } from '../components/ui';
import { addDays, centsToInput, fmt, parseCents, paychecksPerMonth, startOfDay } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { QUESTIONS, settingsFrom, setUpLines, type Question, type QuizAnswers } from '../lib/quiz';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

type StepId = Question['id'] | 'savings' | 'bills' | 'done';
const FLOW: StepId[] = [...QUESTIONS.map((q) => q.id), 'savings', 'bills', 'done'];
const GOAL_AMOUNTS = [50000, 100000, 250000, 500000];

/**
 * Make your number accurate, after you have seen it: three one-tap questions, saving for you,
 * then the bills you said you pay, one at a time. Every step can be skipped.
 */
export function TuneScreen() {
  const { state, updateSettings, setGoal } = useStore();
  const s = state.settings;
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswers>(s.quiz ?? {});
  const [savings, setSavings] = useState(centsToInput(s.savingsCents));
  const [goalCents, setGoalCents] = useState(0);
  // While a bill from the queue is open, its own Skip and Save do the footer's job.
  const [queueOpen, setQueueOpen] = useState(false);
  const id = FLOW[step];
  const question = QUESTIONS.find((q) => q.id === id);
  const money = (c: number) => fmt(c, s.currency, { trim: true });
  const income = s.incomeCents;

  const saveCents = parseCents(savings);
  const goalChecks = goalCents > 0 && saveCents > 0 ? Math.ceil(goalCents / saveCents) : 0;
  const goalDate = goalChecks ? addDays(new Date(), Math.round((goalChecks * 365) / (paychecksPerMonth(s.pay) * 12))) : null;

  const lastQuiz = QUESTIONS.length - 1;
  const next = () => setStep((x) => Math.min(FLOW.length - 1, x + 1));
  const leaveQuiz = (a: QuizAnswers) => updateSettings(settingsFrom(a, s));
  const answer = (q: Question, value: string) => {
    haptic.select();
    const a = { ...answers, [q.id]: value } as QuizAnswers;
    setAnswers(a);
    if (step === lastQuiz) leaveQuiz(a);
    const from = step;
    setTimeout(() => setStep((x) => (x === from ? from + 1 : x)), 160);
  };
  const picked = (q: Question) => (answers[q.id] as string[] | undefined) ?? [];
  const toggle = (q: Question, value: string) => {
    haptic.select();
    const list = picked(q).includes(value) ? picked(q).filter((v) => v !== value) : [...picked(q), value];
    setAnswers({ ...answers, [q.id]: list } as QuizAnswers);
  };
  const skip = () => {
    if (step === lastQuiz) leaveQuiz(answers);
    next();
  };
  const finish = () => {
    updateSettings({ setupDone: [...new Set([...(s.setupDone ?? []), 'tune'])] });
    router.back();
  };

  const onContinue = () => {
    if (question) return skip();
    if (id === 'savings') {
      updateSettings({ savingsCents: saveCents });
      if (goalCents > 0) {
        const now = startOfDay(new Date());
        setGoal({ kind: 'save', targetCents: goalCents, deadline: (goalDate ?? addDays(now, 365)).getTime(), startedAt: now.getTime(), startCents: 0, deposits: [] });
      }
    }
    if (id === 'done') return finish();
    next();
  };

  const footer = id === 'bills' && queueOpen ? undefined : question ? (
    <View style={{ gap: 4 }}>
      {question.multi && picked(question).length > 0 ? <Button testID="continue" title="Continue" onPress={onContinue} /> : null}
      <Pressable testID="quiz-skip" accessibilityRole="button" onPress={skip} style={styles.skip}>
        <Text style={{ color: colors.sub, fontWeight: '700' }}>Skip</Text>
      </Pressable>
    </View>
  ) : (
    <Button
      testID="continue"
      title={id === 'done' ? 'Done' : id === 'bills' ? (state.bills.length ? 'See my number' : 'Skip for now') : id === 'savings' && saveCents === 0 ? 'Not right now' : 'Continue'}
      onPress={onContinue}
    />
  );

  return (
    <RouteSheet title="Make it accurate" footer={footer}>
      <View style={styles.dots}>
        {FLOW.map((f, i) => (
          <View key={f} style={[styles.dot, i <= step && { backgroundColor: colors.strong }]} />
        ))}
      </View>
      <Animated.View key={id} entering={FadeInRight.duration(220)} exiting={FadeOutLeft.duration(120)} style={{ gap: space.lg }}>
        {question ? (
          <>
            <MascotSays compact mood={step === 0 ? 'wave' : 'happy'} message={question.ask} />
            {question.help ? <Text style={type.sub}>{question.help}</Text> : null}
            <View style={{ gap: space.sm }}>
              {question.choices.map((c) => {
                const on = question.multi ? picked(question).includes(c.value) : answers[question.id] === c.value;
                return (
                  <Pressable
                    key={c.value}
                    testID={`quiz-${question.id}-${c.value}`}
                    accessibilityRole={question.multi ? 'checkbox' : 'button'}
                    accessibilityState={question.multi ? { checked: on } : { selected: on }}
                    onPress={() => (question.multi ? toggle(question, c.value) : answer(question, c.value))}
                    style={({ pressed }) => [styles.choice, on && styles.choiceOn, pressed && { opacity: 0.85 }]}
                  >
                    <Ionicons name={c.icon as React.ComponentProps<typeof Ionicons>['name']} size={22} color={on ? colors.onStrong : colors.ink} />
                    <Text style={[styles.choiceText, on && { color: colors.onStrong }]}>{c.label}</Text>
                    {question.multi ? <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? colors.lime : colors.sub} /> : null}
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
                  <Text style={[styles.choiceText, { textAlign: 'center', color: colors.sub }]}>{question.none}</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        ) : null}

        {id === 'savings' ? (
          <>
            <Text style={type.title}>Save some for you first.</Text>
            <Text style={type.sub}>It comes off the top of every paycheck, so your daily number never touches it.</Text>
            <Field label="Each paycheck" prefix={s.currency} value={savings} onChangeText={setSavings} placeholder="0" keyboardType="decimal-pad" testID="savings" />
            <View style={styles.row}>
              {[5, 10, 15].map((pct) => {
                const cents = Math.round((income * pct) / 100);
                const on = saveCents === cents && cents > 0;
                return (
                  <Pressable
                    key={pct}
                    testID={`save-${pct}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${pct} percent`}
                    onPress={() => {
                      haptic.select();
                      setSavings(centsToInput(cents));
                      updateSettings({ investCents: 0, shareCents: 0 });
                    }}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipBig, on && { color: colors.onStrong }]}>{pct}%</Text>
                    <Text style={[styles.chipSmall, on && { color: colors.onStrong }]}>{money(cents)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              testID="save-eyl"
              accessibilityRole="button"
              onPress={() => {
                haptic.select();
                setSavings(centsToInput(Math.round(income * 0.15)));
                updateSettings({ investCents: Math.round(income * 0.2), shareCents: Math.round(income * 0.1) });
              }}
              style={[styles.choice, s.investCents > 0 && styles.choiceOn]}
            >
              <Text style={[styles.choiceText, s.investCents > 0 && { color: colors.onStrong }]}>Or the 55 / 20 / 15 / 10 plan</Text>
            </Pressable>
            {answers.aim === 'save' ? (
              <View style={{ gap: space.sm }}>
                <Text style={type.label}>Saving for something? Pick a goal</Text>
                <View style={styles.row}>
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
                      style={[styles.chip, goalCents === c && styles.chipOn]}
                    >
                      <Text style={[styles.chipBig, goalCents === c && { color: colors.onStrong }]}>{money(c)}</Text>
                    </Pressable>
                  ))}
                </View>
                {goalCents > 0 ? (
                  <Text testID="goal-when" style={[type.body, { fontWeight: '700' }]}>
                    {goalDate
                      ? `At ${money(saveCents)} a paycheck, you get there around ${goalDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.`
                      : 'Pick how much to save above to see when you get there.'}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

        {id === 'bills' ? (
          <>
            {queueOpen ? null : (
              <>
                <Text style={type.title}>Your monthly bills</Text>
                <Text style={type.sub}>Just the amount and the day. Each comes out of the paycheck it falls in.</Text>
              </>
            )}
            <BillsEditor queue onQueueOpen={setQueueOpen} />
          </>
        ) : null}

        {id === 'done' ? (
          <>
            <Text style={type.title}>Now it is accurate.</Text>
            <NumberSummary detail onSmaller={setSavings} />
            <CostCards plan />
            {setUpLines(s.quiz).length || state.goal ? (
              <Card testID="plan-setup" style={{ gap: 10 }}>
                <Text style={type.h2}>Also set up</Text>
                {[...(state.goal ? [`A ${money(state.goal.targetCents)} goal, saved for from every paycheck.`] : []), ...setUpLines(s.quiz)].map((t) => (
                  <View key={t} style={{ flexDirection: 'row', gap: 10 }}>
                    <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
                    <Text style={[type.body, { flex: 1 }]}>{t}</Text>
                  </View>
                ))}
              </Card>
            ) : null}
          </>
        ) : null}
      </Animated.View>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 6, marginBottom: space.sm },
  dot: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.line },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 54, paddingHorizontal: space.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  choiceOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  choiceText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.ink },
  skip: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.lg },
  row: { flexDirection: 'row', gap: space.sm },
  chip: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  chipOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  chipBig: { fontSize: 16, fontWeight: '800', color: colors.ink },
  chipSmall: { ...type.sub, fontSize: 13, marginTop: 2 },
});
