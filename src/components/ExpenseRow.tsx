import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Expense, fmt } from '../lib/budget';
import { categoryById } from '../lib/categories';
import { colors, space, type } from '../theme';
import { CategoryIcon } from './ui';

export function ExpenseRow({
  expense,
  currency,
  onPress,
  last,
}: {
  expense: Expense;
  currency: string;
  onPress: () => void;
  last?: boolean;
}) {
  const c = categoryById(expense.category);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${expense.note || c.label}, ${fmt(expense.amountCents, currency)}. Edit`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.border, pressed && { opacity: 0.6 }]}
    >
      <CategoryIcon category={c} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '600' }]} numberOfLines={1}>
          {expense.note || c.label}
        </Text>
        {expense.note ? <Text style={type.sub}>{c.label}</Text> : null}
      </View>
      <Text style={styles.amount}>{fmt(expense.amountCents, currency)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  amount: { fontSize: 17, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
});
