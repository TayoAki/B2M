import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Bar } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { FLAME } from '../components/Streak';
import { Button, Card, Label } from '../components/ui';
import { addDays, daysInMonth, startOfDay, startOfWeek } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { dayKey, streakInfo } from '../lib/streak';
import { MAX_FREEZES } from '../lib/streakData';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function StreakScreen() {
  const { state, logNoSpend } = useStore();
  const s = streakInfo(state.streak);
  const active = new Set(state.streak.days);
  const frozen = new Set(state.streak.frozen);
  const today = startOfDay(new Date());
  const ws = startOfWeek(today);
  const [bounce, setBounce] = useState(0);

  const y = today.getFullYear();
  const m = today.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const cells: (Date | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: daysInMonth(y, m) }, (_, i) => new Date(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);

  return (
    <RouteSheet title="Your streak">
      <View style={{ alignItems: 'center', gap: 4, paddingTop: space.md }}>
        <Ionicons name="flame" size={96} color={s.current ? FLAME : colors.line} />
        <Text testID="streak-count" style={[styles.count, !s.current && { color: colors.faint }]}>
          {s.current}
        </Text>
        <Text style={styles.title}>day streak</Text>
        <Text style={[type.sub, { textAlign: 'center' }]}>
          {s.activeToday
            ? s.current >= s.best && s.current > 1
              ? "It's your longest streak. Don't stop now."
              : 'Today is done. See you tomorrow.'
            : s.current
              ? 'Log today to keep it alive. It resets at midnight.'
              : 'Log anything today to start a streak.'}
        </Text>
      </View>

      <Card style={{ gap: space.sm }}>
        <Label>This week</Label>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {WEEK.map((w, i) => {
            const d = addDays(ws, i);
            const k = dayKey(d);
            const isActive = active.has(k);
            const isFrozen = frozen.has(k);
            const future = d > today;
            const missed = !future && !isActive && !isFrozen && d < today;
            return (
              <View key={w} style={{ alignItems: 'center', gap: 6 }}>
                <Text style={[styles.dayLabel, d.getTime() === today.getTime() && { color: colors.flame }]}>{w}</Text>
                <View style={[styles.dot, isActive && { backgroundColor: FLAME, borderColor: FLAME }, isFrozen && { backgroundColor: colors.ice, borderColor: colors.ice }]}>
                  {isActive ? <Ionicons name="flame" size={16} color={colors.onStrong} /> : isFrozen ? <Ionicons name="snow" size={16} color={colors.onStrong} /> : missed ? <Ionicons name="close" size={16} color={colors.faint} /> : null}
                </View>
              </View>
            );
          })}
        </View>
      </Card>

      {!s.activeToday ? (
        <MascotSays
          mood={s.atRisk ? 'worried' : 'happy'}
          bounceKey={bounce}
          message="Didn't buy a thing today? That counts. Tap below and your streak is safe."
        />
      ) : null}
      {!s.activeToday ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            testID="streak-no-spend"
            title="No spending today"
            variant="ghost"
            style={{ flex: 1 }}
            onPress={() => {
              logNoSpend();
              haptic.success();
              setBounce((n) => n + 1);
            }}
          />
          <Button testID="streak-log" title="Log a purchase" style={{ flex: 1 }} onPress={() => router.push('/expense')} />
        </View>
      ) : null}

      <Card style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label>Next milestone</Label>
          <Text style={[type.body, { fontWeight: '800' }]}>{s.next} days</Text>
        </View>
        <Bar value={(s.current - s.prev) / Math.max(1, s.next - s.prev)} color={FLAME} />
        <Text style={type.sub}>
          {s.toNext} more {s.toNext === 1 ? 'day' : 'days'} to go.
        </Text>
      </Card>

      <Card style={styles.freeze}>
        <View style={styles.freezeIcon}>
          <Ionicons name="snow" size={22} color="#2C8FD6" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '800' }]}>
            {s.freezes} of {MAX_FREEZES} streak freezes
          </Text>
          <Text style={type.sub}>Each one covers a missed day automatically. Earn one every 7 days in a row.</Text>
        </View>
      </Card>

      <Card style={{ gap: space.sm }}>
        <Label>
          {MONTHS[m]} {y}
        </Label>
        <View style={{ flexDirection: 'row' }}>
          {WEEK.map((w) => (
            <Text key={w} style={[styles.dayLabel, { flex: 1, textAlign: 'center' }]}>
              {w.slice(0, 1)}
            </Text>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={{ flexDirection: 'row' }}>
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
              if (!d) return <View key={i} style={{ flex: 1 }} />;
              const k = dayKey(d);
              return (
                <View key={i} style={{ flex: 1, alignItems: 'center', paddingVertical: 3 }}>
                  <View style={[styles.cal, active.has(k) && { backgroundColor: colors.flameSoft }, frozen.has(k) && { backgroundColor: colors.iceSoft }, d.getTime() === today.getTime() && { borderWidth: 1.5, borderColor: FLAME }]}>
                    <Text style={[styles.calText, active.has(k) && { color: colors.flame, fontWeight: '800' }]}>{d.getDate()}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </Card>

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Card style={styles.record}>
          <Ionicons name="trophy-outline" size={20} color={FLAME} />
          <Text style={styles.recordValue}>{s.best}</Text>
          <Text style={type.sub}>longest streak</Text>
        </Card>
        <Card style={styles.record}>
          <Ionicons name="calendar-outline" size={20} color={colors.accent} />
          <Text style={styles.recordValue}>{s.totalDays}</Text>
          <Text style={type.sub}>days showed up</Text>
        </Card>
      </View>
      <Button title={state.notify.enabled ? 'Reminder settings' : 'Turn on reminders'} variant="ghost" onPress={() => router.push(state.notify.enabled ? '/notifications' : '/remind')} />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  count: { fontSize: 72, fontWeight: '900', color: colors.flame, letterSpacing: -2, marginTop: -12, lineHeight: 80 },
  title: { fontSize: 26, fontWeight: '900', color: colors.flame, letterSpacing: -0.5, marginTop: -8 },
  dayLabel: { fontSize: 12, fontWeight: '700', color: colors.sub },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  freeze: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  freezeIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.iceSoft, alignItems: 'center', justifyContent: 'center' },
  cal: { width: 34, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  calText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  record: { flex: 1, gap: 2 },
  recordValue: { fontSize: 26, fontWeight: '800', color: colors.ink },
});
