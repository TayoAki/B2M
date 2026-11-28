import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../components/Account';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { StepUpSheet } from '../components/StepUpSheet';
import { Button, Card, Label } from '../components/ui';
import * as M from '../lib/mfa';
import { colors, space, type } from '../theme';

/** Two-step verification: which ways you can confirm it is you, and adding or removing them. */
export function SecurityScreen() {
  const { status } = useAccount();
  const [s, setS] = useState<M.MfaStatus | null>(null);
  const [sheet, setSheet] = useState<null | { mode: 'verify' | 'add'; then?: () => Promise<void> }>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    M.mfaStatus()
      .then(setS)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load this.'));
  }, []);
  useEffect(() => {
    if (status !== 'signed-in') return;
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [status, load]);

  if (status !== 'signed-in')
    return (
      <RouteSheet title="Two-step verification">
        <MascotSays compact mood="wave" message="Sign in first. Two-step verification protects your account and bank connections." />
        <Button title="Sign in" onPress={() => router.replace('/account')} />
      </RouteSheet>
    );

  const remove = (method: 'device' | 'authenticator') =>
    setSheet({
      mode: 'verify',
      then: async () => {
        await M.removeMethod(method);
      },
    });

  const methods = [
    { id: 'device' as const, on: !!s?.device, icon: 'scan-outline' as const, title: s?.deviceName ? `Face ID on ${s.deviceName}` : 'Face ID on this phone' },
    { id: 'authenticator' as const, on: !!s?.authenticator, icon: 'keypad-outline' as const, title: 'Authenticator app' },
  ];
  const count = methods.filter((m) => m.on).length;

  return (
    <RouteSheet title="Two-step verification">
      <MascotSays
        compact
        mood="happy"
        message={s?.enrolled ? 'You are protected. Connecting or removing a bank asks for this second step after your email.' : 'Add a second step after your email. It is needed to connect a bank.'}
      />
      <View style={{ gap: space.sm }}>
        <Label>Ways to confirm it is you</Label>
        <Card style={{ gap: 2, paddingVertical: 6 }}>
          {methods.map((m, i) => (
            <View key={m.id} style={[styles.row, i ? { borderTopWidth: 1, borderTopColor: colors.line } : null]}>
              <Ionicons name={m.icon} size={22} color={m.on ? colors.accent : colors.faint} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>{m.title}</Text>
                <Text testID={`mfa-status-${m.id}`} style={[type.sub, { fontSize: 13 }]}>{m.on ? 'On' : 'Not set up'}</Text>
              </View>
              {m.on && count > 1 ? (
                <Pressable testID={`mfa-remove-${m.id}`} accessibilityRole="button" onPress={() => remove(m.id)} style={styles.action}>
                  <Text style={{ color: colors.coral, fontWeight: '700' }}>Remove</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </Card>
        {count < 2 ? (
          <Button
            testID="mfa-add"
            title={s?.enrolled ? 'Add another way' : 'Set up two-step verification'}
            variant={s?.enrolled ? 'ghost' : 'primary'}
            // Adding a second way needs the first one; the very first needs only your email.
            onPress={() => setSheet(s?.enrolled ? { mode: 'verify', then: async () => setSheet({ mode: 'add' }) } : { mode: 'add' })}
          />
        ) : null}
        {s?.enrolled ? (
          <Text testID="mfa-backup-left" style={[type.sub, { fontSize: 13 }]}>
            {s.backupCodesLeft} backup {s.backupCodesLeft === 1 ? 'code' : 'codes'} left. Lost your phone and your codes? Email support from Settings.
          </Text>
        ) : null}
      </View>
      {error ? <Text style={{ color: colors.coral, fontWeight: '600' }}>{error}</Text> : null}
      <StepUpSheet
        visible={!!sheet}
        mode={sheet?.mode ?? 'verify'}
        reason="Confirm it is you to change two-step verification."
        onDone={async (ok) => {
          const then = sheet?.then;
          setSheet(null);
          if (ok && then) {
            try {
              await then();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not change that.');
            }
          }
          load();
        }}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 60 },
  action: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
});
