import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Bar, CheckRow, Tip } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field, Label } from '../components/ui';
import { centsToInput, fmt, parseCents, shortDate } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { utilization } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const FACTORS = [
  { label: 'Payment history', pct: 35, body: 'Paying on time, every time' },
  { label: 'Amounts owed', pct: 30, body: 'How much of your limits you use' },
  { label: 'Length of history', pct: 15, body: 'How long your accounts have been open' },
  { label: 'New credit', pct: 10, body: 'Recent applications and accounts' },
  { label: 'Credit mix', pct: 10, body: 'Cards, loans and other types' },
];
const HABITS = [
  { id: 'autopay', title: 'Autopay at least the minimum on every card', body: 'One late payment can hurt for years.' },
  { id: 'under30', title: 'Keep balances under 30% of your limits', body: 'Under 10% is even better.' },
  { id: 'report', title: 'Check your report for errors once a year', body: 'Dispute anything that is not yours.' },
  { id: 'fewapps', title: 'Avoid opening several accounts at once', body: 'Each application can dip your score a little.' },
  { id: 'build', title: 'No history yet? Start with a secured card or credit-builder loan', body: 'Small, on-time payments build a record.' },
];
const BANDS = [
  { max: 580, label: 'Poor', color: '#E8543E' },
  { max: 670, label: 'Fair', color: '#E8843E' },
  { max: 740, label: 'Good', color: '#D9B23A' },
  { max: 800, label: 'Very good', color: '#7FB346' },
  { max: 851, label: 'Exceptional', color: '#2F6B4F' },
];

export function CreditScreen() {
  const { state, updateTools } = useStore();
  const c = state.tools.credit;
  const money = (x: number) => fmt(x, state.settings.currency, { trim: true });
  const [score, setScore] = useState('');
  const [limit, setLimit] = useState(centsToInput(c.limitCents));
  const [balance, setBalance] = useState(centsToInput(c.balanceCents));
  const latest = c.scores[c.scores.length - 1];
  const band = latest ? BANDS.find((b) => latest.score < b.max)! : null;
  const util = utilization(state);
  const isDone = (id: string) => c.done.includes(id) || (id === 'report' && !!c.reportCheckedAt) || (id === 'under30' && c.limitCents > 0 && util < 0.3);
  const doneCount = HABITS.filter((h) => isDone(h.id)).length;
  const setCredit = (patch: Partial<typeof c>) => updateTools((t) => ({ ...t, credit: { ...t.credit, ...patch } }));

  return (
    <RouteSheet title="Credit habits">
      <MascotSays
        compact
        mood={doneCount >= 4 ? 'cheer' : 'happy'}
        message={`${doneCount} of ${HABITS.length} habits in place. Paying on time and keeping balances low do most of the work.`}
      />
      <Card style={{ gap: space.sm }}>
        <Label>Your score</Label>
        {latest && band ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text testID="credit-score" style={styles.score}>
                {latest.score}
              </Text>
              <Text style={[type.body, { fontWeight: '700', color: band.color }]}>{band.label}</Text>
            </View>
            <View style={styles.bands}>
              {BANDS.map((b) => (
                <View key={b.label} style={[styles.band, { backgroundColor: b.color, opacity: b === band ? 1 : 0.25 }]} />
              ))}
            </View>
            <Text style={[type.sub, { fontSize: 13 }]}>
              Added {shortDate(new Date(latest.ts))}
              {c.scores.length > 1 ? ` · ${latest.score - c.scores[c.scores.length - 2].score >= 0 ? '+' : ''}${latest.score - c.scores[c.scores.length - 2].score} since last time` : ''}
            </Text>
          </>
        ) : (
          <Text style={type.sub}>Add the score from your bank or card app to track it here.</Text>
        )}
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field value={score} onChangeText={setScore} keyboardType="number-pad" placeholder="e.g. 690" maxLength={3} testID="credit-score-input" />
          </View>
          <Button
            testID="credit-score-save"
            title="Add"
            style={{ paddingHorizontal: 22 }}
            disabled={!(parseInt(score, 10) >= 300 && parseInt(score, 10) <= 850)}
            onPress={() => {
              setCredit({ scores: [...c.scores, { score: parseInt(score, 10), ts: Date.now() }] });
              setScore('');
              haptic.success();
            }}
          />
        </View>
      </Card>

      <View style={{ gap: space.sm }}>
        <Label>How much of your limits you use</Label>
        <Card style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Field label="Card balances" prefix={state.settings.currency} value={balance} onChangeText={setBalance} keyboardType="decimal-pad" placeholder="0" testID="credit-balance" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Total limits" prefix={state.settings.currency} value={limit} onChangeText={setLimit} keyboardType="decimal-pad" placeholder="0" testID="credit-limit" />
            </View>
          </View>
          <Button
            testID="credit-util-save"
            title="Update"
            variant="ghost"
            onPress={() => {
              setCredit({ limitCents: parseCents(limit), balanceCents: parseCents(balance) });
              haptic.select();
            }}
          />
          {c.limitCents > 0 ? (
            <>
              <Text testID="credit-util" style={[styles.util, { color: util < 0.1 ? colors.accent : util < 0.3 ? colors.ink : colors.coral }]}>
                {Math.round(util * 100)}% used
              </Text>
              <Bar value={util} color={util < 0.3 ? colors.accent : colors.coral} />
              <Text style={[type.sub, { fontSize: 13 }]}>
                {util < 0.1
                  ? 'Excellent. Under 10%.'
                  : util < 0.3
                    ? 'Good. Under 30%.'
                    : `High. Paying down ${money(c.balanceCents - Math.round(c.limitCents * 0.3))} gets you under 30%.`}
              </Text>
            </>
          ) : null}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Habits that move your score</Label>
        <Card style={{ paddingVertical: 4 }}>
          {HABITS.map((h, i) => (
            <CheckRow
              key={h.id}
              testID={`habit-${h.id}`}
              title={h.title}
              body={h.id === 'report' && c.reportCheckedAt ? `Last checked ${shortDate(new Date(c.reportCheckedAt))}` : h.body}
              done={isDone(h.id)}
              last={i === HABITS.length - 1}
              onPress={() => {
                if (h.id === 'report') setCredit({ reportCheckedAt: c.reportCheckedAt ? undefined : Date.now() });
                else setCredit({ done: c.done.includes(h.id) ? c.done.filter((x) => x !== h.id) : [...c.done, h.id] });
              }}
            />
          ))}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>What goes into a score</Label>
        <Card style={{ gap: space.md }}>
          {FACTORS.map((f) => (
            <View key={f.label} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[type.body, { fontWeight: '700' }]}>{f.label}</Text>
                <Text style={[type.body, { fontWeight: '800' }]}>{f.pct}%</Text>
              </View>
              <Bar value={f.pct / 35} color={colors.ink} height={6} />
              <Text style={[type.sub, { fontSize: 13 }]}>{f.body}</Text>
            </View>
          ))}
        </Card>
      </View>
      <Tip icon="shield-checkmark-outline">
        You can get your credit reports free from each bureau. Leftover never asks for your login or pulls your credit.
      </Tip>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  score: { fontSize: 48, fontWeight: '800', color: colors.ink, letterSpacing: -1.5 },
  bands: { flexDirection: 'row', gap: 4 },
  band: { flex: 1, height: 8, borderRadius: radius.pill },
  util: { fontSize: 24, fontWeight: '800' },
});
