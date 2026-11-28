import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, type Href } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as A from '../lib/account';
import { haptic } from '../lib/haptics';
import { colors, radius, space, type } from '../theme';
import { useAccount } from './Account';
import { Mascot } from './Mascot';
import { Button } from './ui';

const KIND = {
  win: { icon: 'trophy-outline', color: colors.accent },
  watch: { icon: 'eye-outline', color: colors.coral },
  tip: { icon: 'bulb-outline', color: colors.warm },
} as const;

/** Nia's take: a few personal observations about this budget, written by Claude, for people who turn it on. */
export function NiaInsights() {
  const { status, insights: available, sync } = useAccount();
  const [data, setData] = useState<A.InsightsState | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (fn: () => Promise<A.InsightsState>) => {
    setBusy(true);
    try {
      setData(await fn());
    } catch (e) {
      setData((d) => ({ available: true, on: d?.on ?? false, insights: d?.insights ?? null, error: e instanceof Error ? e.message : 'Could not load insights.' }));
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (status !== 'signed-in' || !available) return;
      load(A.getInsights);
    }, [status, available, load]),
  );

  if (status !== 'signed-in' || !available || !data?.available) return null;

  if (!data.on)
    return (
      <View testID="nia-insights-off" style={styles.card}>
        <View style={styles.head}>
          <Mascot size={40} mood="happy" />
          <Text style={[type.h2, { flex: 1 }]}>Personal insights from Nia</Text>
        </View>
        <Text style={type.body}>A few short notes on your spending, with your real numbers and one thing to try.</Text>
        <Text style={[type.sub, { fontSize: 13 }]}>
          Written with Claude, an AI by Anthropic. Turning this on sends a summary of your budget to it (amounts, categories, notes and dates), not your email or bank login. You can turn it off any time.
        </Text>
        <Button
          testID="nia-insights-on"
          title={busy ? 'Turning on…' : 'Turn on insights'}
          disabled={busy}
          onPress={async () => {
            haptic.select();
            setBusy(true);
            try {
              await sync(); // make sure the latest budget is there to read
              await A.setInsightsOn(true);
            } catch (e) {
              setBusy(false);
              setData((d) => (d ? { ...d, error: e instanceof Error ? e.message : 'Could not turn it on.' } : d));
              return;
            }
            await load(A.refreshInsights);
          }}
        />
        {data.error ? <Text style={styles.error}>{data.error}</Text> : null}
      </View>
    );

  const ins = data.insights;
  return (
    <View testID="nia-insights" style={styles.card}>
      <View style={styles.head}>
        <Mascot size={40} mood="happy" />
        <View style={{ flex: 1 }}>
          <Text style={type.label}>{"Nia's take"}</Text>
          <Text testID="nia-headline" style={[type.body, { fontWeight: '700' }]}>
            {ins?.headline ?? (busy ? 'Looking at your spending…' : 'No insights yet.')}
          </Text>
        </View>
        {busy ? <ActivityIndicator color={colors.ink} /> : null}
      </View>
      {ins?.insights.map((x, i) => {
        const k = KIND[x.kind] ?? KIND.tip;
        return (
          <View key={i} testID={`nia-insight-${i}`} style={styles.item}>
            <Ionicons name={k.icon} size={20} color={k.color} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[type.body, { fontWeight: '700' }]}>{x.title}</Text>
              <Text style={[type.body, { fontSize: 15, color: colors.sub }]}>{x.body}</Text>
              {x.action ? (
                <Pressable accessibilityRole="button" onPress={() => router.push(x.action!.href as Href)} style={styles.action} hitSlop={6}>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>{x.action.label}</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.accent} />
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
      {data.error ? <Text style={styles.error}>{data.error}</Text> : null}
      <View style={styles.foot}>
        <Text style={[type.sub, { fontSize: 12, flex: 1 }]}>
          {ins?.generatedAt ? `Written ${new Date(ins.generatedAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })} with Claude.` : 'Written with Claude.'} Check anything important.
        </Text>
        <Pressable testID="nia-refresh" accessibilityRole="button" disabled={busy} onPress={() => { haptic.select(); load(A.refreshInsights); }} hitSlop={8} style={styles.small}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>Refresh</Text>
        </Pressable>
        <Pressable
          testID="nia-insights-off-btn"
          accessibilityRole="button"
          onPress={async () => {
            haptic.select();
            await A.setInsightsOn(false).catch(() => {});
            setData({ available: true, on: false, insights: null });
          }}
          hitSlop={8}
          style={styles.small}
        >
          <Text style={{ color: colors.sub, fontWeight: '700', fontSize: 13 }}>Turn off</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: space.md, borderWidth: 1.5, borderColor: colors.line },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  item: { flexDirection: 'row', gap: space.sm },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  small: { minHeight: 44, justifyContent: 'center' },
  error: { color: colors.coral, fontWeight: '600' },
});
