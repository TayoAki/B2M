import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { CalendarPicker } from '../components/CalendarPicker';
import { MascotSays } from '../components/Mascot';
import { Ring } from '../components/Ring';
import { closeRoute, RouteSheet, useDirty } from '../components/RouteSheet';
import { Button, Card, Field, Label, Money } from '../components/ui';
import { addDays, centsToInput, fmt, parseCents, shortDate, startOfDay, uid } from '../lib/budget';
import { Goal, GoalKind, goalPlan, goalProgress } from '../lib/goal';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const AMOUNTS = [500000, 1000000, 2000000];
const HORIZONS = [
  { label: '6 months', months: 6 },
  { label: '1 year', months: 12 },
  { label: '2 years', months: 24 },
];
const inMonths = (n: number) => {
  const d = startOfDay(new Date());
  return new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
};

export function GoalScreen() {
  const { state, setGoal } = useStore();
  const [editing, setEditing] = useState(!state.goal);
  return editing || !state.goal ? (
    <GoalEditor
      initial={state.goal}
      onSave={(g) => {
        setGoal(g);
        haptic.success();
        setEditing(false);
      }}
    />
  ) : (
    <GoalDetail onEdit={() => setEditing(true)} />
  );
}

function GoalEditor({ initial, onSave }: { initial: Goal | null; onSave: (g: Goal) => void }) {
  const { state } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const [kind, setKind] = useState<GoalKind>(initial?.kind ?? 'save');
  const [amount, setAmount] = useState(centsToInput(initial?.targetCents ?? 2000000));
  const [deadline, setDeadline] = useState<Date>(initial ? new Date(initial.deadline) : inMonths(12));
  const [start, setStart] = useState(centsToInput(initial?.startCents ?? 0));

  // Preview with the numbers on screen, using the same maths as the saved goal.
  const draft: Goal = {
    kind,
    targetCents: parseCents(amount),
    deadline: deadline.getTime(),
    startedAt: initial?.startedAt ?? startOfDay(new Date()).getTime(),
    startCents: parseCents(start),
    deposits: initial?.deposits ?? [],
  };
  const p = goalProgress({ ...state, goal: draft })!;
  const valid = draft.targetCents > 0 && deadline > new Date();

  const dirty = useDirty([kind, amount, deadline.getTime(), start]);

  return (
    <RouteSheet
      dirty={dirty}
      title={initial ? 'Edit goal' : 'Set a goal'}
      footer={<Button testID="save-goal" title={initial ? 'Save goal' : 'Set goal'} disabled={!valid} onPress={() => onSave(draft)} />}
    >
      <Text style={type.title}>What are you going for?</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {(
          [
            { id: 'save', icon: 'shield-checkmark-outline', title: 'Save it', body: 'From your paychecks, paid to you first' },
            { id: 'make', icon: 'trending-up', title: 'Make it', body: 'From your business or side income' },
          ] as const
        ).map((o) => {
          const on = kind === o.id;
          return (
            <Pressable
              key={o.id}
              testID={`goal-${o.id}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => {
                haptic.select();
                setKind(o.id);
              }}
              style={[styles.kind, on && styles.kindOn]}
            >
              <Ionicons name={o.icon} size={26} color={on ? colors.lime : colors.ink} />
              <Text style={[styles.kindTitle, on && { color: colors.onStrong }]}>{o.title}</Text>
              <Text style={[styles.kindBody, on && { color: colors.onStrong, opacity: 0.7 }]}>{o.body}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: space.sm }}>
        <Field label="Target" prefix={currency} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" testID="goal-amount" />
        <View style={styles.chips}>
          {AMOUNTS.map((a) => (
            <Pressable
              key={a}
              accessibilityRole="button"
              onPress={() => {
                haptic.select();
                setAmount(centsToInput(a));
              }}
              style={[styles.chip, parseCents(amount) === a && styles.chipOn]}
            >
              <Text style={[styles.chipText, parseCents(amount) === a && { color: colors.onStrong }]}>{money(a)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>By when?</Label>
        <View style={styles.chips}>
          {HORIZONS.map((h) => {
            const d = inMonths(h.months);
            const on = startOfDay(deadline).getTime() === d.getTime();
            return (
              <Pressable
                key={h.label}
                testID={`goal-${h.months}m`}
                accessibilityRole="button"
                onPress={() => {
                  haptic.select();
                  setDeadline(d);
                }}
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && { color: colors.onStrong }]}>{h.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <CalendarPicker key={deadline.getTime()} testPrefix="goal-cal" selected={deadline} minDate={addDays(new Date(), 1)} onSelect={setDeadline} />
      </View>

      <Field
        label={kind === 'save' ? 'Already saved toward it' : 'Already made toward it'}
        prefix={currency}
        value={start}
        onChangeText={setStart}
        keyboardType="decimal-pad"
        placeholder="0"
      />

      <Card style={styles.need}>
        <Label>{kind === 'save' ? "You'll need to set aside" : "You'll need to make"}</Label>
        {kind === 'save' ? (
          <>
            <Text style={styles.needValue}>{money(p.perPaycheck)} a paycheck</Text>
            <Text style={type.sub}>
              {p.paychecksLeft} paychecks until {shortDate(deadline)}.{' '}
              {state.settings.savingsCents > 0
                ? `You pay yourself ${money(state.settings.savingsCents)} now${state.settings.savingsCents >= p.perPaycheck ? ', which is enough.' : `, so raise it by ${money(p.perPaycheck - state.settings.savingsCents)}.`}`
                : 'Set this as your "paid to you first" amount.'}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.needValue}>{money(p.perMonth)} profit a month</Text>
            <Text style={type.sub}>
              {p.avgSale > 0
                ? `About ${p.salesNeeded} sales at ${money(p.avgSale)} each, before marketing and delivery costs.`
                : 'Set up business mode to track profit toward this automatically.'}
            </Text>
          </>
        )}
      </Card>
    </RouteSheet>
  );
}

function GoalDetail({ onEdit }: { onEdit: () => void }) {
  const { state, setGoal } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const p = goalProgress(state)!;
  const g = p.goal;
  const [add, setAdd] = useState('');
  const [bounce, setBounce] = useState(0);

  const message = p.done
    ? 'You did it. Time to set the next one.'
    : p.expired
      ? `The date passed with ${money(p.remaining)} to go. No shame in more time.`
    : p.onTrack
      ? `On track. ${money(p.remaining)} to go.`
      : g.kind === 'save'
        ? `A little behind. ${money(p.perPaycheck)} a paycheck gets you there.`
        : `A little behind. ${money(p.perMonth)} profit a month gets you there.`;

  const addMoney = () => {
    const cents = parseCents(add);
    if (cents <= 0) return;
    setGoal({ ...g, deposits: [...g.deposits, { id: uid(), amountCents: cents, ts: new Date().getTime(), note: '' }] });
    setAdd('');
    haptic.success();
    setBounce((n) => n + 1);
  };

  return (
    <RouteSheet title="Your goal" right={<Text onPress={onEdit} style={styles.edit}>Edit</Text>}>
      <MascotSays mood={p.done ? 'cheer' : p.onTrack ? 'happy' : 'worried'} message={message} bounceKey={bounce} />
      <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
        <Text style={type.label}>
          {g.kind === 'save' ? 'Save' : 'Make'} {money(g.targetCents)} by {shortDate(new Date(g.deadline))}
        </Text>
        <Ring size={200} stroke={18} track={colors.chip} total={1} segments={[{ value: p.pct, color: colors.accent }]}>
          <Money cents={p.total} currency={currency} size={32} />
          <Text style={type.sub}>{Math.round(p.pct * 100)}% there</Text>
        </Ring>
        <View style={styles.statRow}>
          <Stat value={money(p.remaining)} label="to go" />
          <Stat value={`${p.daysLeft}`} label="days left" />
          <Stat
            value={g.kind === 'save' ? money(p.perPaycheck) : money(p.perMonth)}
            label={g.kind === 'save' ? 'per paycheck' : 'profit a month'}
          />
        </View>
      </Card>

      {p.expired ? (
        <Card style={{ gap: space.sm, backgroundColor: colors.coralSoft }}>
          <Text style={[type.body, { fontWeight: '800' }]}>Your date has passed</Text>
          <Text style={type.sub}>
            You reached {money(p.total)} of {money(g.targetCents)}. That is real progress. Give yourself more time or close it out.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[3, 6].map((m) => (
              <Button
                key={m}
                testID={`goal-extend-${m}`}
                title={`${m} more months`}
                variant={m === 3 ? 'primary' : 'ghost'}
                style={{ flex: 1, height: 44 }}
                onPress={() => {
                  const d = new Date();
                  setGoal({ ...g, deadline: new Date(d.getFullYear(), d.getMonth() + m, d.getDate()).getTime() });
                  haptic.success();
                }}
              />
            ))}
          </View>
          <Button title="Close this goal" variant="ghost" style={{ height: 44 }} onPress={() => { setGoal(null); closeRoute(); }} />
        </Card>
      ) : null}
      {g.kind === 'save' && !p.expired ? <PlanCard /> : null}

      <View style={{ gap: space.sm }}>
        <Label>Where it came from</Label>
        <Card style={{ gap: 10 }}>
          {g.startCents > 0 ? <Line label="When you started" value={money(g.startCents)} /> : null}
          {g.kind === 'save' ? (
            <Line label="Paid to you first" value={money(p.fromPay)} />
          ) : (
            <Line label="Business profit" value={money(p.fromBusiness)} />
          )}
          {g.kind === 'save' && g.countInvestments ? <Line label="Your investments today" value={money(p.fromInvesting)} /> : null}
          <Line label="Added by you" value={money(p.deposits)} />
          {g.kind === 'save' && state.portfolio.holdings.length > 0 ? (
            <View style={styles.countRow}>
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>Count my investments</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>Adds what they are worth today, so it moves with the market.</Text>
              </View>
              <Switch
                testID="goal-count-invest"
                value={!!g.countInvestments}
                onValueChange={(v) => {
                  haptic.select();
                  setGoal({ ...g, countInvestments: v });
                }}
                trackColor={{ true: colors.accent, false: colors.line }}
              />
            </View>
          ) : null}
        </Card>
        {g.kind === 'make' && !state.business ? (
          <Button title="Set up business mode" variant="ghost" onPress={() => router.navigate('/business')} />
        ) : null}
      </View>

      <View style={{ gap: space.sm }}>
        <Field
          label={g.kind === 'save' ? 'Add money you saved' : 'Add income from elsewhere'}
          prefix={currency}
          value={add}
          onChangeText={setAdd}
          keyboardType="decimal-pad"
          placeholder="0"
          testID="goal-add"
        />
        <Button testID="goal-add-save" title="Add to goal" disabled={parseCents(add) <= 0} onPress={addMoney} />
      </View>

      <Button
        title="Remove goal"
        variant="ghost"
        onPress={() => {
          setGoal(null);
          closeRoute();
        }}
      />
    </RouteSheet>
  );
}

/** Shows what the goal needs from each paycheck, and lets the user put it into the plan. */
function PlanCard() {
  const { state, applyGoalPlan, setGoal } = useStore();
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  const plan = goalPlan(state);
  const g = state.goal!;
  const [flash, setFlash] = useState<string | null>(null);

  // Opening the goal counts as seeing the last payday adjustment.
  useEffect(() => {
    if (g.lastAdjust && !g.lastAdjust.seen) setGoal({ ...g, lastAdjust: { ...g.lastAdjust, seen: true } });
  }, [g, setGoal]);

  if (!plan) return null;
  const dailyBefore = Math.max(0, plan.before.allowanceToday);
  const dailyAfter = Math.max(0, plan.after.allowanceToday);

  return (
    <View style={{ gap: space.sm }}>
      <Label>Your plan for this goal</Label>
      <Card style={{ gap: space.md }}>
        <Text style={[type.body, { fontWeight: '700' }]}>
          {plan.done
            ? 'Goal reached. Nothing more needed.'
            : `Needs ${money(plan.needed)} a paycheck. You set aside ${money(plan.current)} now.`}
        </Text>

        {!plan.done && plan.change !== 0 ? (
          <View style={styles.preview}>
            <Compare label="Paid to you first" from={money(plan.current)} to={money(plan.amount)} />
            <Compare label="Today's number" from={money(dailyBefore)} to={money(dailyAfter)} />
          </View>
        ) : null}

        {plan.capped ? (
          <Text style={[type.sub, { color: colors.coral, fontSize: 13 }]}>
            The goal needs {money(plan.needed)}, more than fits. The most I would take is {money(plan.cap)}, so you keep at least
            30% of what is left after bills. Push the date out or add money to close the gap.
          </Text>
        ) : null}

        {flash ? <Text style={[type.sub, { color: colors.accent, fontWeight: '700' }]}>{flash}</Text> : null}

        {!plan.done && plan.change !== 0 && !g.autoAdjust ? (
          <Button
            testID="goal-apply"
            title={`Use ${money(plan.amount)} in my plan`}
            onPress={() => {
              applyGoalPlan(plan.amount, false);
              haptic.success();
              setFlash(`Done. ${money(plan.amount)} now comes off the top of every paycheck.`);
            }}
          />
        ) : null}
        {!plan.done && plan.change === 0 ? <Text style={[type.sub, { fontSize: 13 }]}>Your plan already covers it.</Text> : null}

        <View style={styles.autoRow}>
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '700' }]}>Keep me on track</Text>
            <Text style={[type.sub, { fontSize: 13 }]}>
              Each payday I recalculate and adjust paid to you first: up if you fall behind, down if you get ahead. Never more
              than {money(plan.cap)}.
            </Text>
          </View>
          <Switch
            testID="goal-auto"
            value={!!g.autoAdjust}
            onValueChange={(v) => {
              haptic.select();
              // Turning it on adjusts right away; the autopilot picks it up on the next render.
              setGoal({ ...g, autoAdjust: v, adjustedCycle: v ? undefined : g.adjustedCycle });
              setFlash(v ? 'On. I will check your plan every payday.' : 'Off. Your amount stays where it is.');
            }}
            trackColor={{ true: colors.accent, false: colors.line }}
          />
        </View>
        {g.lastAdjust ? (
          <Text testID="goal-last-adjust" style={[type.sub, { fontSize: 13 }]}>
            Last adjusted {shortDate(new Date(g.lastAdjust.ts))}: {money(g.lastAdjust.from)} to {money(g.lastAdjust.to)} a paycheck.
          </Text>
        ) : null}
      </Card>
    </View>
  );
}

function Compare({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
      <Text style={[type.body, { color: colors.sub, textDecorationLine: 'line-through' }]}>{from}</Text>
      <Ionicons name="arrow-forward" size={14} color={colors.sub} />
      <Text style={[type.body, { fontWeight: '800' }]}>{to}</Text>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={[type.sub, { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={type.body}>{label}</Text>
      <Text style={[type.body, { fontWeight: '700', fontVariant: ['tabular-nums'] }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  countRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 10 },
  kind: { flex: 1, gap: 6, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  kindOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  kindTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  kindBody: { ...type.sub, fontSize: 13 },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 16, height: 40, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  need: { backgroundColor: colors.greenSoft, gap: 4 },
  needValue: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  statRow: { flexDirection: 'row', alignSelf: 'stretch', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.md },
  statValue: { fontSize: 17, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  edit: { fontSize: 16, fontWeight: '700', color: colors.accent },
  preview: { gap: 8, backgroundColor: colors.bg, borderRadius: radius.md, padding: space.md },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.md },
});
