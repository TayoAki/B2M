import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BagIcon, HeartIcon, IconButton } from '../../components/icons';
import { BackButton, Body, Button, Display, H2, Segmented, Small } from '../../components/ui';
import { askPermission, notificationsSupported, permission } from '../../lib/notifications';
import { QuoteLines, ShipToFields } from '../../components/fulfilment';
import { quoteFor } from '../../lib/charges';
import { cachedItem, formatPrice, loadCatalog, loadWatches, setWatch, startCheckout, type Catalog, type Item } from '../../lib/shop';
import { suitSize } from '../../lib/sizing';
import { useStore } from '../../lib/store';
import { c, radius, space } from '../../theme';

export default function Product() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { profile, installId, preferredStore, notify, setNotify, bag, addToBag, saved, toggleSaved } = useStore();
  const [added, setAdded] = useState(false);
  const [watching, setWatching] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    loadWatches(installId).then((w) => live && setWatching(w));
    return () => {
      live = false;
    };
  }, [installId]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [item, setItem] = useState<Item | null>(() => cachedItem(id));
  const size = profile.measurements ? suitSize(profile.measurements, profile.heightCm, profile.fit) : null;

  useEffect(() => {
    let live = true;
    loadCatalog().then((d) => {
      if (!live || !d) return;
      setCatalog(d);
      setItem(d.items.find((i) => i.id === id) ?? null);
    });
    return () => {
      live = false;
    };
  }, [id]);

  // Start on the customer's own size when it is in stock, else the first one that is.
  const initial = useMemo(() => {
    if (!item) return null;
    const mine = size && item.variations.find((v) => v.jacketSize === size.jacketChest && v.available);
    return (mine || item.variations.find((v) => v.available) || item.variations[0]).id;
  }, [item, size]);
  const [picked, setPicked] = useState<string | null>(null);
  const variation = item?.variations.find((v) => v.id === (picked ?? initial)) ?? null;

  const [how, setHow] = useState<'pickup' | 'delivery'>('pickup');
  const stores = useMemo(() => {
    if (!item || !variation || !catalog) return [];
    return catalog.locations.filter((l) => item.soldAt.includes(l.id) && (!variation.tracked || (variation.stock[l.id] ?? 0) > 0));
  }, [item, variation, catalog]);
  const [store, setStore] = useState<string | null>(null);
  const [shipTo, setShipTo] = useState({ state: '', zip: '' });
  const storeId = stores.find((l) => l.id === store)?.id ?? stores.find((l) => l.id === preferredStore)?.id ?? stores[0]?.id ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!item) {
    return (
      <View style={[s.root, s.center, { paddingTop: insets.top }]}>
        {catalog ? <Body>This item is no longer available.</Body> : <ActivityIndicator color={c.ink} />}
      </View>
    );
  }

  const storeName = catalog?.locations.find((l) => l.id === storeId)?.name ?? '';
  const q = variation ? quoteFor(variation.price, how === 'pickup' ? (storeId ? { type: 'pickup', store: storeName } : null) : { type: 'ship', ...shipTo }) : null;
  const canBuy = !!variation?.available && (how === 'delivery' || !!storeId) && !q?.problem;
  const isWatching = !!variation && watching.includes(variation.id);
  const toggleWatch = async () => {
    if (!variation) return;
    setError(null);
    if (!isWatching) {
      // The alert comes as a notification, so make sure they are allowed.
      if (!notificationsSupported) return setError('Stock alerts arrive as notifications in the iPhone and Android app.');
      if ((await permission()) !== 'granted' && !(await askPermission())) return setError('Turn on notifications for this app to get stock alerts.');
      if (!notify.orders) setNotify({ ...notify, orders: true });
    }
    if (await setWatch(installId, variation.id, !isWatching)) {
      setWatching((w) => (isWatching ? w.filter((x) => x !== variation.id) : [...w, variation.id]));
    } else setError('That did not save. Check your connection and try again.');
  };
  const buy = async () => {
    if (!variation) return;
    setBusy(true);
    setError(null);
    const r = await startCheckout({ installId, variationId: variation.id, locationId: how === 'pickup' ? storeId ?? undefined : undefined, delivery: how === 'delivery', shipTo: how === 'delivery' ? shipTo : undefined });
    setBusy(false);
    if (!r.ok) {
      if (r.reason === 'need_state') return setError('Enter the state to ship to.');
      setError(r.reason === 'failed' ? 'Checkout could not start. Check your connection and try again.' : 'That just sold out. Pick another size or store.');
      if (r.reason !== 'failed') loadCatalog(true).then((d) => d && (setCatalog(d), setItem(d.items.find((i) => i.id === id) ?? null)));
      return;
    }
    await WebBrowser.openBrowserAsync(r.url).catch(() => {});
    router.push('/orders');
  };

  const stockLine = (() => {
    if (!variation) return '';
    if (!variation.tracked) return 'Available to order.';
    const where = catalog?.locations.filter((l) => (variation.stock[l.id] ?? 0) > 0).map((l) => `${l.name} (${variation.stock[l.id]})`) ?? [];
    return where.length ? `In stock: ${where.join(', ')}` : 'Sold out in this size.';
  })();

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={[s.top, { top: insets.top + 4 }]}>
        <View style={s.backBg}>
          <BackButton />
        </View>
      </View>
      <View style={[s.topRight, { top: insets.top + 4 }]}>
        <View style={s.backBg}>
          <IconButton label={saved.includes(item.id) ? 'Saved. Tap to remove' : 'Save for later'} onPress={() => toggleSaved(item.id)}>
            <HeartIcon filled={saved.includes(item.id)} color={saved.includes(item.id) ? c.chalk : c.ink} />
          </IconButton>
        </View>
        <View style={s.backBg}>
          <IconButton label="Bag" href="/bag" count={bag.reduce((a, l) => a + l.quantity, 0)}>
            <BagIcon />
          </IconButton>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {(item.images.length ? item.images : ['']).map((uri, i) => (
            <View key={i} style={[s.photo, { width, height: Math.min(width * 1.2, 560) }]}>
              {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" accessibilityLabel={`${item.name} photo ${i + 1}`} /> : null}
            </View>
          ))}
        </ScrollView>
        <View style={s.body}>
          <Small>{item.category}</Small>
          <Display style={{ fontSize: 30, lineHeight: 36, marginTop: 4 }}>{item.name}</Display>
          <Text style={s.price}>{variation ? formatPrice(variation.price) : ''}</Text>

          {item.variations.length > 1 && (
            <>
              <H2 style={s.section}>Size</H2>
              <View style={s.sizes}>
                {item.variations.map((v) => {
                  const on = v.id === variation?.id;
                  const yours = size && v.jacketSize === size.jacketChest;
                  return (
                    <Pressable
                      key={v.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on, disabled: !v.available }}
                      accessibilityLabel={`${v.name}${yours ? ', your size' : ''}${v.available ? '' : ', sold out'}`}
                      onPress={() => (setPicked(v.id), setError(null))}
                      style={[s.size, on && s.sizeOn, !v.available && s.sizeOut]}>
                      <Text style={[s.sizeText, on && { color: c.night }, !v.available && { textDecorationLine: 'line-through' }]}>{v.name}</Text>
                      {yours ? <Text style={[s.yours, on && { color: c.gold }]}>Your size</Text> : null}
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          <Small style={{ marginTop: space.sm, fontSize: 14 }}>{stockLine}</Small>

          {variation?.available && (
            <>
              <H2 style={s.section}>How to get it</H2>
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
                  <Small style={{ marginTop: space.sm }}>No store has this size for pickup. Choose delivery instead.</Small>
                )
              ) : (
                <>
                  <ShipToFields value={shipTo} onChange={setShipTo} />
                  <Small style={{ marginTop: space.sm }}>You&apos;ll enter the full address at checkout.</Small>
                </>
              )}
              {q ? <QuoteLines quote={q} itemsLabel={variation ? `${item.name} (${variation.name})` : 'Item'} /> : null}
            </>
          )}

          {item.description ? (
            <>
              <H2 style={s.section}>Details</H2>
              <Body style={{ fontSize: 15, lineHeight: 22 }}>{item.description}</Body>
            </>
          ) : null}
        </View>
      </ScrollView>
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        {error ? <Small style={{ color: c.warn, textAlign: 'center' }}>{error}</Small> : null}
        {variation && !variation.available ? (
          <>
            <Button kind={isWatching ? 'secondary' : 'primary'} label={isWatching ? `We'll tell you when ${variation.name} is back ✓` : `Tell me when ${variation.name} is back`} onPress={toggleWatch} />
            <Small style={{ textAlign: 'center' }}>{isWatching ? 'Tap again to stop the alert.' : 'Sold out in this size. We send one notification when it returns.'}</Small>
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                kind="secondary"
                label={added ? 'Added ✓' : 'Add to bag'}
                style={{ flex: 1 }}
                disabled={!variation?.available}
                onPress={() => {
                  if (!variation) return;
                  addToBag({ variationId: variation.id, itemId: item.id });
                  setAdded(true);
                  setTimeout(() => setAdded(false), 1800);
                }}
              />
              <Button label={busy ? 'Opening…' : variation ? `Buy · ${formatPrice(q && !q.problem ? q.total : variation.price)}` : 'Buy'} onPress={buy} disabled={!canBuy || busy} style={{ flex: 1.3 }} />
            </View>
            {added ? (
              <Small style={{ textAlign: 'center' }} onPress={() => router.push('/bag')}>
                In your bag. <Small style={{ color: c.chalk, fontWeight: '700' }}>View bag ›</Small>
              </Small>
            ) : (
              <Small style={{ textAlign: 'center' }}>You pay securely on Square&apos;s checkout page.</Small>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', zIndex: 2, left: space.sm, top: 0 },
  topRight: { position: 'absolute', zIndex: 2, right: space.sm, top: 0, flexDirection: 'row', gap: 8 },
  backBg: { backgroundColor: 'rgba(244,240,232,0.85)', borderRadius: 22 },
  photo: { backgroundColor: c.stage },
  body: { paddingHorizontal: space.lg, paddingTop: space.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  price: { fontSize: 20, fontWeight: '600', color: c.ink, marginTop: 6 },
  section: { marginTop: space.lg, marginBottom: space.sm },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  size: { minHeight: 44, minWidth: 64, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  sizeOn: { backgroundColor: c.gold, borderColor: c.gold },
  sizeOut: { opacity: 0.45 },
  sizeText: { fontSize: 14, fontWeight: '600', color: c.ink },
  yours: { fontSize: 11, fontWeight: '700', color: c.chalk, marginTop: 2 },
  store: { borderWidth: 1, borderColor: c.line, backgroundColor: c.card, borderRadius: radius.sm, padding: 12 },
  storeOn: { borderColor: c.ink, borderWidth: 2 },
  storeName: { fontSize: 15, fontWeight: '600', color: c.ink },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: c.paper, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
