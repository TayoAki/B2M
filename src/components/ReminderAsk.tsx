import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { haptic } from '../lib/haptics';
import { INTENSITY, Intensity } from '../lib/notifyData';
import { askPermission, notificationsSupported, openSystemSettings } from '../lib/notifications';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { Chips } from './bits';
import { Button } from './ui';

const ICON = require('../../assets/icon.png');
export const TIMES = [
  { id: 19, label: '7 PM' },
  { id: 20, label: '8 PM' },
  { id: 21, label: '9 PM' },
];

/** The ask before the system prompt: shows what the reminders look like and lets people pick a time and tone. */
export function ReminderAsk({ onDone }: { onDone: () => void }) {
  const { state, updateNotify } = useStore();
  const [denied, setDenied] = useState(false);
  const n = state.notify;
  const preview =
    n.intensity === 'relentless'
      ? 'Your future self called. She wants you to log today.'
      : n.intensity === 'gentle'
        ? 'Got a sec? Log today and keep your streak going.'
        : 'Your 6-day streak ends at midnight. Log something, or tap No spending today.';

  const allow = async () => {
    const result = await askPermission();
    if (result === 'denied') {
      setDenied(true);
      updateNotify({ asked: true });
      return;
    }
    updateNotify({ enabled: true, asked: true });
    haptic.success();
    onDone();
  };

  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.phone}>
        <View style={styles.banner}>
          <Image source={ICON} style={styles.icon} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.app}>LEFTOVER</Text>
              <Text style={styles.app}>now</Text>
            </View>
            <Text style={styles.bannerTitle}>Nia</Text>
            <Text style={styles.bannerBody}>{preview}</Text>
          </View>
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <Text style={type.title}>Let Nia keep you on track</Text>
        <Text style={[type.sub, { fontSize: 16, lineHeight: 23 }]}>
          A nudge at night if you have not logged, a heads-up before bills, and a warning before your streak breaks. Change or
          turn them off any time.
        </Text>
      </View>
      <View style={{ gap: space.xs }}>
        <Text style={type.label}>Remind me at</Text>
        <Chips testPrefix="remind-time" options={TIMES} value={n.hour} onChange={(h) => updateNotify({ hour: h, minute: 0 })} />
      </View>
      <View style={{ gap: space.xs }}>
        <Text style={type.label}>How pushy?</Text>
        <Chips
          testPrefix="remind-intensity"
          options={(Object.keys(INTENSITY) as Intensity[]).map((k) => ({ id: k, label: INTENSITY[k].label }))}
          value={n.intensity}
          onChange={(i) => updateNotify({ intensity: i })}
        />
        <Text style={[type.sub, { fontSize: 13 }]}>{INTENSITY[n.intensity].body}</Text>
      </View>
      {denied ? (
        <View style={styles.denied}>
          <Ionicons name="notifications-off-outline" size={20} color={colors.coral} />
          <Text style={[type.sub, { flex: 1, color: colors.ink }]}>Notifications are off for Leftover. Turn them on in your phone settings.</Text>
        </View>
      ) : null}
      {!notificationsSupported ? (
        <Text style={[type.sub, { fontSize: 13 }]}>Reminders are delivered in the iPhone and Android app. Your choices are saved here.</Text>
      ) : null}
      <View style={{ gap: space.sm }}>
        {denied ? (
          <Button title="Open settings" onPress={openSystemSettings} />
        ) : (
          <Button testID="remind-allow" title="Allow notifications" onPress={allow} />
        )}
        <Button
          testID="remind-later"
          title="Maybe later"
          variant="ghost"
          onPress={() => {
            updateNotify({ asked: true });
            onDone();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  phone: { backgroundColor: colors.strong, borderRadius: radius.lg + 6, padding: space.md, paddingVertical: space.xl },
  banner: { flexDirection: 'row', gap: space.sm, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: radius.md + 2, padding: space.sm + 2 },
  icon: { width: 38, height: 38, borderRadius: 9 },
  app: { fontSize: 11, fontWeight: '600', color: colors.sub },
  bannerTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  bannerBody: { fontSize: 14, color: colors.ink, lineHeight: 19 },
  denied: { flexDirection: 'row', gap: space.sm, backgroundColor: colors.coralSoft, borderRadius: radius.md, padding: space.md },
});
