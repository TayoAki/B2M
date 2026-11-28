import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { featuresOf } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { useAccount } from './Account';

type Item = { id: string; icon: React.ComponentProps<typeof Ionicons>['name']; title: string; body: string; done: boolean; go: () => void };

/**
 * After onboarding, everything else is offered here, a few at a time: bills, paying yourself
 * first, saving your budget, the bank, reminders, a partner and the extra tools. Each one goes
 * away once done, or with its ✕.
 */
export function SetupCard() {
  const { state, updateSettings } = useStore();
  const account = useAccount();
  const s = state.settings;
  const skipped = new Set(s.setupDone ?? []);
  const mark = (id: string) => updateSettings({ setupDone: [...new Set([...(s.setupDone ?? []), id])] });
  const open = (id: string, href: Href, alsoMark = false) => () => {
    haptic.select();
    if (alsoMark) mark(id);
    router.push(href);
  };

  // Until it is done, one step covers questions, savings and bills; after that, whatever is still missing.
  const tuned = skipped.has('tune') || (state.bills.length > 0 && (s.savingsCents > 0 || s.investCents > 0));
  const listed: Item[] = [
    ...(!tuned ? [{ id: 'tune', icon: 'options-outline' as const, title: 'Make your number accurate', body: 'Your bills and savings, about a minute.', done: false, go: open('tune', '/tune') }] : []),
    { id: 'bills', icon: 'receipt-outline', title: 'Add your bills', body: 'Rent, phone, subscriptions. Your number gets accurate.', done: state.bills.length > 0 || !tuned, go: open('bills', '/bills') },
    ...(s.quiz?.debts?.length
      ? [{ id: 'debts', icon: 'trending-down-outline' as const, title: 'Add your debts', body: 'Balances and rates, for a payoff plan.', done: state.tools.debts.length > 0, go: open('debts', '/debts') }]
      : []),
    ...(s.quiz?.aim === 'save' && !state.goal
      ? [{ id: 'goal', icon: 'flag-outline' as const, title: 'Set a savings goal', body: 'How much, by when. I will plan the rest.', done: false, go: open('goal', '/goal') }]
      : []),
    { id: 'savings', icon: 'leaf-outline', title: 'Save for future you', body: 'A little from every paycheck, before anything else.', done: s.savingsCents > 0 || s.investCents > 0 || !tuned, go: open('savings', '/plan', true) },
    ...(account.available
      ? [{ id: 'account', icon: 'cloud-upload-outline' as const, title: 'Keep your budget safe', body: 'Sign in with your email.', done: account.status === 'signed-in', go: open('account', '/signin') }]
      : []),
    ...(account.bank && account.status === 'signed-in'
      ? [{ id: 'bank', icon: 'business-outline' as const, title: 'Connect your bank', body: 'Catch purchases you forgot, and fill in your bills.', done: !!s.bankConnected, go: open('bank', '/bank') }]
      : []),
    { id: 'reminders', icon: 'notifications-outline', title: 'A daily reminder', body: 'At a time you pick.', done: state.notify.asked, go: open('reminders', '/notifications', true) },
    {
      id: 'partner',
      icon: 'people-outline',
      title: 'Budget with a partner',
      body: 'Share spending and see who owes who.',
      done: !!state.household,
      go: () => {
        haptic.select();
        mark('partner');
        updateSettings({ features: { ...featuresOf(s), together: true } });
        router.push('/together');
      },
    },
    { id: 'features', icon: 'apps-outline', title: 'More I can help with', body: 'A side business, investing, trips.', done: false, go: open('features', '/features', true) },
  ];
  // Until it is done, Make your number accurate stands in for bills and savings (and counts as one item).
  const items = listed.filter((i) => tuned || (i.id !== 'bills' && i.id !== 'savings'));
  const todo = items.filter((i) => !i.done && !skipped.has(i.id));
  // After a few days it shrinks to one line, so Today stays about today.
  const settled = new Date().getTime() - (s.startedAt || 0) > 3 * 864e5;
  const [expanded, setExpanded] = useState(false);
  if (!todo.length) return null;
  const doneCount = items.length - todo.length;
  if (settled && !expanded)
    return (
      <Pressable testID="setup-compact" accessibilityRole="button" onPress={() => setExpanded(true)} style={[styles.card, styles.compact]}>
        <Ionicons name="checkmark-done-outline" size={20} color={colors.accent} />
        <Text style={[type.body, { flex: 1, fontWeight: '700' }]}>Finish setting up · {todo.length} left</Text>
        <Ionicons name="chevron-down" size={18} color={colors.sub} />
      </Pressable>
    );

  return (
    <View testID="setup-card" style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text style={type.h2}>Get set up</Text>
        <Text style={[type.sub, { fontSize: 13 }]}>
          {doneCount} of {items.length} done
        </Text>
      </View>
      {todo.slice(0, 3).map((i) => (
        <View key={i.id} style={styles.row}>
          <Pressable testID={`setup-${i.id}`} accessibilityRole="button" accessibilityLabel={i.title} accessibilityHint={i.body} onPress={i.go} style={styles.main}>
            <View style={styles.icon}>
              <Ionicons name={i.icon} size={20} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '700' }]}>{i.title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.sub} />
          </Pressable>
          <Pressable
            testID={`setup-skip-${i.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Not now: ${i.title}`}
            hitSlop={8}
            onPress={() => {
              haptic.select();
              mark(i.id);
            }}
            style={styles.skip}
          >
            <Ionicons name="close" size={18} color={colors.faint} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: space.sm, borderWidth: 1.5, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48 },
  compact: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  skip: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
