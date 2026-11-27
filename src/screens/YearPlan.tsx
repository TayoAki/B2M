import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Bar, CheckRow } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card } from '../components/ui';
import { shortDate, startOfDay } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { YEAR, yearProgress } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function YearPlan() {
  const { state, updateTools } = useStore();
  const p = yearProgress(state);

  if (!p) {
    return (
      <RouteSheet
        title="Your year"
        footer={
          <Button
            testID="year-start"
            title="Start my year"
            onPress={() => {
              updateTools((t) => ({ ...t, year: { startedAt: startOfDay(new Date()).getTime(), done: [] } }));
              haptic.success();
            }}
          />
        }
      >
        <MascotSays compact mood="wave" message="Twelve months. Six steps. Small moves every month add up to a different life." />
        {YEAR.map((ph) => (
          <Card key={ph.id} style={styles.intro}>
            <Text style={styles.months}>{ph.months[0] === ph.months[1] ? `Month ${ph.months[0]}` : `Months ${ph.months[0]}–${ph.months[1]}`}</Text>
            <Text style={[type.body, { fontWeight: '800' }]}>{ph.title}</Text>
            <Text style={type.sub}>{ph.body}</Text>
          </Card>
        ))}
      </RouteSheet>
    );
  }

  const toggle = (id: string) =>
    updateTools((t) => (t.year ? { ...t, year: { ...t.year, done: t.year.done.includes(id) ? t.year.done.filter((x) => x !== id) : [...t.year.done, id] } } : t));

  return (
    <RouteSheet title="Your year">
      <MascotSays
        compact
        mood={p.done === p.total ? 'cheer' : 'happy'}
        message={
          p.nextTask ? `Month ${p.month}: ${p.current.title.toLowerCase()}. Next up: ${p.nextTask.title.toLowerCase()}.` : 'Every step done. Reward yourself, then set next year up.'
        }
      />
      <Card style={{ gap: space.sm }}>
        <Text style={[type.label, { color: colors.ink }]}>
          Month {p.month} of 12 · {p.done} of {p.total} steps done
        </Text>
        <Bar value={p.done / p.total} />
      </Card>
      <View>
        {YEAR.map((ph, i) => {
          const phase = p.phaseOf(ph);
          const all = ph.tasks.every(p.isDone);
          return (
            <View key={ph.id} style={styles.step}>
              <View style={styles.rail}>
                <View style={[styles.node, phase === 'now' && styles.nodeNow, all && styles.nodeDone]}>
                  {all ? <Ionicons name="checkmark" size={16} color={colors.onAccent} /> : <Text style={[styles.nodeText, phase === 'now' && { color: colors.onStrong }]}>{i + 1}</Text>}
                </View>
                {i < YEAR.length - 1 ? <View style={[styles.line, (phase === 'past' || all) && { backgroundColor: colors.accent }]} /> : null}
              </View>
              <Card style={[styles.phase, phase === 'now' && styles.phaseNow, phase === 'next' && { opacity: 0.75 }]}>
                <Text style={styles.months}>
                  {ph.months[0] === ph.months[1] ? `Month ${ph.months[0]}` : `Months ${ph.months[0]}–${ph.months[1]}`} · from{' '}
                  {shortDate(p.startOfMonth(ph.months[0]))}
                  {phase === 'now' ? ' · now' : ''}
                </Text>
                <Text style={[type.body, { fontWeight: '800' }]}>{ph.title}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>{ph.body}</Text>
                <View>
                  {ph.tasks.map((t, j) => (
                    <CheckRow
                      key={t.id}
                      testID={`year-${t.id}`}
                      title={t.title}
                      done={p.isDone(t)}
                      auto={p.autoDone(t)}
                      last={j === ph.tasks.length - 1}
                      onPress={p.autoDone(t) ? undefined : () => toggle(t.id)}
                    />
                  ))}
                </View>
              </Card>
            </View>
          );
        })}
      </View>
      <Button
        title="Start over"
        variant="ghost"
        onPress={() => updateTools((t) => ({ ...t, year: { startedAt: startOfDay(new Date()).getTime(), done: [] } }))}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  intro: { gap: 4 },
  months: { fontSize: 12, fontWeight: '700', color: colors.sub, textTransform: 'uppercase', letterSpacing: 0.6 },
  step: { flexDirection: 'row', gap: space.sm },
  rail: { width: 32, alignItems: 'center' },
  node: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center', marginTop: space.md },
  nodeNow: { backgroundColor: colors.strong },
  nodeDone: { backgroundColor: colors.accent },
  nodeText: { fontSize: 14, fontWeight: '800', color: colors.ink },
  line: { flex: 1, width: 3, backgroundColor: colors.line, borderRadius: 2 },
  phase: { flex: 1, gap: 4, marginBottom: space.md },
  phaseNow: { borderWidth: 2, borderColor: colors.strong, borderRadius: radius.lg },
});
