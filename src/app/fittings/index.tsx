import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Body, Button, Display, H2, Small } from '../../components/ui';
import * as WebBrowser from 'expo-web-browser';
import { cancelFitting, fittingTime, loadFittings, type Fitting } from '../../lib/fittings';
import { money as formatPrice } from '../../lib/pricing'; // exact cents for a suit paid in full ($1,524.60), whole dollars otherwise
import { useStore } from '../../lib/store';
import { c, radius, space } from '../../theme';

export default function Fittings() {
  const insets = useSafeAreaInsets();
  const { installId } = useStore();
  const [list, setList] = useState<Fitting[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    const l = await loadFittings(installId);
    setFailed(l === null);
    setNow(Date.now());
    if (l) setList(l);
  }, [installId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const upcoming = list?.filter((f) => f.status !== 'cancelled' && Date.parse(f.startAt) + (f.minutes ?? 30) * 60e3 > now) ?? [];
  const past = list?.filter((f) => !upcoming.includes(f)).reverse() ?? [];

  const [notice, setNotice] = useState<string | null>(null);
  const doCancel = async (f: Fitting) => {
    setBusy(f.id);
    setError(null);
    setNotice(null);
    const keep = !!f.deposit?.paid && !f.deposit.refunded && !f.deposit.refundable;
    const r = await cancelFitting(installId, f.id, keep);
    setBusy(null);
    if (r.result === 'ok') {
      if (r.refunded) setNotice(f.deposit?.full
        ? `Cancelled. ${formatPrice(r.refundedAmount || f.deposit.amount)} is on its way back to your card (usually 5 to 10 business days).`
        : `Cancelled. Your ${formatPrice(f.deposit!.amount)} deposit is on its way back to your card (usually 5 to 10 business days).`);
      else if (r.refundPending) setNotice(f.deposit?.full ? 'Cancelled. We will refund you shortly.' : 'Cancelled. We will refund your deposit shortly.');
      load();
    } else if (r.result === 'deposit_kept') setError(r.refund > 0
      ? `This is now within 24 hours, so the ${formatPrice(r.amount)} deposit is kept and ${formatPrice(r.refund)} refunded. Tap Cancel again to confirm.`
      : 'This is now within 24 hours, so the deposit is kept. Tap Cancel again to confirm.');
    else setError(r.result === 'call_store' ? `This can't be cancelled in the app. Please call ${f.store?.name ?? 'the store'}.` : 'That did not go through. Check your connection and try again.');
  };
  const askCancel = (f: Fitting) => {
    const when = fittingTime(f.startAt, f.store?.timezone).both;
    const dep = f.deposit?.paid && !f.deposit.refunded ? f.deposit : null;
    const kept = dep?.full ? Math.min(dep.keep ?? 15000, dep.amount) : dep?.amount ?? 0;
    const msg = dep
      ? dep.refundable
        ? dep.full
          ? `Cancel your ${f.serviceName} on ${when} and your suit order? Your ${formatPrice(dep.amount)} will be refunded.`
          : `Cancel your ${f.serviceName} on ${when}? Your ${formatPrice(dep.amount)} deposit will be refunded.`
        : dep.full
          ? `Cancel your ${f.serviceName} on ${when} and your suit order? It's less than 24 hours away, so the ${formatPrice(kept)} deposit is kept and ${formatPrice(dep.amount - kept)} refunded.`
          : `Cancel your ${f.serviceName} on ${when}? It's less than 24 hours away, so the ${formatPrice(dep.amount)} deposit is kept.`
      : `Cancel your ${f.serviceName} on ${when}?`;
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(msg)) doCancel(f);
      return;
    }
    Alert.alert('Cancel fitting', msg, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel fitting', style: 'destructive', onPress: () => doCancel(f) },
    ]);
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.top}>
        <BackButton />
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => (setRefreshing(true), await load(), setRefreshing(false))} />}>
        <Display>Fittings</Display>
        <Small style={{ marginTop: 4 }}>Appointments at a Nyoni Couture store. We remind you the day before and two hours before.</Small>
        <Button label="Book a fitting" onPress={() => router.push('/fittings/book')} style={{ marginTop: space.sm }} />
        {error ? <Small style={{ color: c.warn }}>{error}</Small> : null}
        {notice ? <Small style={{ color: c.good }}>{notice}</Small> : null}

        {list === null && !failed && <ActivityIndicator color={c.ink} style={{ marginTop: space.lg }} />}
        {failed && list === null && <Body>We couldn&apos;t load your fittings. Pull down to try again.</Body>}

        {upcoming.length > 0 && <H2 style={s.head}>Coming up</H2>}
        {upcoming.map((f) => (
          <FittingCard key={f.id} f={f}>
            {f.canCancel ? (
              <Text accessibilityRole="button" onPress={() => askCancel(f)} style={s.link}>
                {busy === f.id ? 'Cancelling…' : 'Cancel'}
              </Text>
            ) : null}
          </FittingCard>
        ))}
        {list && !upcoming.length && <Body style={{ marginTop: space.sm }}>No fittings booked. Book one for measurements, a second fitting or a wedding consultation.</Body>}

        {past.length > 0 && <H2 style={s.head}>Past and cancelled</H2>}
        {past.map((f) => (
          <FittingCard key={f.id} f={f} muted />
        ))}
      </ScrollView>
    </View>
  );
}

