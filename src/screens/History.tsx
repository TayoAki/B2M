import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ExpenseRow } from '../components/ExpenseRow';
import { Card, EmptyState } from '../components/ui';
import { dayLabel, Expense, fmt, startOfDay } from '../lib/budget';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

export function History({ onEdit }: { onEdit: (e: Expense) => void }) {
  const { state } = useStore();
  const currency = state.settings.currency;

  const groups = useMemo(() => {
    const map = new Map<number, Expense[]>();
    for (const e of [...state.expenses].sort((a, b) => b.ts - a.ts)) {
      const k = startOfDay(e.ts).getTime();
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [state.expenses]);

  return (
    <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <Text style={type.title}>History</Text>
      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon="time-outline"
            title="No spending logged"
            body="Everything you add shows up here, grouped by day. Tap any entry to edit or delete it."
          />
        </Card>
      ) : (
        groups.map(([day, items]) => (
          <View key={day} style={{ gap: space.sm }}>
            <View style={styles.dayHeader}>
              <Text style={type.label}>{dayLabel(day)}</Text>
              <Text style={[type.label, { color: colors.ink }]}>
                {fmt(items.reduce((s, e) => s + e.amountCents, 0), currency)}
              </Text>
            </View>
            <Card style={{ paddingVertical: 4 }}>
              {items.map((e, i) => (
                <ExpenseRow key={e.id} expense={e} currency={currency} onPress={() => onEdit(e)} last={i === items.length - 1} />
              ))}
            </Card>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.lg, paddingBottom: 120 },
  dayHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 },
});
