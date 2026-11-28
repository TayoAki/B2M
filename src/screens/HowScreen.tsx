import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RouteSheet } from '../components/RouteSheet';
import { Card } from '../components/ui';
import { computeBudget, fmt, shortDate } from '../lib/budget';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
      <Text style={[type.body, { flex: 1 }, bold && { fontWeight: '700' }]}>{label}</Text>
      <Text style={[type.body, { fontVariant: ['tabular-nums'] }, bold && { fontWeight: '700' }]}>{value}</Text>
    </View>
  );
}

/** How today's number is worked out, step by step. Opened by tapping the number on Today. */
export function HowScreen() {
  const { state } = useStore();
  const { settings } = state;
  const b = computeBudget(state);
  const money = (c: number) => fmt(c, settings.currency, { trim: true });
  return (
    <RouteSheet title="How your number works">
            <Card style={{ gap: 12 }}>
              <Line label="This paycheck" value={money(settings.incomeCents)} />
              <Line label="Saved for you" value={'-' + money(settings.savingsCents + settings.investCents)} />
              {settings.shareCents > 0 ? <Line label="Put away to share" value={'-' + money(settings.shareCents)} /> : null}
              <Line label="Bills before next payday" value={'-' + money(b.billsTotal)} />
              {b.plannedTotal > 0 ? <Line label="Saving for bills and trips" value={'-' + money(b.plannedTotal)} /> : null}
              {b.otherIncome.map((o) => (
                <Line key={o.source.id + o.date.getTime()} label={`${o.source.name}, ${shortDate(o.date)}`} value={'+' + money(o.amountCents)} />
              ))}
              {b.received > 0 ? <Line label="Held back last paycheck for these bills" value={'+' + money(b.received)} /> : null}
              {b.holdBack > 0 ? <Line label="Held back for next paycheck's bills" value={'-' + money(b.holdBack)} /> : null}
              {b.carry !== 0 ? <Line label={b.carry < 0 ? 'Overspent last paycheck' : 'Left over from last paycheck'} value={(b.carry > 0 ? '+' : '') + money(b.carry)} /> : null}
              <Line label="Spent so far this paycheck" value={'-' + fmt(b.spentCycle - b.spentToday, settings.currency)} />
              <View style={{ height: 1, backgroundColor: colors.line }} />
              <Line
                label={`Split over ${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'} left`}
                value={fmt(b.allowanceToday, settings.currency) + ' today'}
                bold
              />
            </Card>
            <Text style={styles.para}>
              Your money runs from one payday to the next. Leftover pays you first, then takes out every bill that is due
              before your next payday. What remains is split across the days until then. That is your number for the day.
            </Text>
            <Text style={styles.para}>
              Spend less than your number and the difference is shared across the days that remain, so tomorrow goes up a
              little. Spend more and the following days go down a little.
            </Text>
            <Text style={styles.para}>
              Leftover is a planning aid, not financial advice. Connecting a bank is optional and read only: Leftover can never move money.
            </Text>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  para: { ...type.sub, fontSize: 16, lineHeight: 24, color: colors.ink, marginTop: -space.sm },
});
