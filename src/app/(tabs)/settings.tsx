import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, Display, Eyebrow, H2, Screen, Segmented, Small } from '../../components/ui';
import { config } from '../../lib/config';
import { askPermission, cancel, cancelAll, notificationsSupported, permission, remindRemeasure } from '../../lib/notifications';
import { forgetDevice, type NotifyPrefs } from '../../lib/shop';
import { fmtHeight, fmtWeight } from '../../lib/sizing';
import { useStore } from '../../lib/store';
import { c, space } from '../../theme';

function Row({ label, value, onPress, first }: { label: string; value?: string; onPress: () => void; first?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.row, !first && s.line, pressed && { opacity: 0.6 }]}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value ? `${value}  ›` : '›'}</Text>
    </Pressable>
  );
}

function Toggle({ label, help, value, onChange, first }: { label: string; help: string; value: boolean; onChange: (v: boolean) => void; first?: boolean }) {
  return (
    <View style={[s.toggle, !first && s.line]}>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        <Small style={{ marginTop: 2 }}>{help}</Small>
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: c.gold, false: '#D9D3C7' }} thumbColor="#FFFFFF" />
    </View>
  );
}

export default function Settings() {
  const { units, setUnits, profile, eraseEverything, notify, setNotify, installId } = useStore();
  const [confirming, setConfirming] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const change = async (key: keyof NotifyPrefs, on: boolean) => {
    if (on && (await permission()) !== 'granted' && !(await askPermission())) {
      setBlocked(true);
      return;
    }
    setBlocked(false);
    setNotify({ ...notify, [key]: on });
    if (key === 'reminders') {
      if (on && profile.source === 'scan') remindRemeasure();
      if (!on) {
        cancel('remeasure');
        cancel('finish-design');
      }
    }
  };

  const erase = async () => {
    // Remove this phone from the server (push token, order links) and cancel reminders too.
    await forgetDevice(installId);
    await cancelAll();
    await eraseEverything();
    router.replace('/welcome');
  };
  const askErase = () => {
    if (Platform.OS === 'web') return setConfirming(true);
    Alert.alert(
      'Delete all my data?',
      'This removes your measurements, sizes and suit designs from this phone, and your notification settings and order links from our server. Orders you paid for stay with Nyoni Couture. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete everything', style: 'destructive', onPress: erase },
      ],
    );
  };

  return (
    <Screen>
      <Eyebrow>Settings</Eyebrow>
      <Display style={{ marginTop: space.sm }}>Settings</Display>

      <H2 style={s.head}>Units</H2>
      <Segmented
        value={units}
        onChange={setUnits}
        options={[
          { value: 'imperial', label: 'Inches and pounds' },
          { value: 'metric', label: 'Centimetres and kilos' },
        ]}
      />

      <H2 style={s.head}>Shopping</H2>
      <Card style={s.card}>
        <Row first label="My orders" onPress={() => router.push('/orders')} />
      </Card>

      <H2 style={s.head}>Notifications</H2>
      {notificationsSupported ? (
        <Card style={s.card}>
          <Toggle first label="Order updates" help="When an order is confirmed, ready or shipped, and new invoices." value={notify.orders} onChange={(v) => change('orders', v)} />
          <Toggle label="Reminders" help="Re-measure every six months, and finish a design you started." value={notify.reminders} onChange={(v) => change('reminders', v)} />
          <Toggle label="New arrivals and offers" help="Occasional news from Nyoni Couture. Off unless you turn it on." value={notify.offers} onChange={(v) => change('offers', v)} />
        </Card>
      ) : (
        <Small style={{ fontSize: 14 }}>Notifications work in the iPhone and Android app.</Small>
      )}
      {blocked && (
        <Small style={{ color: c.warn, marginTop: space.sm, fontSize: 14 }} onPress={() => Linking.openSettings().catch(() => {})}>
          Notifications are turned off for this app on your phone. Tap here to open Settings and allow them.
        </Small>
      )}

      <H2 style={s.head}>About you</H2>
      <Card style={s.card}>
        <Row
          first
          label="Height, weight, fit"
          value={`${fmtHeight(profile.heightCm, units)} · ${fmtWeight(profile.weightKg, units)}`}
          onPress={() => router.push({ pathname: '/basics', params: { edit: '1' } })}
        />
        <Row label="Body measurements" onPress={() => router.push('/measurements')} />
        <Row label="Scan again with the camera" onPress={() => router.push('/scan/prep')} />
      </Card>

      <H2 style={s.head}>Help and legal</H2>
      <Card style={s.card}>
        <Row first label="Contact support" onPress={() => Linking.openURL(`mailto:${config.supportEmail}?subject=${encodeURIComponent(`${config.appName} app support`)}`).catch(() => {})} />
        <Row label="Privacy Policy" onPress={() => router.push('/legal/privacy')} />
        <Row label="Terms of Use" onPress={() => router.push('/legal/terms')} />
      </Card>

      <H2 style={s.head}>For Nyoni Couture tailors</H2>
      <Card style={s.card}>
        <Row first label="Tailor check" value="Compare a scan with your tape" onPress={() => router.push('/tailor')} />
      </Card>

      <H2 style={s.head}>Your data</H2>
      <Small style={{ marginBottom: space.sm, fontSize: 14, lineHeight: 20 }}>
        {config.appName} has no accounts. Your measurements and designs stay on this phone and
        photos are never kept. If you turn on notifications or buy something, our server keeps this
        phone&apos;s notification settings and which orders it placed, so we can send updates.
      </Small>
      {confirming ? (
        <View style={{ gap: space.sm }}>
          <Small style={{ color: c.warn, fontSize: 14 }}>
            This removes your measurements, sizes and suit designs from this phone, and your notification settings and order links from our server. It cannot be undone.
          </Small>
          <Button kind="danger" label="Yes, delete everything" onPress={erase} />
          <Button kind="ghost" label="Cancel" onPress={() => setConfirming(false)} />
        </View>
      ) : (
        <Button kind="danger" label="Delete all my data" onPress={askErase} />
      )}

      <Small style={{ textAlign: 'center', marginTop: space.lg }}>
        {config.appName} {Constants.expoConfig?.version ?? '1.0.0'}
      </Small>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { marginTop: space.lg, marginBottom: space.sm },
  card: { paddingVertical: 0 },
  toggle: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  rowLabel: { fontSize: 16, color: c.ink, flexShrink: 0 },
  rowValue: { fontSize: 14, color: c.muted, flexShrink: 1, textAlign: 'right' },
});
