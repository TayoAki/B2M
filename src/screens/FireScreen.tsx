import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Chips, Stepper } from '../components/bits';
import { LineChart } from '../components/LineChart';
import { MascotSays } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field, Label } from '../components/ui';
import { centsToInput, fmt, parseCents } from '../lib/budget';
import { COAST_AGE, fireSummary, spanLabel, spendingToday } from '../lib/fire';
import { haptic } from '../lib/haptics';
import { DEFAULT_FIRE, type FirePlan } from '../lib/toolsData';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const RETURNS = [4, 5, 6, 7];
const WITHDRAW = [3.5, 4, 4.5];

export function FireScreen() {
  const { state, updateTools } = useStore();
  const plan = state.tools.fire;
  return plan ? <FirePlanView plan={plan} /> : <FireSetup onSave={(p) => updateTools((t) => ({ ...t, fire: p }))} />;
}

function FireSetup({ onSave }: { onSave: (p: FirePlan) => void }) {
  const { state } = useStore();
  const currency = state.settings.currency;
  const estimate = spendingToday(state);
  const [age, setAge] = useState('');
  const [spend, setSpend] = useState(estimate > 0 ? centsToInput(estimate) : '');
  const ageN = parseInt(age, 10);
  const valid = ageN >= 14 && ageN <= 90 && parseCents(spend) > 0;
  return (
    <RouteSheet
      title="FIRE plan"
      footer={
        <Button
          testID="fire-start"
          title="See my plan"
          disabled={!valid}
          onPress={() => {
            haptic.success();
            const typed = parseCents(spend);
            onSave({ ...DEFAULT_FIRE, age: ageN, spendYearCents: Math.abs(typed - estimate) < 10000 ? null : typed });
          }}
        />
      }
    >
      <MascotSays
        compact
        mood="wave"
        message="FIRE means having enough invested that it pays for your life. Work becomes a choice, not a must."
      />
      <Card style={{ gap: space.sm }}>
        <Text style={[type.body, { fontWeight: '800' }]}>How it works</Text>
        <Text style={type.sub}>
          Most people can take about 4% of their investments out each year without running out. So your number is what your life costs in a
          year, times 25. Every paycheck you invest moves the date closer.
        </Text>
      </Card>
      <Field testID="fire-age" label="Your age" value={age} onChangeText={setAge} keyboardType="number-pad" placeholder="30" maxLength={2} />
      <Field
        testID="fire-spend"
        label="What your life costs a year"
        prefix={currency}
        value={spend}
        onChangeText={setSpend}
        keyboardType="decimal-pad"
        placeholder="40000"
      />
      <Text style={styles.help}>
        {estimate > 0
          ? `About ${fmt(estimate, currency, { trim: true })} from your bills and everyday spending. Change it if retirement would cost more or less.`
          : 'Bills, rent, food, getting around: everything except saving and investing.'}
      </Text>
    </RouteSheet>
  );
}

