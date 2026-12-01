import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { askPermission, notificationsSupported, remindRemeasure } from '../lib/notifications';
import { useStore } from '../lib/store';
import { c, radius, space } from '../theme';
import { Body, Button, H2, Small } from './ui';

/**
 * Offered once, after the first sizes appear, so people know what they are agreeing to.
 * Offers are a separate, unticked choice: Apple only allows promotional pushes with explicit opt-in.
 */
export function NotifyPrompt() {
  const { notifyAsked, setNotify, profile } = useStore();
  const [offers, setOffers] = useState(false);
  const [denied, setDenied] = useState(false);
  if (!notificationsSupported || notifyAsked) return null;

  const turnOn = async () => {
    const ok = await askPermission();
    if (!ok) {
      setDenied(true);
      setNotify({ reminders: false, orders: false, offers: false });
      return;
    }
    setNotify({ reminders: true, orders: true, offers });
    if (profile.source === 'scan') remindRemeasure();
  };

  return (
    <View style={s.card}>
      <H2>Stay in the loop</H2>
      <Body style={{ fontSize: 15, lineHeight: 21, marginTop: 4 }}>
        Get a message when an order is ready, and a reminder to re-measure in six months.
      </Body>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: offers }} onPress={() => setOffers((v) => !v)} style={s.check}>
        <View style={[s.box, offers && s.boxOn]}>{offers ? <Text style={s.tick}>✓</Text> : null}</View>
        <Text style={s.checkLabel}>Also send me new arrivals and offers from Nyoni Couture</Text>
      </Pressable>
      {denied && <Small style={{ color: c.warn, marginTop: space.sm }}>Notifications are off for this app. You can allow them in your phone&apos;s Settings.</Small>}
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
        <Button kind="ghost" label="Not now" onPress={() => setNotify({ reminders: false, orders: false, offers: false })} style={{ flex: 1, minHeight: 46 }} />
        <Button label="Turn on" onPress={turnOn} style={{ flex: 1.3, minHeight: 46 }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: c.card, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: c.gold, marginTop: space.md },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: space.md, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: c.ink, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: c.gold },
  tick: { color: c.night, fontSize: 14, fontWeight: '700', lineHeight: 17 },
  checkLabel: { flex: 1, fontSize: 15, lineHeight: 21, color: c.ink },
});