function FittingCard({ f, muted, children }: { f: Fitting; muted?: boolean; children?: React.ReactNode }) {
  const t = fittingTime(f.startAt, f.store?.timezone);
  return (
    <View style={[s.card, muted && { opacity: 0.7 }]}>
      <View style={s.date}>
        <Text style={s.dateDay}>{t.day.split(', ')[0]}</Text>
        <Text style={s.dateNum}>{t.day.split(' ').pop()}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.name}>{f.serviceName}</Text>
        <Small>
          {t.both}
          {f.minutes ? ` · ${f.minutes} min` : ''}
        </Small>
        {f.store ? <Small>{f.store.name}{f.store.address ? `, ${f.store.address}` : ''}</Small> : null}
        {f.staffName ? <Small>With {f.staffName}</Small> : null}
        {f.designTitle ? <Small>Design: {f.designTitle}</Small> : null}
        {f.deposit && f.status !== 'cancelled' ? (
          f.deposit.paid ? (
            <Small style={{ color: c.good }}>
              {f.deposit.full
                ? f.deposit.refunded ? `${formatPrice(f.deposit.refundedAmount ?? f.deposit.amount)} refunded` : `Suit paid in full (${formatPrice(f.deposit.amount)})`
                : f.deposit.refunded ? 'Deposit refunded' : `${formatPrice(f.deposit.amount)} deposit paid`}
            </Small>
          ) : f.deposit.payUrl ? (
            <Text accessibilityRole="button" style={s.payLink} onPress={() => WebBrowser.openBrowserAsync(f.deposit!.payUrl!).catch(() => {})}>
              {f.deposit.full ? `Pay ${formatPrice(f.deposit.amount)} for your suit to hold this time ›` : `Pay the ${formatPrice(f.deposit.amount)} deposit to hold this time ›`}
            </Text>
          ) : null
        ) : f.deposit?.refunded ? (
          <Small>{f.deposit.full ? `${formatPrice(f.deposit.refundedAmount ?? f.deposit.amount)} refunded` : 'Deposit refunded'}</Small>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
          <View style={[s.pill, f.status === 'cancelled' ? { backgroundColor: c.warnBg } : f.status === 'pending' ? { backgroundColor: '#1F2233' } : { backgroundColor: c.goodBg }]}>
            <Text style={[s.pillText, { color: f.status === 'cancelled' ? c.warn : f.status === 'pending' ? '#B9BEF0' : c.good }]}>
              {f.status === 'cancelled' ? 'Cancelled' : f.status === 'pending' ? 'Waiting for the store to confirm' : 'Confirmed'}
            </Text>
          </View>
          {children}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  top: { height: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  head: { marginTop: space.md },
  card: { flexDirection: 'row', gap: space.md, backgroundColor: c.card, borderRadius: radius.md, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  date: { width: 56, height: 64, borderRadius: radius.sm, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' },
  dateDay: { color: c.gold, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  dateNum: { color: c.night, fontSize: 24, fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '700', color: c.ink },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 13, fontWeight: '700' },
  link: { color: c.chalk, fontWeight: '700', fontSize: 14, padding: 6 },
  payLink: { color: c.warn, fontWeight: '700', fontSize: 14, marginTop: 4 },
});
