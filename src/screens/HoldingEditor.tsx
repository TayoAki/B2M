import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Chips } from '../components/bits';
import { closeRoute, RouteSheet, useDirty } from '../components/RouteSheet';
import { Button, Card, Confirm, Field, Label } from '../components/ui';
import { centsToInput, fmt, parseCents, uid } from '../lib/budget';
import { CoinMatch, fetchPrices, searchCoins } from '../lib/crypto';
import { haptic } from '../lib/haptics';
import { fmtPrice, formatQuantity, parseQuantity, POPULAR_COINS, STABLECOINS, vsCurrency, withPrices } from '../lib/portfolio';
import type { Holding, HoldingKind } from '../lib/portfolioData';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

const KINDS: { id: HoldingKind; label: string }[] = [
  { id: 'crypto', label: 'Crypto' },
  { id: 'stock', label: 'Stock or fund' },
  { id: 'account', label: '401(k), IRA or account' },
];

type Coin = { id: string; symbol: string; name: string };

export function HoldingEditor() {
  const { id, kind: kindParam } = useLocalSearchParams<{ id?: string; kind?: HoldingKind }>();
  const { state, updatePortfolio } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const existing = state.portfolio.holdings.find((h) => h.id === id) ?? null;

  const [kind, setKind] = useState<HoldingKind>(existing?.kind ?? kindParam ?? 'crypto');
  const [coin, setCoin] = useState<Coin | null>(existing?.coinId ? { id: existing.coinId, symbol: existing.symbol, name: existing.name } : null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CoinMatch[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [symbol, setSymbol] = useState(existing?.kind === 'stock' ? existing.symbol : '');
  const [name, setName] = useState(existing && existing.kind !== 'crypto' ? existing.name : '');
  const [qty, setQty] = useState(existing && existing.kind !== 'account' ? formatQuantity(existing.quantity).replace(/,/g, '') : '');
  const [price, setPrice] = useState(existing?.priceCents ? centsToInput(existing.priceCents) : '');
  const [value, setValue] = useState(existing?.valueCents ? centsToInput(existing.valueCents) : '');
  const [cost, setCost] = useState(existing?.costCents ? centsToInput(existing.costCents) : '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = useDirty([kind, coin?.id, symbol, name, qty, price, value, cost]);

  // Search as you type, after a short pause.
  useEffect(() => {
    if (kind !== 'crypto' || coin) return;
    const q = query.trim();
    const t = setTimeout(async () => {
      if (q.length < 2) {
        setResults(null);
        setSearchError(null);
        return;
      }
      setSearching(true);
      try {
        setResults(await searchCoins(q));
        setSearchError(null);
      } catch (e) {
        setSearchError(e instanceof Error ? e.message : 'Search is not available right now.');
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [query, kind, coin]);

  // Fetch the picked coin's price so the value shows before saving.
  const vs = vsCurrency(currency);
  const stored = coin ? state.portfolio.prices[coin.id] : undefined;
  const live = stored && stored.vs === vs ? stored : undefined;
  useEffect(() => {
    if (!coin || live) return;
    fetchPrices([coin.id], vs)
      .then((p) => updatePortfolio((x) => withPrices(x, p)))
      .catch(() => {});
  }, [coin, live, vs, updatePortfolio]);

  const quantity = parseQuantity(qty);
  const priceCents = parseCents(price);
  const valueCents = parseCents(value);
  const costCents = parseCents(cost);
  const preview =
    kind === 'crypto' ? (live ? Math.round(quantity * live.cents) : null) : kind === 'stock' ? Math.round(quantity * priceCents) : valueCents;
  const valid =
    kind === 'crypto' ? !!coin && quantity > 0 : kind === 'stock' ? symbol.trim().length > 0 && quantity > 0 && priceCents > 0 : name.trim().length > 0 && valueCents > 0;

  const save = () => {
    if (!valid) return;
    const now = new Date().getTime();
    const typedChanged =
      !existing || (kind === 'stock' && priceCents !== existing.priceCents) || (kind === 'account' && valueCents !== existing.valueCents);
    const h: Holding = {
      id: existing?.id ?? uid(),
      kind,
      addedAt: existing?.addedAt ?? now,
      costCents: costCents > 0 ? costCents : undefined,
      ...(kind === 'crypto'
        ? { name: coin!.name, symbol: coin!.symbol, coinId: coin!.id, quantity }
        : kind === 'stock'
          ? { name: name.trim() || symbol.trim().toUpperCase(), symbol: symbol.trim().toUpperCase(), quantity, priceCents, priceAt: typedChanged ? now : existing?.priceAt }
          : { name: name.trim(), symbol: '', quantity: 1, valueCents, priceAt: typedChanged ? now : existing?.priceAt }),
    };
    updatePortfolio((p) => ({ ...p, holdings: existing ? p.holdings.map((x) => (x.id === h.id ? h : x)) : [...p.holdings, h] }));
    haptic.success();
    closeRoute();
  };

  const pickList: Coin[] = results ?? POPULAR_COINS;

  return (
    <RouteSheet
      dirty={dirty}
      title={existing ? existing.name : 'Add an investment'}
      right={
        existing ? (
          <Pressable testID="delete-holding" accessibilityRole="button" accessibilityLabel="Remove" onPress={() => setConfirmDelete(true)}>
            <Ionicons name="trash-outline" size={22} color={colors.coral} />
          </Pressable>
        ) : null
      }
      footer={<Button testID="save-holding" title={existing ? 'Save' : 'Add'} disabled={!valid} onPress={save} />}
    >
      {!existing ? <Chips options={KINDS} value={kind} onChange={(k) => setKind(k)} testPrefix="kind" /> : null}

      {kind === 'crypto' ? (
        coin ? (
          <>
            <Card style={styles.picked}>
              <View style={styles.coinBadge}>
                <Text style={styles.coinBadgeText} numberOfLines={1} adjustsFontSizeToFit>{coin.symbol.slice(0, 5)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>{coin.name}</Text>
                <Text style={type.sub}>{live ? `${fmtPrice(live.cents, currency)} now` : 'Getting the price…'}</Text>
              </View>
              {!existing ? (
                <Pressable testID="change-coin" accessibilityRole="button" onPress={() => setCoin(null)} style={styles.link}>
                  <Text style={styles.linkText}>Change</Text>
                </Pressable>
              ) : null}
            </Card>
            <Field
              testID="qty"
              label={`How much ${coin.symbol} do you hold?`}
              value={qty}
              onChangeText={setQty}
              keyboardType="decimal-pad"
              placeholder="0.05"
              autoFocus={!existing}
            />
            {STABLECOINS.has(coin.id) ? <Text style={styles.help}>Stablecoins track a currency, so they count as cash in your mix.</Text> : null}
          </>
        ) : (
          <>
            <Field testID="coin-search" label="Find a coin" value={query} onChangeText={setQuery} placeholder="Bitcoin, ETH, Solana…" autoCorrect={false} autoCapitalize="none" autoFocus />
            <View style={{ gap: space.xs }}>
              <Label>{results ? 'Matches' : 'Popular'}</Label>
              <Card style={{ paddingVertical: 4 }}>
                {searching ? <ActivityIndicator style={{ paddingVertical: space.md }} color={colors.sub} /> : null}
                {searchError ? <Text style={[type.sub, { paddingVertical: space.md }]}>{searchError}</Text> : null}
                {results && !results.length && !searching ? <Text style={[type.sub, { paddingVertical: space.md }]}>No coins match that.</Text> : null}
                {!searching &&
                  pickList.map((c, i) => (
                    <Pressable
                      key={c.id}
                      testID={`coin-${c.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${c.name}, ${c.symbol}`}
                      onPress={() => {
                        haptic.select();
                        setCoin({ id: c.id, symbol: c.symbol.toUpperCase(), name: c.name });
                      }}
                      style={({ pressed }) => [styles.coinRow, i < pickList.length - 1 && styles.border, pressed && { opacity: 0.6 }]}
                    >
                      <View style={styles.coinBadge}>
                        <Text style={styles.coinBadgeText} numberOfLines={1} adjustsFontSizeToFit>{c.symbol.toUpperCase().slice(0, 5)}</Text>
                      </View>
                      <Text style={[type.body, { flex: 1, fontWeight: '600' }]} numberOfLines={1}>{c.name}</Text>
                      <Text style={type.sub}>{c.symbol.toUpperCase()}</Text>
                    </Pressable>
                  ))}
              </Card>
            </View>
          </>
        )
      ) : kind === 'stock' ? (
        <>
          <Field testID="stock-symbol" label="Ticker" value={symbol} onChangeText={(t) => setSymbol(t.toUpperCase())} placeholder="VOO" autoCapitalize="characters" autoCorrect={false} maxLength={12} />
          <Field testID="stock-name" label="Name (optional)" value={name} onChangeText={setName} placeholder="Vanguard S&P 500 ETF" maxLength={40} />
          <Field testID="qty" label="Shares" value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="10" />
          <Field testID="stock-price" label="Price per share today" prefix={currency} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" />
          <Text style={styles.help}>Look it up in your brokerage app. Update it here whenever you like; Leftover reminds you after a month.</Text>
        </>
      ) : (
        <>
          <Field testID="account-name" label="Account" value={name} onChangeText={setName} placeholder="401(k) at work" maxLength={40} />
          <Field testID="account-value" label="Worth today" prefix={currency} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder="0" />
        </>
      )}

      {kind !== 'crypto' || coin ? (
        <Field
          testID="cost"
          label={kind === 'account' ? 'Total you have put in (optional)' : 'What you paid in total (optional)'}
          prefix={currency}
          value={cost}
          onChangeText={setCost}
          keyboardType="decimal-pad"
          placeholder="0"
        />
      ) : null}

      {preview !== null && preview > 0 ? (
        <Card testID="holding-preview" style={styles.preview}>
          <Text style={type.sub}>Worth now</Text>
          <Text style={styles.previewValue}>{money(preview)}</Text>
          {costCents > 0 ? (
            <Text style={[type.sub, { color: preview >= costCents ? colors.accent : colors.coral, fontWeight: '700' }]}>
              {preview >= costCents ? '+' : '-'}
              {money(Math.abs(preview - costCents))} on what you paid
            </Text>
          ) : null}
        </Card>
      ) : null}

      <Confirm
        visible={confirmDelete}
        title={`Remove ${existing?.name ?? 'this'}?`}
        message="It comes off your investing total. Your chart history stays."
        confirmLabel="Remove"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          updatePortfolio((p) => ({ ...p, holdings: p.holdings.filter((x) => x.id !== existing!.id) }));
          closeRoute();
        }}
      />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  picked: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  coinBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.flameSoft, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  coinBadgeText: { fontSize: 12, fontWeight: '800', color: colors.ink },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: 6 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.xs },
  linkText: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  help: { ...type.sub, fontSize: 13, lineHeight: 18 },
  preview: { gap: 2, alignItems: 'center' },
  previewValue: { fontSize: 28, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
});
