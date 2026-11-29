import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Bar } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Card, Label } from '../components/ui';
import { startOfDay } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { CHECKLIST, checklist, type ChecklistStep } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const GROUPS: { id: ChecklistStep['group']; title: string }[] = [
  { id: 'start', title: 'Start here' },
  { id: 'next', title: 'Next' },
  { id: 'grow', title: 'Keep growing' },
];

/**
 * The money checklist: the steps that make the biggest difference, in order, each opening the
 * screen where you do it. Steps tick themselves from what is in the app; a few are ticked by hand.
 */
export function YearPlan() {
  const { state, updateTools } = useStore();
  const c = checklist(state);
  // Opening the checklist turns on Today's "next step" reminder.
  const opened = !!state.tools.year;
  useEffect(() => {
    if (!opened) updateTools((t) => ({ ...t, year: { startedAt: startOfDay(new Date()).getTime(), done: [] } }));
  }, [opened, updateTools]);

  const setTicked = (id: string, on: boolean) => {
    haptic.select();
    updateTools((t) => {
      const y = t.year ?? { startedAt: startOfDay(new Date()).getTime(), done: [] };
      return { ...t, year: { ...y, done: on ? [...new Set([...y.done, id])] : y.done.filter((x) => x !== id) } };
    });
  };

  return (
    <RouteSheet title="Money checklist">
      <MascotSays
        compact
        mood={c.next ? 'happy' : 'cheer'}
        message={c.next ? `Next: ${c.next.title.toLowerCase()}. ${c.next.why}` : 'Every step done. Come back after your next raise, or once a year, and do it again.'}
      />
      <Card style={{ gap: space.sm }}>
        <Text testID="checklist-progress" style={[type.label, { color: colors.ink }]}>
          {c.done} of {c.total} done
        </Text>
        <Bar value={c.done / c.total} />
      </Card>
      {GROUPS.map((g) => (
        <View key={g.id} style={{ gap: space.sm }}>
          <Label>{g.title}</Label>
          <Card style={{ paddingVertical: 4 }}>
            {CHECKLIST.filter((st) => st.group === g.id).map((st, i, list) => {
              const done = c.isDone(st);
              const auto = c.isAuto(st);
              return (
                <View key={st.id} style={[styles.row, i < list.length - 1 && styles.border]}>
                  <Pressable
                    testID={`check-${st.id}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done, disabled: auto }}
                    accessibilityLabel={auto ? `${st.title}, done` : `Mark "${st.title}" ${done ? 'not done' : 'done'}`}
                    disabled={auto}
                    onPress={() => setTicked(st.id, !done)}
                    hitSlop={8}
                    style={[styles.tick, done && styles.tickOn]}
                  >
                    {done ? <Ionicons name="checkmark" size={16} color={colors.onAccent} /> : null}
                  </Pressable>
                  <Pressable testID={`open-${st.id}`} accessibilityRole="button" onPress={() => router.push(st.href as Href)} style={styles.main}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[type.body, { fontWeight: '700' }, done && { color: colors.sub }]}>{st.title}</Text>
                      <Text style={[type.sub, { fontSize: 13 }]}>{auto ? 'Done. Leftover can see it in your plan.' : st.why}</Text>
                      {st.id === 'debts' && !done ? (
                        <Text testID="check-debts-none" onPress={() => setTicked('debts', true)} style={styles.link}>
                          I do not owe anything
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.sub} />
                  </Pressable>
                </View>
              );
            })}
          </Card>
        </View>
      ))}
      <Text style={[type.sub, { fontSize: 13 }]}>Most steps tick themselves once you do them. Tap a circle to tick one yourself.</Text>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 10 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  tick: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  link: { color: colors.accent, fontWeight: '700', fontSize: 13, marginTop: 4, borderRadius: radius.sm },
});
