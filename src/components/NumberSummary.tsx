import React from 'react';
import { Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { centsToInput, computeBudget, fmt, shortDate } from '../lib/budget';
import { useStore } from '../store';
import { colors, space, type } from '../theme';
import { Button, Card, Money } from './ui';

/** The daily number, big. `detail` adds how it is worked out and a warning if the plan does not fit. */
export function NumberSummary({ detail, onSmaller }: { detail?: boolean; onSmaller?: (cents: string) => void }) {
  const { state, updateSettings } = useStore();
  const s = state.settings;
  const b = computeBudget(state);
  const money = (c: number) => fmt(c, s.currency, { trim: true });
  return (
    <View style={{ gap: space.md }}>
      <Animated.View entering={ZoomIn.springify().damping(14)}>
        <Card
          testID="number-card"
          style={{
            backgroundColor: colors.strong,
            alignItems: 'center',
            paddingVertical: space.xl,
          }}
        >
          <Text style={[type.label, { color: colors.lime }]}>You can spend today</Text>
          <Money cents={b.allowanceToday} currency={s.currency} size={60} color={colors.onStrong} />
          <Text style={{ color: colors.onStrong, opacity: 0.7, marginTop: 4 }}>
            {b.daysLeft} {b.daysLeft === 1 ? 'day' : 'days'} until payday
          </Text>
        </Card>
      </Animated.View>
      {detail ? (
        <Card style={{ gap: 12 }}>
          <Line label="This paycheck" value={money(s.incomeCents)} />
          {s.savingsCents + s.investCents > 0 ? <Line label="Saved for you" value={'-' + money(s.savingsCents + s.investCents)} /> : null}
          {s.shareCents > 0 ? <Line label="Put away to share" value={'-' + money(s.shareCents)} /> : null}
          {b.billsTotal > 0 ? <Line label="Bills before payday" value={'-' + money(b.billsTotal)} /> : null}
          {b.plannedTotal > 0 ? <Line label="For yearly bills" value={'-' + money(b.plannedTotal)} /> : null}
          {b.otherIncome.map((o) => (
            <Line key={o.source.id + o.date.getTime()} label={`${o.source.name}, ${shortDate(o.date)}`} value={'+' + money(o.amountCents)} />
          ))}
          {b.holdBack > 0 ? <Line label="Held for next paycheck's bills" value={'-' + money(b.holdBack)} /> : null}
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <Line label="Free to spend" value={money(b.spendable)} bold />
        </Card>
      ) : null}
      {detail && (b.spendable <= 0 || b.spendable < s.incomeCents * 0.15) ? (
        <Card testID="plan-warning" style={{ gap: space.sm, backgroundColor: colors.coralSoft }}>
          <Text style={[type.body, { fontWeight: '800', color: colors.coral }]}>
            {b.spendable <= 0 ? 'This plan does not fit your paycheck' : `Only ${fmt(b.allowanceToday, s.currency)} a day to live on`}
          </Text>
          <Text style={[type.sub, { color: colors.ink }]}>{b.spendable <= 0 ? 'Bills and savings add up to more than you take home.' : 'Very little is left for food and getting around.'}</Text>
          {s.investCents > 0 || s.shareCents > 0 || s.savingsCents > s.incomeCents * 0.1 ? (
            <Button
              testID="plan-smaller"
              title={`Save ${money(Math.round(s.incomeCents * 0.1))} instead`}
              onPress={() => {
                const ten = Math.round(s.incomeCents * 0.1);
                onSmaller?.(centsToInput(ten));
                updateSettings({
                  savingsCents: ten,
                  investCents: 0,
                  shareCents: 0,
                });
              }}
            />
          ) : null}
        </Card>
      ) : null}
    </View>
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
