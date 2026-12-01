import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BagIcon, HeartIcon, IconButton } from '../../components/icons';
import { Body, Button, Display, Eyebrow, Small } from '../../components/ui';
import { formatPrice, inSize, loadCatalog, priceFrom, type Catalog, type Item } from '../../lib/shop';
import { suitSize } from '../../lib/sizing';
import { useStore } from '../../lib/store';
import { c, radius, space } from '../../theme';

export default function Shop() {
  const insets = useSafeAreaInsets();
  const { profile, bag, saved } = useStore();
  const bagCount = bag.reduce((a, l) => a + l.quantity, 0);
  const [data, setData] = useState<Catalog | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [mySize, setMySize] = useState(false);
  const size = profile.measurements ? suitSize(profile.measurements, profile.heightCm, profile.fit) : null;

  const load = useCallback(async (force = false) => {
    const d = await loadCatalog(force);
    setData(d);
    setState(d ? 'ready' : 'error');
  }, []);

  useEffect(() => {
    let live = true;
    loadCatalog().then((d) => {
      if (!live) return;
      setData(d);
      setState(d ? 'ready' : 'error');
    });
    return () => {
      live = false;
    };
  }, []);

  const items = useMemo(() => {
    let list = data?.items ?? [];
    if (category) list = list.filter((i) => i.category === category);
    if (mySize && size) list = list.filter((i) => inSize(i, size.jacketChest).some((v) => v.available));
    // Suits first (the server orders the categories), in-stock before sold out.
    const rank = new Map((data?.categories ?? []).map((cat, i) => [cat.name, i]));
    return [...list].sort(
      (a, b) => Number(b.available) - Number(a.available) || (rank.get(a.category) ?? 99) - (rank.get(b.category) ?? 99),
    );
  }, [data, category, mySize, size]);

  const header = (
    <View>
      <View style={s.headRow}>
        <Eyebrow>Shop</Eyebrow>
        <View style={{ flexDirection: 'row', marginRight: -10 }}>
          <IconButton label="Saved" href="/saved" count={saved.length || undefined}>
            <HeartIcon />
          </IconButton>
          <IconButton label="Bag" href="/bag" count={bagCount || undefined}>
            <BagIcon />
          </IconButton>
        </View>
      </View>
      <Display style={{ marginTop: 0 }}>The collection</Display>
      <Body style={{ marginTop: space.xs }}>Live stock from our {data?.locations.map((l) => l.name.replace(/ [A-Z]{2}$/, '')).join(', ') || ''} stores.</Body>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips} contentContainerStyle={{ gap: 8, paddingRight: space.lg }}>
        {size && (
          <Chip label={`In my size · ${size.jacketLabel}`} on={mySize} onPress={() => setMySize((v) => !v)} gold />
        )}
        <Chip label="All" on={!category} onPress={() => setCategory(null)} />
        {data?.categories.map((cat) => (
          <Chip key={cat.name} label={cat.name} on={category === cat.name} onPress={() => setCategory(category === cat.name ? null : cat.name)} />
        ))}
      </ScrollView>
      {mySize && size && items.length === 0 && (
        <Small style={{ marginBottom: space.md }}>
          Nothing in {size.jacketLabel} is in stock in this category right now. Bespoke pieces are made to your measurements; ask any store.
        </Small>
      )}
    </View>
  );

  if (state !== 'ready') {
    return (
      <View style={[s.root, s.center, { paddingTop: insets.top }]}>
        {state === 'loading' ? (
          <ActivityIndicator color={c.ink} />
        ) : (
          <View style={{ alignItems: 'center', gap: space.md, paddingHorizontal: space.lg }}>
            <Display style={{ textAlign: 'center' }}>The shop isn&apos;t available right now</Display>
            <Body style={{ textAlign: 'center' }}>Check your connection and try again.</Body>
            <Button label="Try again" onPress={() => (setState('loading'), load(true))} style={{ alignSelf: 'stretch' }} />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space.sm }}
        contentContainerStyle={s.list}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await load(true), setRefreshing(false))} />}
        renderItem={({ item }) => <Card item={item} jacket={size?.jacketChest ?? null} />}
      />
    </View>
  );
}

function Chip({ label, on, onPress, gold }: { label: string; on: boolean; onPress: () => void; gold?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[s.chip, on && (gold ? s.chipGold : s.chipOn)]}>
      <Text style={[s.chipText, on && !gold && { color: c.night }]}>{label}</Text>
    </Pressable>
  );
}

function Card({ item, jacket }: { item: Item; jacket: number | null }) {
  const sized = inSize(item, jacket).some((v) => v.available);
  const several = new Set(item.variations.map((v) => v.price)).size > 1;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${several ? 'from ' : ''}${formatPrice(priceFrom(item))}`}
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })}
      style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
      <View style={s.photo}>
        {item.images[0] ? <Image source={{ uri: item.images[0] }} style={s.img} resizeMode="cover" /> : null}
        {sized ? (
          <View style={[s.badge, { backgroundColor: c.gold }]}>
            <Text style={s.badgeText}>In your size</Text>
          </View>
        ) : !item.available ? (
          <View style={[s.badge, { backgroundColor: 'rgba(11,11,12,0.7)' }]}>
            <Text style={[s.badgeText, { color: c.night }]}>Sold out</Text>
          </View>
        ) : null}
      </View>
      <Text style={s.name} numberOfLines={2}>{item.name}</Text>
      <Text style={s.price}>{several ? 'From ' : ''}{formatPrice(priceFrom(item))}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -8 },
  root: { flex: 1, backgroundColor: c.paper },
  center: { alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xl, gap: space.md, width: '100%', maxWidth: 760, alignSelf: 'center' },
  chips: { marginTop: space.md, marginBottom: space.md, marginRight: -space.lg },
  chip: { minHeight: 38, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, justifyContent: 'center' },
  chipOn: { backgroundColor: c.gold, borderColor: c.gold },
  chipGold: { backgroundColor: c.gold, borderColor: c.gold },
  chipText: { fontSize: 14, fontWeight: '600', color: c.ink },
  card: { flex: 1, maxWidth: '50%' },
  photo: { aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.stage },
  img: { width: '100%', height: '100%' },
  badge: { position: 'absolute', left: 8, top: 8, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '700', color: c.ink },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.ink, marginTop: 8 },
  price: { fontSize: 14, color: c.body, marginTop: 2 },
});