function FirePlanView({ plan }: { plan: FirePlan }) {
  const { state, updateTools, updateSettings } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  // Big targets read better as $1.25M; smaller ones round to the nearest thousand.
  const big = (c: number) =>
    c >= 100000000 && currency !== 'kr' ? `${currency}${(c / 100000000).toFixed(2).replace(/\.?0+$/, '')}M` : money(Math.round(c / 100000) * 100000);
  const f = fireSummary(state, plan);
  // The comparison point: your money plan as it is and what your life costs today.
  const base = fireSummary(state, { ...plan, extraMonthlyCents: 0, spendYearCents: null });
  const set = (change: Partial<FirePlan>) => updateTools((t) => ({ ...t, fire: { ...plan, ...change } }));
  const age = (a: number | null) => (a === null ? '' : Math.floor(a).toString());

  const headline = f.reached
    ? 'You have reached your number'
    : f.fiAge !== null
      ? `Work optional at ${age(f.fiAge)}`
      : f.monthlyIn <= 0
        ? 'Start investing to get a date'
        : 'Not reachable at this pace';
  const sub = f.reached
    ? 'By this math your investments can pay for your life.'
    : f.months !== null
      ? `In ${spanLabel(f.months)}, around ${f.fiYear}`
      : f.monthlyIn <= 0
        ? 'Add to your plan below and see the date appear.'
        : 'Invest a little more or spend a little less below.';

  const message = f.reached
    ? 'You did it. Keep a cushion in cash and keep living on purpose.'
    : f.coastReached
      ? `You have hit Coast FIRE. Even if you stopped adding today, growth alone gets you there by ${COAST_AGE}.`
      : f.soonerBy && f.soonerBy >= 6
        ? `Investing ${money(10000)} more a month gets you there ${spanLabel(f.soonerBy)} sooner.`
        : f.current === 0
          ? 'Add what you already have invested on the Investing screen and it counts here.'
          : 'Every paycheck you invest buys back a little of your time.';
  const diff = base.months !== null && f.months !== null ? base.months - f.months : null;

  return (
    <RouteSheet title="FIRE plan">
      <MascotSays compact mood={f.reached || f.coastReached ? 'cheer' : 'happy'} message={message} />

      <FadeInUp style={styles.hero}>
        <Text style={[type.label, { color: colors.lime }]}>Your FIRE number</Text>
        <Text testID="fire-target" style={styles.target} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
          {money(f.target)}
        </Text>
        <Text testID="fire-headline" style={styles.headline}>{headline}</Text>
        <Text style={styles.dim}>{sub}</Text>
        <View style={{ alignSelf: 'stretch', marginTop: space.md }}>
          <LineChart points={f.chart} target={f.target} color={colors.lime} height={130} />
          <View style={styles.axis}>
            <Text style={styles.dim}>Age {plan.age}</Text>
            <Text style={styles.dim}>dashed line: your number</Text>
            <Text style={styles.dim}>{plan.age + f.chartYears}</Text>
          </View>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.max(2, f.pct * 100)}%` }]} />
        </View>
        <Text testID="fire-progress" style={styles.dim}>
          {Math.round(f.pct * 100)}% there · {money(f.current)} invested
        </Text>
      </FadeInUp>

      <View style={{ gap: space.sm }}>
        <Label>Try it</Label>
        <Card style={{ gap: space.xs }}>
          <Stepper
            testID="fire-invest"
            label="Invest each month"
            value={money(f.monthlyIn)}
            sub={plan.extraMonthlyCents ? `Your plan: ${money(f.fromPlan)}` : 'From your money plan'}
            minusDisabled={f.monthlyIn <= 0}
            onMinus={() => set({ extraMonthlyCents: Math.max(-f.fromPlan, plan.extraMonthlyCents - 5000) })}
            onPlus={() => set({ extraMonthlyCents: plan.extraMonthlyCents + 5000 })}
          />
          <View style={styles.sep} />
          <Stepper
            testID="fire-spend"
            label="Spend each year once you stop"
            value={money(f.spendYear)}
            sub={plan.spendYearCents === null ? 'What your life costs today' : `Today: about ${money(f.estimate)}`}
            minusDisabled={f.spendYear <= 100000}
            onMinus={() => set({ spendYearCents: Math.max(100000, f.spendYear - 100000) })}
            onPlus={() => set({ spendYearCents: f.spendYear + 100000 })}
          />
          {diff !== null && diff !== 0 ? (
            <Text testID="fire-diff" style={[styles.diff, { color: diff > 0 ? colors.accent : colors.coral }]}>
              {spanLabel(Math.abs(diff))} {diff > 0 ? 'sooner' : 'later'} than your plan and spending today
            </Text>
          ) : null}
          {plan.extraMonthlyCents !== 0 && f.monthlyIn > 0 ? (
            <Button
              testID="fire-apply"
              title={`Invest ${money(f.perPaycheck(f.monthlyIn))} a paycheck`}
              onPress={() => {
                updateSettings({ investCents: f.perPaycheck(f.monthlyIn) });
                set({ extraMonthlyCents: 0 });
                haptic.success();
              }}
              style={{ marginTop: space.sm }}
            />
          ) : null}
          {plan.spendYearCents !== null ? (
            <Text testID="fire-spend-reset" onPress={() => set({ spendYearCents: null })} style={styles.link}>
              Use what my life costs today
            </Text>
          ) : null}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Flavours of FIRE</Label>
        <Card style={{ paddingVertical: 4 }}>
          {f.kinds.map((k) => (
            <View key={k.id} testID={`fire-kind-${k.id}`} style={[styles.row, styles.border]}>
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>{k.label}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>{k.body}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.value}>{big(k.target)}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>
                  {k.months === 0 ? 'Reached' : k.age !== null ? `at ${age(k.age)}` : 'not yet'}
                </Text>
              </View>
            </View>
          ))}
          <View testID="fire-coast" style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '700' }]}>Coast FIRE</Text>
              <Text style={[type.sub, { fontSize: 13 }]}>Invested enough that growth alone gets you to your number by {COAST_AGE}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.value}>{big(f.coastTarget)}</Text>
              {f.coastReached ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="checkmark-circle" size={14} color={colors.accent} />
                  <Text style={[type.sub, { fontSize: 13, color: colors.accent, fontWeight: '700' }]}>Reached</Text>
                </View>
              ) : (
                <Text style={[type.sub, { fontSize: 13 }]}>{Math.round(Math.min(1, f.current / Math.max(1, f.coastTarget)) * 100)}% there</Text>
              )}
            </View>
          </View>
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Assumptions</Label>
        <Card style={{ gap: space.md }}>
          <Stepper
            testID="fire-age"
            label="Your age"
            value={String(plan.age)}
            minusDisabled={plan.age <= 14}
            onMinus={() => set({ age: Math.max(14, plan.age - 1) })}
            onPlus={() => set({ age: Math.min(90, plan.age + 1) })}
          />
          <View style={{ gap: space.xs }}>
            <Text style={[type.body, { fontWeight: '700' }]}>Growth a year, after inflation</Text>
            <Chips options={RETURNS.map((r) => ({ id: r, label: `${r}%` }))} value={plan.returnPct} onChange={(r) => set({ returnPct: r })} testPrefix="fire-return" />
            <Text style={styles.help}>Stock markets have grown about 7% a year after inflation over the long run, with bad years along the way. 5% leaves room for those.</Text>
          </View>
          <View style={{ gap: space.xs }}>
            <Text style={[type.body, { fontWeight: '700' }]}>Take out each year</Text>
            <Chips options={WITHDRAW.map((w) => ({ id: w, label: `${w}%` }))} value={plan.withdrawPct} onChange={(w) => set({ withdrawPct: w })} testPrefix="fire-withdraw" />
            <Text style={styles.help}>4% is the classic rule. 3.5% is safer if you stop working young.</Text>
          </View>
        </Card>
      </View>

      {f.current === 0 ? (
        <Button testID="fire-to-invest" title="Add what you have invested" variant="ghost" onPress={() => router.push('/invest')} />
      ) : null}

      <Text style={styles.fine}>
        Estimates in today&apos;s money, not a promise or investment advice. Growth is never this smooth: some years go down. Counts what is on your
        Investing screen and what your plan invests each paycheck.
      </Text>
      <Text testID="fire-reset" onPress={() => updateTools((t) => ({ ...t, fire: null }))} style={[styles.link, { color: colors.sub }]}>
        Start over
      </Text>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.strong, borderRadius: radius.lg + 6, padding: space.lg, gap: 4 },
  target: { color: colors.onStrong, fontSize: 40, fontWeight: '800', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  headline: { color: colors.onStrong, fontSize: 20, fontWeight: '800', marginTop: space.xs },
  dim: { color: colors.onStrong, opacity: 0.65, fontSize: 13 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden', marginTop: space.md },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.lime },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  diff: { textAlign: 'center', fontWeight: '700', fontSize: 14, marginTop: space.xs },
  link: { color: colors.accent, fontWeight: '700', fontSize: 14, textAlign: 'center', paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  value: { fontSize: 16, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  help: { ...type.sub, fontSize: 13, lineHeight: 18 },
  fine: { ...type.sub, fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
