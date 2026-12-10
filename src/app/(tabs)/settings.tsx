import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, Display, Logo, H2, Screen, Segmented, Small } from '../../components/ui';
import { config } from '../../lib/config';
import { askPermission, cancel, cancelAll, notificationsSupported, permission, remindRemeasure } from '../../lib/notifications';
import { deleteAccount, signOut } from '../../lib/account';
import { forgetDevice, loadCatalog, type Location, type NotifyPrefs } from '../../lib/shop';
import { fmtHeight, fmtWeight } from '../../lib/sizing';
import { ME, useStore } from '../../lib/store';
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
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: c.gold, false: '#3A3A40' }} thumbColor="#FFFFFF" />
    </View>
  );
}

export default function Settings() {
  const { units, setUnits, profile, eraseEverything, notify, setNotify, installId, account, setAccount, preferredStore, setPreferredStore, personId, personName, others } = useStore();
  const [stores, setStores] = useState<Location[]>([]);
  useEffect(() => {
    let live = true;
    loadCatalog().then((d) => live && d && setStores(d.locations));
    return () => {
      live = false;
    };
  }, []);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [confirmingAccount, setConfirmingAccount] = useState(false);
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

  const leave = async () => {
    setAccountBusy(true);
    await signOut();
    setAccount(null);
    setAccountBusy(false);
  };
  const removeAccount = async () => {
    setAccountBusy(true);
    setAccountError(null);
    const r = await deleteAccount();
    setAccountBusy(false);
    setConfirmingAccount(false);
    if (r.ok) setAccount(null);
    else setAccountError(r.reason === 'staff_account' ? 'This is a Nyoni Couture staff account, so it can only be changed on the website.' : 'Your account could not be deleted just now. Check your connection and try again.');
  };
  const askRemoveAccount = () => {
    if (Platform.OS === 'web') return setConfirmingAccount(true);
    Alert.alert(
      'Delete your account?',
      `This permanently deletes ${account?.email}, your Nyoni Couture account, including on nyonicouture.com, and the sizes and designs saved to it. Past orders stay in the shop's records. It cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete account', style: 'destructive', onPress: removeAccount },
      ],
    );
  };

  const erase = async () => {
    // Remove this phone from the server (push token, order links) and cancel reminders too.
    if (account) await signOut();
    await forgetDevice(installId);
    await cancelAll();
    await eraseEverything();
    router.replace('/welcome');
  };
  const askErase = () => {
    if (Platform.OS === 'web') return setConfirming(true);
    Alert.alert(
      'Delete all data on this phone?',
      'This removes your measurements, sizes and suit designs from this phone, and your notification settings and order links from our server. Orders you paid for stay with Nyoni Couture. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete everything', style: 'destructive', onPress: erase },
      ],
    );
  };

  return (
    <Screen>
      <Logo />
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

      <H2 style={s.head}>Account</H2>
      {account ? (
        <Card style={s.card}>
          <View style={[s.toggle, { minHeight: 56 }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.rowLabel}>{account.firstName ? `${account.firstName}` : 'Signed in'}</Text>
              <Small style={{ marginTop: 2 }}>{account.email}</Small>
            </View>
          </View>
          <Row label={accountBusy ? 'Signing out…' : 'Sign out'} onPress={leave} />
          {account.canDelete && <Row label="Delete account" onPress={askRemoveAccount} />}
        </Card>
      ) : (
        <Card style={s.card}>
          <Row first label="Sign in or create an account" onPress={() => router.push('/sign-in')} />
        </Card>
      )}
      {account && (
        <Small style={{ marginTop: space.sm, fontSize: 14, lineHeight: 20 }}>
          Your sizes and designs are saved to this account and come back on any phone you sign in on.
        </Small>
      )}
      {confirmingAccount && (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <Small style={{ color: c.warn, fontSize: 14 }}>
            This permanently deletes {account?.email}, including on nyonicouture.com, and the sizes and designs saved to it. It cannot be undone.
          </Small>
          <Button kind="danger" label="Yes, delete my account" onPress={removeAccount} disabled={accountBusy} />
          <Button kind="ghost" label="Cancel" onPress={() => setConfirmingAccount(false)} />
        </View>
      )}
      {accountError && <Small style={{ color: c.warn, marginTop: space.sm, fontSize: 14 }}>{accountError}</Small>}

      <H2 style={s.head}>Shopping</H2>
      <Card style={s.card}>
        <Row first label="My orders" onPress={() => router.push('/orders')} />
        <Row label="My fittings" onPress={() => router.push('/fittings')} />
        <Row label="Bag" onPress={() => router.push('/bag')} />
        <Row label="Saved" onPress={() => router.push('/saved')} />
        <Row label="Notifications inbox" onPress={() => router.push('/inbox')} />
      </Card>
      {stores.length > 0 && (
        <>
          <Small style={{ marginTop: space.md, marginBottom: 6, fontWeight: '600', color: c.body }}>My store</Small>
          <Card style={s.card}>
            {stores.map((l, i) => {
              const on = l.id === preferredStore;
              return (
                <Pressable
                  key={l.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setPreferredStore(on ? null : l.id)}
                  style={[s.row, i > 0 && s.line]}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowLabel}>{l.name}</Text>
                    {l.address ? <Small>{l.address}</Small> : null}
                  </View>
                  <Text style={[s.rowValue, on && { color: c.chalk, fontWeight: '700' }]}>{on ? '✓' : ''}</Text>
                </Pressable>
              );
            })}
          </Card>
          <Small style={{ marginTop: 6 }}>Used for pickup, and for news from that store if you opt in to offers.</Small>
        </>
      )}

      <H2 style={s.head}>Notifications</H2>
      {notificationsSupported ? (
        <Card style={s.card}>
          <Toggle first label="Order and fitting updates" help="When an order is confirmed, ready or shipped, new invoices, stock alerts, and fitting reminders and changes." value={notify.orders} onChange={(v) => change('orders', v)} />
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

      <H2 style={s.head}>{personId === ME ? 'About you' : `About ${personName}`}</H2>
      <Card style={s.card}>
        <Row first label="People on this phone" value={others.length ? `${others.length + 1} people` : 'Just you'} onPress={() => router.push('/people')} />
        <Row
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
        Without an account, your measurements and designs stay on this phone only. Photos are never
        kept. If you turn on notifications or buy something, our server keeps this phone&apos;s
        notification settings and which orders it placed, so we can send updates.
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
        <Button kind="danger" label="Delete all data on this phone" onPress={askErase} />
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
