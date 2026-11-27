import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LineChart } from '../components/LineChart';
import { MascotSays } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { useCryptoPrices } from '../components/PriceBridge';
import { Ring } from '../components/Ring';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Label, Money } from '../components/ui';
import { fmt, shortDate } from '../lib/budget';
import { fireSummary } from '../lib/fire';
import { haptic } from '../lib/haptics';
import {
  BUCKET_LABEL,
  Bucket,
  bucketOf,
  fmtPrice,
  formatQuantity,
  historyFor,
  holdingValue,
  portfolioSummary,
  TYPED_STALE_MS,
  vsCurrency,
} from '../lib/portfolio';
import type { Holding } from '../lib/portfolioData';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const BUCKET_COLOR: Record<Bucket, string> = { stocks: colors.accent, crypto: colors.flameIcon, cash: colors.ice, accounts: colors.warm };
const RANGES = ['1M', '3M', '1Y', 'All'] as const;
const GROUPS: { kind: Holding['kind']; title: string }[] = [
  { kind: 'crypto', title: 'Crypto · live prices' },
  { kind: 'stock', title: 'Stocks and funds · prices you type' },
  { kind: 'account', title: 'Accounts' },
];

export function InvestScreen() {
  const { state } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const p = state.portfolio;
  const s = portfolioSummary(state);
  const { refresh, loading, error } = useCryptoPrices();
  const [range, setRange] = useState<(typeof RANGES)[number]>('3M');
  const points = historyFor(p, range).map((x) => x.cents);
  const empty = p.holdings.length === 0;
  const now = new Date().getTime();
  const fire = state.tools.fire ? fireSummary(state, state.tools.fire) : null;

  const message = empty
    ? 'Add what you own and see it in one place. Crypto updates by itself. Stocks you update when you like.'
    : s.cryptoShare > 0.1
      ? `Crypto is ${Math.round(s.cryptoShare * 100)}% of what you own. It can drop by half in a year, so keep it a slice you could live without.`
      : s.plannedFromPay > 0 && s.costKnown > 0 && s.costKnown < s.plannedFromPay * 0.8
        ? `Your plan set aside ${money(s.plannedFromPay)} to invest, and ${money(s.costKnown)} is in. Move the rest so it can grow.`
        : s.gain !== null && s.gain > 0
          ? `Up ${money(s.gain)} on what you paid. Time in the market does the heavy lifting.`
          : 'Keep adding every paycheck. Ups and downs are normal; steady beats perfect.';

  return (
    <RouteSheet
      title="Investing"
      footer={<Button testID="add-holding" title={empty ? 'Add your first investment' : 'Add an investment'} onPress={() => router.push('/holding')} />}
    >
      <MascotSays compact mood={s.cryptoShare > 0.1 ? 'worried' : 'happy'} message={message} />

      {!empty ? (
        <FadeInUp style={styles.hero}>
          <Text style={[type.label, { color: colors.lime }]}>Worth today</Text>
          <View testID="invest-total">
            <Money cents={s.total} currency={currency} size={44} color={colors.onStrong} />
          </View>
          {s.gain !== null ? (
            <Text testID="invest-gain" style={[styles.heroLine, { color: s.gain >= 0 ? colors.lime : colors.coralBright }]}>
              {s.gain >= 0 ? '+' : '-'}
              {money(Math.abs(s.gain))} · {s.gainPct !== null ? `${(Math.abs(s.gainPct) * 100).toFixed(1)}%` : ''} since you bought
            </Text>
          ) : (
            <Text style={styles.heroDim}>Add what you paid to see your gain</Text>
          )}
          {s.buckets.crypto + s.buckets.cash > 0 && s.change24h !== 0 ? (
            <Text style={styles.heroDim}>
              Crypto in the last 24 hours: {s.change24h >= 0 ? '+' : '-'}
              {money(Math.abs(s.change24h))}
            </Text>
          ) : null}
          <View style={{ alignSelf: 'stretch', marginTop: space.sm }}>
            {points.length >= 2 ? (
              <LineChart points={points} />
            ) : (
              <View style={styles.chartEmpty}>
                <Text style={styles.heroDim}>Your chart starts today and fills in each day you open the app.</Text>
              </View>
            )}
          </View>
          <View style={styles.ranges}>
            {RANGES.map((r) => (
              <Pressable
                key={r}
                testID={`range-${r}`}
                accessibilityRole="button"
                accessibilityState={{ selected: range === r }}
                onPress={() => {
                  haptic.select();
                  setRange(r);
                }}
                style={[styles.range, range === r && { backgroundColor: 'rgba(255,255,255,0.14)' }]}
              >
                <Text style={[styles.rangeText, range === r && { color: colors.onStrong }]}>{r}</Text>
              </Pressable>
            ))}
          </View>
        </FadeInUp>
      ) : null}

      {s.missing.length || error || s.liveStale ? (
        <Card style={styles.notice}>
          <Ionicons name={error ? 'cloud-offline-outline' : 'time-outline'} size={20} color={colors.sub} />
          <Text style={[type.sub, { flex: 1 }]}>
            {error
              ? `${error} Showing the last prices${s.livePricesAt ? ` from ${new Date(s.livePricesAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}.`
              : s.missing.length
                ? `Getting prices for ${s.missing.map((h) => h.symbol).join(', ')}…`
                : 'Crypto prices are a little old.'}
          </Text>
          <Pressable testID="refresh-prices" accessibilityRole="button" onPress={() => refresh(true)} style={styles.retry} disabled={loading}>
            <Text style={styles.retryText}>{loading ? 'Loading' : 'Refresh'}</Text>
          </Pressable>
        </Card>
      ) : null}

      {!empty && (s.plannedFromPay > 0 || s.costKnown > 0) ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {s.plannedFromPay > 0 ? (
            <Card style={styles.stat}>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{money(s.plannedFromPay)}</Text>
              <Text style={styles.statLabel} maxFontSizeMultiplier={1.3}>
                Set aside to invest over {s.paychecks} {s.paychecks === 1 ? 'paycheck' : 'paychecks'}
              </Text>
            </Card>
          ) : null}
          {s.costKnown > 0 ? (
            <Card style={styles.stat}>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{money(s.costKnown)}</Text>
              <Text style={styles.statLabel} maxFontSizeMultiplier={1.3}>What you paid, where you added it</Text>
            </Card>
          ) : null}
        </View>
      ) : null}

      {!empty ? (
        <Pressable
          testID="open-fire"
          accessibilityRole="button"
          accessibilityLabel="FIRE plan"
          onPress={() => router.push('/fire')}
          style={({ pressed }) => [styles.fire, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="flame" size={22} color={colors.onLime} />
          <View style={{ flex: 1 }}>
            <Text style={[type.body, { fontWeight: '800', color: colors.onLime }]}>
              {fire ? (fire.reached ? 'You have reached your FIRE number' : fire.fiAge !== null ? `Work optional at ${Math.floor(fire.fiAge)}` : 'Your FIRE plan') : 'When could work be optional?'}
            </Text>
            <Text style={[type.sub, { color: colors.onLime, opacity: 0.8 }]}>
              {fire ? `${Math.round(fire.pct * 100)}% of ${money(fire.target)}` : 'See your FIRE number and date'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.onLime} />
        </Pressable>
      ) : null}

      {s.total > 0 ? (
        <View style={{ gap: space.sm }}>
          <Label>What you own</Label>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
            <Ring
              size={108}
              stroke={16}
              track={colors.chip}
              total={s.total}
              segments={(Object.keys(s.buckets) as Bucket[]).filter((k) => s.buckets[k] > 0).map((k) => ({ value: s.buckets[k], color: BUCKET_COLOR[k] }))}
            >
              <Text style={[type.sub, { fontSize: 12 }]}>{(Object.keys(s.buckets) as Bucket[]).filter((k) => s.buckets[k] > 0).length} types</Text>
            </Ring>
            <View style={{ flex: 1, gap: 8 }}>
              {(Object.keys(s.buckets) as Bucket[])
                .filter((k) => s.buckets[k] > 0)
                .map((k) => (
                  <View key={k} style={styles.legend} testID={`bucket-${k}`}>
                    <View style={[styles.dot, { backgroundColor: BUCKET_COLOR[k] }]} />
                    <Text style={[type.body, { flex: 1, fontSize: 15 }]} numberOfLines={1}>{BUCKET_LABEL[k]}</Text>
                    <Text style={[type.body, { fontWeight: '700', fontSize: 15 }]}>{Math.round((s.buckets[k] / s.total) * 100)}%</Text>
                  </View>
                ))}
            </View>
          </Card>
        </View>
      ) : null}

      {GROUPS.map(({ kind, title }) => {
        const list = p.holdings.filter((h) => h.kind === kind);
        if (!list.length) return null;
        return (
          <View key={kind} style={{ gap: space.sm }}>
            <Label>{title}</Label>
            <Card style={{ paddingVertical: 4 }}>
              {list.map((h, i) => {
                const v = holdingValue(h, p.prices, vsCurrency(currency));
                const gain = v !== null && h.costCents ? v - h.costCents : null;
                const stale = h.kind !== 'crypto' && now - (h.priceAt ?? h.addedAt) > TYPED_STALE_MS;
                const price = h.coinId && p.prices[h.coinId]?.vs === vsCurrency(currency) ? p.prices[h.coinId] : undefined;
                const sub =
                  h.kind === 'crypto'
                    ? `${formatQuantity(h.quantity)} ${h.symbol}${price ? ` · ${fmtPrice(price.cents, currency)}` : ''}`
                    : h.kind === 'stock'
                      ? `${formatQuantity(h.quantity)} ${h.quantity === 1 ? 'share' : 'shares'} · ${fmtPrice(h.priceCents ?? 0, currency)}`
                      : `Updated ${shortDate(new Date(h.priceAt ?? h.addedAt))}`;
                return (
                  <Pressable
                    key={h.id}
                    testID={`holding-${h.symbol || h.name}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${h.name}, ${v === null ? 'price loading' : money(v)}`}
                    onPress={() => router.push({ pathname: '/holding', params: { id: h.id } })}
                    style={({ pressed }) => [styles.row, i < list.length - 1 && styles.border, pressed && { opacity: 0.7 }]}
                  >
                    <View style={[styles.badge, { backgroundColor: BUCKET_COLOR[bucketOf(h)] + '26' }]}>
                      {h.kind === 'account' ? (
                        <Ionicons name="briefcase-outline" size={20} color={colors.ink} />
                      ) : (
                        <Text style={[styles.badgeText, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit>
                          {h.symbol.slice(0, 4).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[type.body, { fontWeight: '700' }]} numberOfLines={1}>{h.name}</Text>
                      <Text style={[type.sub, { fontSize: 13 }, stale && { color: colors.coral }]} numberOfLines={1}>
                        {stale ? `Update ${h.kind === 'stock' ? 'price' : 'value'} · last ${shortDate(new Date(h.priceAt ?? h.addedAt))}` : sub}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.value}>{v === null ? '…' : money(v)}</Text>
                      {gain !== null && h.costCents ? (
                        <Text style={[styles.gain, { color: gain >= 0 ? colors.accent : colors.coral }]}>
                          {gain >= 0 ? '+' : '-'}
                          {((Math.abs(gain) / h.costCents) * 100).toFixed(1)}%
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          </View>
        );
      })}

      <Text style={styles.fine}>
        For tracking only, not investment advice. Crypto prices by CoinGecko, refreshed every few minutes while the app is open. Stock
        prices and account values are the ones you type.
      </Text>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.strong, borderRadius: radius.lg + 6, padding: space.lg, gap: 4 },
  heroLine: { fontSize: 15, fontWeight: '700' },
  heroDim: { color: colors.onStrong, opacity: 0.65, fontSize: 13 },
  chartEmpty: { height: 120, justifyContent: 'center' },
  ranges: { flexDirection: 'row', gap: 4, marginTop: space.sm },
  range: { flex: 1, minHeight: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  rangeText: { color: colors.onStrong, opacity: 0.75, fontSize: 13, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  retry: { minHeight: 44, paddingHorizontal: space.sm, justifyContent: 'center' },
  retryText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  stat: { flex: 1, gap: 2 },
  fire: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.lime, borderRadius: radius.lg, padding: space.md },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  statLabel: { ...type.sub, fontSize: 12 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  badge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  value: { fontSize: 16, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  gain: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  fine: { ...type.sub, fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
