import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { MascotSays } from '../components/Mascot';
import { useGrow } from '../components/motion';
import { closeRoute, RouteSheet } from '../components/RouteSheet';
import { Button, Card, CategoryIcon, Label, Money } from '../components/ui';
import { addDays, fmt, sameDay, shortDate, weekSummary } from '../lib/budget';
import { categoryById } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const H = 120;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function WeeklyCheckin() {
  const { state, markCheckin } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const w = weekSummary(state);
  const [bounce, setBounce] = useState(0);
  const grow = useGrow(800, 150);
  const max = Math.max(w.target, ...w.days.map((d) => d.total), 1);
  const diff = w.total - w.lastWeek;
  const under = w.total <= w.plan;

  const message = w.done
    ? `Checked in! That's ${w.streak} ${w.streak === 1 ? 'week' : 'weeks'} in a row.`
    : w.total === 0
      ? 'A quiet week so far. Log anything I missed, then check in.'
      : under
        ? `${money(w.plan - w.total)} under plan this week. That's the habit.`
        : `${money(w.total - w.plan)} over plan this week. Next week is a fresh start.`;

  return (
    <RouteSheet
      title="Weekly check-in"
      footer={
        w.done ? (
          <Button testID="checkin-close" title="See you next week" onPress={closeRoute} />
        ) : (
          <Button
            testID="checkin-done"
            title="Done for this week"
            onPress={() => {
              markCheckin(w.weekStart.getTime());
              haptic.success();
              setBounce((n) => n + 1);
            }}
          />
        )
      }
    >
      <View>
        <Text style={type.sub}>
          {shortDate(w.weekStart)} to {shortDate(addDays(w.weekStart, 6))}
        </Text>
        <Text style={type.title}>This week</Text>
      </View>
      <MascotSays mood={w.done ? 'cheer' : under ? 'happy' : 'worried'} message={message} bounceKey={bounce} />

      <Card style={{ gap: space.md }}>
        <View>
          <Label>Spent this week</Label>
          <Money cents={w.total} currency={currency} size={40} />
          <Text style={type.sub}>of {money(w.plan)} if you spent your number each day</Text>
        </View>
        <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <View style={[styles.target, { bottom: (w.target / max) * H }]} />
          {w.days.map((d, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: H }}>
              <Animated.View
                style={{
                  width: '100%',
                  borderRadius: 6,
                  height: Animated.multiply(grow, Math.max(d.future ? 0 : 4, (d.total / max) * H)),
                  backgroundColor: d.total > w.target ? colors.coral : sameDay(d.date, new Date()) ? colors.ink : colors.accent,
                }}
              />
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {DAYS.map((d, i) => (
            <Text key={d} style={[styles.dayLabel, w.days[i].future && { color: colors.faint }]}>
              {d}
            </Text>
          ))}
        </View>
        <Text style={[type.sub, { fontSize: 13 }]}>Dashed line: your daily number, {money(w.target)}</Text>
      </Card>

      <View style={styles.grid}>
        <Stat icon="checkmark-circle-outline" value={`${w.daysUnder} of ${w.daysElapsed}`} label="days under your number" />
        <Stat
          icon={diff <= 0 ? 'trending-down' : 'trending-up'}
          value={`${diff <= 0 ? '-' : '+'}${money(Math.abs(diff))}`}
          label="compared with last week"
          tone={diff <= 0 ? colors.accent : colors.coral}
        />
      </View>

      {w.top ? (
        <Card style={styles.topRow}>
          <CategoryIcon category={categoryById(w.top.id)} />
          <View style={{ flex: 1 }}>
            <Text style={type.sub}>Most went to</Text>
            <Text style={[type.body, { fontWeight: '700' }]}>{categoryById(w.top.id).label}</Text>
          </View>
          <Text style={styles.amount}>{money(w.top.total)}</Text>
        </Card>
      ) : null}

      <Card style={styles.topRow}>
        <View style={styles.flame}>
          <Ionicons name="flame" size={22} color={colors.coral} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>
            {w.streak} {w.streak === 1 ? 'week' : 'weeks'} in a row
          </Text>
          <Text style={type.sub}>Check in every Friday to keep it going.</Text>
        </View>
      </Card>
    </RouteSheet>
  );
}

function Stat({
  icon,
  value,
  label,
  tone = colors.ink,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  value: string;
  label: string;
  tone?: string;
}) {
  return (
    <Card style={{ flex: 1, gap: 4 }}>
      <Ionicons name={icon} size={20} color={tone} />
      <Text style={[styles.statValue, { color: tone }]}>{value}</Text>
      <Text style={[type.sub, { fontSize: 13 }]}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  target: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1.5, borderColor: colors.faint, borderStyle: 'dashed' },
  dayLabel: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: colors.sub },
  grid: { flexDirection: 'row', gap: space.sm },
  statValue: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  amount: { fontSize: 17, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  flame: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
});
