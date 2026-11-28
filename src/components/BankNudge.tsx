import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { suggest } from '../lib/bank';
import { getBank } from '../lib/bankApi';
import type { BankTxn } from '../lib/bank';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { useAccount } from './Account';

/** On Today: purchases from the bank that still need a tap. Shown only when there are some. */
export function BankNudge() {
  const { status, bank } = useAccount();
  const { state } = useStore();
  const [inbox, setInbox] = useState<BankTxn[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'signed-in' || !bank) return;
      let live = true;
      getBank()
        .then((b) => live && setInbox(b.inbox))
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [status, bank]),
  );

  const count = inbox.length ? suggest(state, inbox).filter((s) => !s.logged && s.kind === 'spend').length : 0;
  if (!count) return null;
  return (
    <Pressable testID="bank-nudge" accessibilityRole="button" onPress={() => router.push('/bank')} style={styles.card}>
      <Ionicons name="business-outline" size={20} color={colors.accent} />
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { fontWeight: '700' }]}>
          {count} {count === 1 ? 'purchase' : 'purchases'} from your bank
        </Text>
        <Text style={[type.sub, { fontSize: 13 }]}>Not logged yet. Tap to add or skip.</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.sub} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, borderWidth: 1.5, borderColor: colors.line },
});
