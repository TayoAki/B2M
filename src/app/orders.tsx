import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Body, Button, Display, Small } from '../components/ui';
import { formatPrice, loadOrders, type Order } from '../lib/shop';
import { useStore } from '../lib/store';
import { c, radius, space } from '../theme';

const TONE = {
  good: { bg: c.goodBg, fg: c.good },
  info: { bg: '#EAE6F2', fg: '#3E3A6B' },
  warn: { bg: c.warnBg, fg: c.warn },
  muted: { bg: '#ECE7DD', fg: c.muted },
};

export default function Orders() {
  const insets = useSafeAreaInsets();
  const { installId } = useStore();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const o = await loadOrders(installId);
    setFailed(o === null);
    if (o) setOrders(o);
  }, [installId]);

  // Refresh every time the screen is shown, e.g. after coming back from checkout.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.top}>
        <BackButton />
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await load(), setRefreshing(false))} />}>
        <Display>My orders</Display>
        <Small style={{ marginTop: 4 }}>Orders you placed in this app. Pull down to refresh.</Small>

        {orders === null && !failed && <ActivityIndicator color={c.ink} style={{ marginTop: space.xl }} />}
        {failed && orders === null && (
          <Body style={{ marginTop: space.lg }}>We couldn&apos;t load your orders. Check your connection and pull down to try again.</Body>
        )}
        {orders && orders.length === 0 && (
          <View style={{ marginTop: space.lg, gap: space.md }}>
            <Body>No orders yet. Anything you buy in the app shows up here, with updates as it&apos;s prepared.</Body>
            <Button label="Browse the shop" onPress={() => router.replace('/(tabs)/shop')} />
          </View>
        )}
        {orders?.map((o) => {
          const tone = TONE[o.status.tone] ?? TONE.info;
          return (
            <View key={o.id} style={s.card}>
              <View style={s.thumb}>{o.image ? <Image source={{ uri: o.image }} style={s.img} /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.name} numberOfLines={2}>{o.itemName}</Text>
                <Small>
                  {o.variationName} · {formatPrice(o.total)}
                </Small>
                <Small>{o.delivery ? 'Delivery' : `Pickup at ${o.store}`} · {new Date(o.createdAt).toLocaleDateString()}</Small>
                <View style={[s.pill, { backgroundColor: tone.bg }]}>
                  <Text style={[s.pillText, { color: tone.fg }]}>{o.status.label}</Text>
                </View>
                {o.checkoutUrl ? (
                  <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(o.checkoutUrl!).then(load).catch(() => {})}>
                    <Text style={s.link}>Finish paying</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  top: { height: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  card: { flexDirection: 'row', gap: space.md, backgroundColor: c.card, borderRadius: radius.md, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  thumb: { width: 72, height: 96, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: c.stage },
  img: { width: '100%', height: '100%' },
  name: { fontSize: 16, fontWeight: '600', color: c.ink },
  pill: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 },
  pillText: { fontSize: 13, fontWeight: '700' },
  link: { color: c.chalk, fontWeight: '600', fontSize: 14, marginTop: 6 },
});
