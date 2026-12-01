import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeartIcon } from '../components/icons';
import { BackButton, Body, Button, Display, Small } from '../components/ui';
import { formatPrice, inSize, loadCatalog, priceFrom, type Catalog } from '../lib/shop';
import { suitSize } from '../lib/sizing';
import { useStore } from '../lib/store';
import { c, radius, space } from '../theme';

export default function Saved() {
  const insets = useSafeAreaInsets();
  const { saved, toggleSaved, profile } = useStore();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loaded, setLoaded] = useState(false);
  const jacket = profile.measurements ? suitSize(profile.measurements, profile.heightCm, profile.fit).jacketChest : null;

  useEffect(() => {
    let live = true;
    loadCatalog().then((d) => live && (setCatalog(d), setLoaded(true)));
    return () => {
      live = false;
    };
  }, []);

  const items = saved.map((id) => catalog?.items.find((i) => i.id === id)).filter((i) => !!i);
  const missing = loaded && catalog ? saved.length - items.length : 0;

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.top}>
        <BackButton />
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Display>Saved</Display>
        <Small style={{ marginTop: 4 }}>Pieces you saved, with today&apos;s stock.</Small>
        {!loaded ? (
          <ActivityIndicator color={c.ink} style={{ marginTop: space.xl }} />
        ) : !saved.length ? (
          <View style={{ marginTop: space.md, gap: space.md }}>
            <Body>Tap the heart on anything in the shop to keep it here.</Body>
            <Button label="Browse the shop" onPress={() => router.replace('/(tabs)/shop')} />
          </View>
        ) : (
          <View style={s.grid}>
            {items.map((item) => {
              const mine = inSize(item, jacket).some((v) => v.available);
              return (
                <Pressable key={item.id} style={s.card} accessibilityRole="button" accessibilityLabel={item.name} onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })}>
                  <View style={s.photo}>
                    {item.images[0] ? <Image source={{ uri: item.images[0] }} style={s.img} resizeMode="cover" /> : null}
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name} from saved`} hitSlop={6} onPress={() => toggleSaved(item.id)} style={s.heart}>
                      <HeartIcon filled color={c.chalk} size={20} />
                    </Pressable>
                    {!item.available ? (
                      <View style={[s.badge, { backgroundColor: 'rgba(11,11,12,0.7)' }]}>
                        <Text style={[s.badgeText, { color: c.night }]}>Sold out</Text>
                      </View>
                    ) : mine ? (
                      <View style={[s.badge, { backgroundColor: c.gold }]}>
                        <Text style={s.badgeText}>In your size</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.name} numberOfLines={2}>{item.name}</Text>
                  <Text style={s.price}>{formatPrice(priceFrom(item))}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {missing > 0 && <Small>{missing === 1 ? 'One saved piece is' : `${missing} saved pieces are`} no longer in the shop.</Small>}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  top: { height: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md, width: '100%', maxWidth: 760, alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, rowGap: space.md },
  card: { width: '48.5%' },
  photo: { aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.stage },
  img: { width: '100%', height: '100%' },
  heart: { position: 'absolute', right: 8, top: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(244,240,232,0.9)', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', left: 8, top: 8, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '700', color: c.ink },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: c.ink, marginTop: 8 },
  price: { fontSize: 14, color: c.body, marginTop: 2 },
});
