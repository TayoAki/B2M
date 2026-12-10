import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Body, Button, Display, H2, Segmented, Small } from '../components/ui';
import { QuoteLines, ShipToFields } from '../components/fulfilment';
import { quoteFor } from '../lib/charges';
import { formatPrice, loadCatalog, startCheckout, type Catalog } from '../lib/shop';
import { useStore } from '../lib/store';
import { c, radius, space } from '../theme';

export default function Bag() {
  const insets = useSafeAreaInsets();
  const { bag, setBagQuantity, clearBag, installId, preferredStore } = useStore();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [how, setHow] = useState<'pickup' | 'delivery'>('pickup');
  const [store, setStore] = useState<string | null>(null);
  const [shipTo, setShipTo] = useState({ state: '', zip: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [short, setShort] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    loadCatalog().then((d) => {
      if (!live) return;
      setCatalog(d);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, []);

  // Each line with what the shop knows about it now.
  const lines = useMemo(
    () =>
      bag.map((l) => {
        const item = catalog?.items.find((i) => i.id === l.itemId) ?? null;
        const v = item?.variations.find((x) => x.id === l.variationId) ?? null;
        return { ...l, item, v };
      }),
    [bag, catalog],
  );
  const known = lines.filter((l) => l.item && l.v);
  const gone = lines.filter((l) => catalog && (!l.item || !l.v));
  const total = known.reduce((a, l) => a + l.v!.price * l.quantity, 0);

  // Stores that sell everything in the bag and have it in stock.
  const stores =
    catalog && known.length
      ? catalog.locations.filter((loc) => known.every((l) => l.item!.soldAt.includes(loc.id) && (!l.v!.tracked || (l.v!.stock[loc.id] ?? 0) >= l.quantity)))
      : [];
  const storeId = stores.find((x) => x.id === store)?.id ?? stores.find((x) => x.id === preferredStore)?.id ?? stores[0]?.id ?? null;
  const anywhere = known.every((l) => !l.v!.tracked || Object.values(l.v!.stock).reduce((a, b) => a + b, 0) >= l.quantity);
  const storeName = catalog?.locations.find((l) => l.id === storeId)?.name ?? '';
  const q = quoteFor(total, how === 'pickup' ? (storeId ? { type: 'pickup', store: storeName } : null) : { type: 'ship', ...shipTo });
  const canPay = known.length > 0 && !gone.length && (how === 'pickup' ? !!storeId : anywhere) && !q.problem;

  const pay = async () => {
    setBusy(true);
    setError(null);
    setShort([]);
    const r = await startCheckout({
      installId,
      lines: known.map((l) => ({ variationId: l.variationId, quantity: l.quantity })),
      locationId: how === 'pickup' ? storeId ?? undefined : undefined,
      delivery: how === 'delivery',
      shipTo: how === 'delivery' ? shipTo : undefined,
    });
    setBusy(false);
    if (!r.ok) {
      if (r.reason === 'failed') return setError('Checkout could not start. Check your connection and try again.');
      if (r.reason === 'need_state') return setError('Enter the state to ship to.');
      if (r.reason === 'split') return setError('No single store can send all of these together. Pick up in store, or check out the pieces separately.');
      setShort(r.variationIds ?? []);
      setError('Something in your bag just sold out at that store. Change the quantity or choose another store.');
      loadCatalog(true).then((d) => d && setCatalog(d));
      return;
    }
    clearBag();
    await WebBrowser.openBrowserAsync(r.url).catch(() => {});
    router.replace('/orders');
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.top}>
        <BackButton />
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Display>Your bag</Display>
        {!loaded ? (
          <ActivityIndicator color={c.ink} style={{ marginTop: space.xl }} />
        ) : !bag.length ? (
          <View style={{ marginTop: space.md, gap: space.md }}>
            <Body>Your bag is empty. Add a suit, then the shirt, tie and shoes to go with it, and pay once.</Body>
            <Button label="Browse the shop" onPress={() => router.replace('/(tabs)/shop')} />
          </View>
        ) : (
          <>
            {lines.map((l) => (
              <View key={l.variationId} style={[s.line, short.includes(l.variationId) && { borderColor: c.warn }]}>
                <Pressable style={s.thumb} onPress={() => l.item && router.push({ pathname: '/product/[id]', params: { id: l.item.id } })} accessibilityLabel={l.item?.name ?? 'Item'}>
                  {l.item?.images[0] ? <Image source={{ uri: l.item.images[0] }} style={s.img} /> : null}
                </Pressable>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.name} numberOfLines={2}>{l.item?.name ?? 'No longer available'}</Text>
                  {l.v ? <Small>{l.v.name} · {formatPrice(l.v.price)}</Small> : <Small>Remove this to check out.</Small>}
                  <View style={s.qtyRow}>
                    {l.v ? (
                      <View style={s.qty}>
                        <Pressable accessibilityRole="button" accessibilityLabel="One fewer" onPress={() => setBagQuantity(l.variationId, l.quantity - 1)} style={s.qtyBtn}>
                          <Text style={s.qtyText}>−</Text>
                        </Pressable>
                        <Text style={s.qtyNum} accessibilityLabel={`Quantity ${l.quantity}`}>{l.quantity}</Text>
                        <Pressable accessibilityRole="button" accessibilityLabel="One more" disabled={l.quantity >= 3} onPress={() => setBagQuantity(l.variationId, l.quantity + 1)} style={[s.qtyBtn, l.quantity >= 3 && { opacity: 0.3 }]}>
                          <Text style={s.qtyText}>+</Text>
                        </Pressable>
                      </View>
                    ) : null}
                    <Pressable accessibilityRole="button" onPress={() => setBagQuantity(l.variationId, 0)} hitSlop={8}>
                      <Text style={s.remove}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ))}


            <H2 style={{ marginTop: space.lg, marginBottom: space.sm }}>How to get it</H2>
            <Segmented
              value={how}
              onChange={setHow}
              options={[
                { value: 'pickup', label: 'Pick up in store' },
                { value: 'delivery', label: 'Deliver to me' },
              ]}
            />
            {how === 'pickup' ? (
              stores.length ? (
                <View style={{ marginTop: space.sm, gap: 8 }}>
                  {stores.map((l) => {
                    const on = l.id === storeId;
                    return (
                      <Pressable key={l.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setStore(l.id)} style={[s.store, on && s.storeOn]}>
                        <Text style={s.storeName}>{l.name}</Text>
                        {l.address ? <Small>{l.address}</Small> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Small style={{ marginTop: space.sm }}>No one store has everything in your bag. Choose delivery, or check out the pieces separately.</Small>
              )
            ) : (
              anywhere ? (
                <>
                  <ShipToFields value={shipTo} onChange={setShipTo} />
                  <Small style={{ marginTop: space.sm }}>You&apos;ll enter the full address at checkout.</Small>
                </>
              ) : (
                <Small style={{ marginTop: space.sm }}>Something in your bag is sold out everywhere. Lower the quantity or remove it.</Small>
              )
            )}
            <QuoteLines quote={q} />
          </>
        )}
      </ScrollView>
      {bag.length > 0 && loaded ? (
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          {error ? <Small style={{ color: c.warn, textAlign: 'center' }}>{error}</Small> : null}
          <Button label={busy ? 'Opening checkout…' : `Check out · ${formatPrice(q.problem ? total : q.total)}`} onPress={pay} disabled={!canPay || busy} />
          <Small style={{ textAlign: 'center' }}>You pay securely on Square&apos;s checkout page.</Small>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  top: { height: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  line: { flexDirection: 'row', gap: space.md, backgroundColor: c.card, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: c.line },
  thumb: { width: 72, height: 96, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: c.stage },
  img: { width: '100%', height: '100%' },
  name: { fontSize: 16, fontWeight: '600', color: c.ink },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  qty: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: c.line, borderRadius: radius.pill },
  qtyBtn: { width: 40, height: 36, alignItems: 'center', justifyContent: 'center' },
  qtyText: { fontSize: 20, color: c.ink },
  qtyNum: { minWidth: 20, textAlign: 'center', fontSize: 15, fontWeight: '700', color: c.ink },
  remove: { fontSize: 14, fontWeight: '600', color: c.chalk },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.sm },
  totalLabel: { fontSize: 17, fontWeight: '600', color: c.ink },
  total: { fontSize: 22, fontWeight: '700', color: c.ink },
  store: { borderWidth: 1, borderColor: c.line, backgroundColor: c.card, borderRadius: radius.sm, padding: 12 },
  storeOn: { borderColor: c.ink, borderWidth: 2 },
  storeName: { fontSize: 15, fontWeight: '600', color: c.ink },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: c.paper, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
