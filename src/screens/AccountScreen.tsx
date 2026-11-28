import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useAccount } from '../components/Account';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { ChooseBudget, SignInForm, type SignInResult } from '../components/SignInForm';
import { Button, Card, Confirm, Label, Row } from '../components/ui';
import { API_BASE } from '../config';
import * as A from '../lib/account';
import { haptic } from '../lib/haptics';
import { colors, radius, space, type } from '../theme';

const ago = (ts: number | null) => {
  if (!ts) return 'Not synced yet';
  const m = Math.round((new Date().getTime() - ts) / 60000);
  return m < 1 ? 'Synced just now' : m < 60 ? `Synced ${m} min ago` : `Synced ${Math.round(m / 60)} h ago`;
};

function Steps({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: 8 }}>
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', gap: space.sm }}>
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <Text style={[type.body, { flex: 1, fontSize: 15 }]}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

/** The account, and connecting Claude, ChatGPT or another AI app to the budget over MCP. */
/** mode 'account': the account itself. mode 'ai': using the budget from Claude, ChatGPT or another AI app. */
export function AccountScreen({ mode = 'account' }: { mode?: 'account' | 'ai' }) {
  const title = mode === 'ai' ? 'Use with your AI' : 'Your account';
  const acct = useAccount();
  const { status, user, aiWrite, syncedAt, syncing, error, available } = acct;
  const mcpUrl = acct.mcpUrl || `${API_BASE}/mcp`;
  const [copied, setCopied] = useState(false);
  const [apps, setApps] = useState<A.Connection[] | null>(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState<null | 'delete' | 'signout'>(null);
  const [choosing, setChoosing] = useState(false);

  const loadApps = useCallback(() => {
    A.connections()
      .then(setApps)
      .catch(() => setApps([]));
  }, []);
  useEffect(() => {
    if (status === 'signed-in') loadApps();
  }, [status, loadApps]);

  const copy = async () => {
    haptic.select();
    try {
      if (Platform.OS === 'web') {
        await globalThis.navigator?.clipboard?.writeText(mcpUrl);
        setCopied(true);
      } else await Share.share({ message: mcpUrl });
    } catch {
      // Cancelled.
    }
  };

  if (status === 'loading') return <RouteSheet title={title}>{null}</RouteSheet>;

  if (status === 'signed-out')
    return (
      <RouteSheet title={title}>
        <MascotSays
          compact
          mood="wave"
          message={mode === 'ai' ? 'Sign in first. Then you can ask Claude or ChatGPT about your money.' : 'Sign in with your email. Your budget is saved, so it is safe on any phone.'}
        />
        {available === false ? (
          <Card>
            <Text style={type.body}>Accounts are not available right now. Your budget is safe on this phone. Try again later.</Text>
          </Card>
        ) : (
          <Card style={{ gap: space.md }}>
            <SignInForm onSignedIn={(r: SignInResult) => r === 'choose' && setChoosing(true)} />
          </Card>
        )}
        <WhatItDoes />
      </RouteSheet>
    );

  if (choosing)
    return (
      <RouteSheet title={title}>
        <ChooseBudget onDone={() => setChoosing(false)} />
      </RouteSheet>
    );

  return (
    <RouteSheet title={title}>
      <Card style={{ gap: space.sm, display: mode === 'account' ? 'flex' : 'none' }}>
        <Text style={type.label}>Signed in as</Text>
        <Text testID="account-email" style={[type.h2, { fontSize: 18 }]}>{user?.email ?? '…'}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={error ? 'cloud-offline-outline' : 'cloud-done-outline'} size={16} color={error ? colors.coral : colors.accent} />
          <Text testID="account-sync" style={[type.sub, { fontSize: 13, flex: 1 }, error ? { color: colors.coral } : null]}>{syncing ? 'Syncing…' : error ?? ago(syncedAt)}</Text>
        </View>
        <Button title="Sync now" variant="ghost" disabled={syncing} onPress={() => acct.sync()} />
      </Card>

      {mode === 'ai' ? (
        <>
      <View style={{ gap: space.sm }}>
        <Label>Connect your AI</Label>
        <Card style={{ gap: space.md }}>
          <Text style={type.body}>Ask Claude, ChatGPT or another AI app about your money, with your real numbers. Copy this address:</Text>
          <Pressable testID="copy-mcp" accessibilityRole="button" accessibilityLabel="Copy connector address" onPress={copy} style={styles.link}>
            <Text testID="mcp-url" style={styles.code} numberOfLines={2} selectable>
              {mcpUrl}
            </Text>
            <Ionicons name={copied ? 'checkmark' : Platform.OS === 'web' ? 'copy-outline' : 'share-outline'} size={18} color={colors.accent} />
          </Pressable>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button testID="open-claude" title="Open Claude" variant="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL('https://claude.ai/settings/connectors').catch(() => {})} />
            <Button testID="open-chatgpt" title="Open ChatGPT" variant="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL('https://chatgpt.com/').catch(() => {})} />
          </View>
          <Steps
            steps={[
              'In Claude: Settings, Connectors, Add custom connector. In ChatGPT: Settings, Apps and connectors.',
              'Paste the address above and connect.',
              `Sign in with ${user?.email ?? 'this email'} and tap Allow.`,
              'Ask "How much can I spend today?" or "Where did my money go this month?"',
            ]}
          />
        </Card>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '700' }]}>Let AI log spending</Text>
            <Text style={[type.sub, { fontSize: 13 }]}>Say {'"log 12 for lunch"'} to your AI and it shows up here. Off means your AI can only read.</Text>
          </View>
          <Switch
            testID="ai-write"
            value={aiWrite}
            onValueChange={(v) => {
              haptic.select();
              setNote('');
              acct.setAiWrite(v).catch((e) => setNote(e instanceof Error ? e.message : 'Could not change that.'));
            }}
            trackColor={{ true: colors.accent, false: colors.line }}
          />
        </Card>
        {note ? <Text style={{ color: colors.coral, fontWeight: '600' }}>{note}</Text> : null}
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Connected apps</Label>
        <Card style={{ gap: space.sm }}>
          {apps === null ? (
            <Text style={type.sub}>Loading…</Text>
          ) : apps.length === 0 ? (
            <Text testID="no-apps" style={type.sub}>No AI apps connected yet.</Text>
          ) : (
            apps.map((a) => (
              <View key={a.id} style={styles.appRow}>
                <Ionicons name="sparkles-outline" size={20} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{a.name}</Text>
                  <Text style={[type.sub, { fontSize: 13 }]}>Connected {new Date(a.since).toLocaleDateString()}</Text>
                </View>
                <Pressable
                  testID={`disconnect-${a.name}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Disconnect ${a.name}`}
                  onPress={async () => {
                    haptic.thud();
                    await A.disconnect(a.id).catch(() => setNote('Could not disconnect. Try again.'));
                    loadApps();
                  }}
                  style={styles.disconnect}
                >
                  <Text style={{ color: colors.coral, fontWeight: '700' }}>Disconnect</Text>
                </Pressable>
              </View>
            ))
          )}
        </Card>
      </View>

        </>
      ) : (
        <>
      <Card style={{ paddingVertical: 4 }}>
        <Row testID="row-security" icon="shield-checkmark-outline" title="Two-step verification" subtitle="A second step after your email" onPress={() => router.push('/security')} />
        <Row testID="row-use-ai" icon="sparkles-outline" title="Use with Claude or ChatGPT" subtitle="Ask about your money with your real numbers" onPress={() => router.push('/ai')} last={!acct.bank} />
        {acct.bank ? <Row testID="row-account-bank" icon="business-outline" title="Connect your bank" subtitle="Catch purchases you forgot to log" onPress={() => router.push('/bank')} last /> : null}
      </Card>

        </>
      )}

      {mode === 'account' ? <WhatItDoes /> : null}

      <View style={{ gap: space.sm, display: mode === 'account' ? 'flex' : 'none' }}>
        <Button testID="sign-out" title="Sign out" variant="ghost" onPress={() => setConfirm('signout')} />
        <Button testID="delete-account" title="Delete my account" variant="danger" onPress={() => setConfirm('delete')} />
      </View>

      <Confirm
        visible={confirm === 'signout'}
        title="Sign out?"
        message="Your budget stays on this phone and stops syncing. Connected AI apps can still read the last synced copy until you disconnect them or delete your account."
        confirmLabel="Sign out"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          acct.signOut();
        }}
      />
      <Confirm
        visible={confirm === 'delete'}
        title="Delete your account?"
        message="This deletes your account, the copy of your budget saved with it, and every AI connection. Your budget on this phone stays. This cannot be undone."
        confirmLabel="Delete"
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          acct.deleteAccount().catch((e) => setNote(e instanceof Error ? e.message : 'Could not delete. Try again.'));
        }}
      />
    </RouteSheet>
  );
}

function WhatItDoes() {
  return (
    <View style={{ gap: space.sm }}>
      <Label>What your account keeps</Label>
      <Card style={{ gap: space.sm }}>
        <Text style={[type.body, { fontSize: 15 }]}>A copy of your budget, so it is safe if you lose your phone and so your AI apps can read it. Only apps you allow can see it, and you can disconnect them here.</Text>
        <Text style={[type.sub, { fontSize: 13 }]}>A shared budget with a partner stays end-to-end encrypted on your phones: only your share of joint spending is saved, without their notes.</Text>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.strong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  numText: { color: colors.onStrong, fontSize: 13, fontWeight: '800' },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.chip, borderRadius: radius.md, paddingHorizontal: space.md, minHeight: 48 },
  code: { flex: 1, fontSize: 13, color: colors.ink, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52 },
  disconnect: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
});
