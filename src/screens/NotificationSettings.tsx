import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Chips } from '../components/bits';
import { TIMES } from '../components/ReminderAsk';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Label } from '../components/ui';
import { shortDate } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { planNotifications } from '../lib/notify';
import { INTENSITY, Intensity, NotifyPrefs } from '../lib/notifyData';
import { notificationsSupported, openSystemSettings, Permission, permissionStatus, sendTest } from '../lib/notifications';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const TYPES: { key: keyof NotifyPrefs; title: string; body: string }[] = [
  { key: 'streak', title: 'Daily reminder', body: 'If you have not logged today, plus streak warnings' },
  { key: 'morning', title: 'Morning number', body: 'What you can spend today, at 8:30' },
  { key: 'bills', title: 'Bills due tomorrow', body: 'The evening before each bill' },
  { key: 'checkin', title: 'Friday check-in', body: 'Every Friday at 6:30 PM' },
  { key: 'wait', title: 'Waiting list', body: 'When something has waited long enough' },
  { key: 'comeback', title: 'Come back nudges', body: 'If you go quiet for a few days' },
];

const timeLabel = (h: number, m: number) => `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;

export function NotificationSettings() {
  const { state, updateNotify } = useStore();
  const n = state.notify;
  const [perm, setPerm] = useState<Permission>('unsupported');
  const [sent, setSent] = useState(false);
  useEffect(() => {
    permissionStatus().then(setPerm).catch(() => {});
  }, []);
  const plan = planNotifications(state).slice(0, 6);
  const shift = (mins: number) => {
    const total = Math.max(17 * 60, Math.min(22 * 60 + 30, n.hour * 60 + n.minute + mins));
    haptic.select();
    updateNotify({ hour: Math.floor(total / 60), minute: total % 60 });
  };

  return (
    <RouteSheet title="Notifications">
      <Card style={styles.master}>
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '800' }]}>Reminders from Nia</Text>
          <Text style={type.sub}>{n.enabled ? `${INTENSITY[n.intensity].label}, daily at ${timeLabel(n.hour, n.minute)}` : 'Off'}</Text>
        </View>
        <Switch
          testID="notify-master"
          value={n.enabled}
          onValueChange={(v) => {
            haptic.select();
            if (v && perm !== 'granted' && notificationsSupported) router.push('/remind');
            else updateNotify({ enabled: v });
          }}
          trackColor={{ true: colors.accent, false: colors.line }}
        />
      </Card>
      {perm === 'denied' ? (
        <Pressable onPress={openSystemSettings} style={styles.denied}>
          <Ionicons name="notifications-off-outline" size={20} color={colors.coral} />
          <Text style={[type.sub, { flex: 1, color: colors.ink }]}>Notifications are blocked in your phone settings. Tap to open them.</Text>
        </Pressable>
      ) : null}

      <View style={{ gap: space.sm }}>
        <Label>Daily reminder time</Label>
        <Card style={styles.time}>
          <Pressable testID="time-minus" accessibilityRole="button" accessibilityLabel="Earlier" onPress={() => shift(-30)} style={styles.step}>
            <Ionicons name="remove" size={20} color={colors.ink} />
          </Pressable>
          <Text testID="notify-time" style={styles.timeText}>
            {timeLabel(n.hour, n.minute)}
          </Text>
          <Pressable testID="time-plus" accessibilityRole="button" accessibilityLabel="Later" onPress={() => shift(30)} style={styles.step}>
            <Ionicons name="add" size={20} color={colors.ink} />
          </Pressable>
        </Card>
        <Chips options={TIMES} value={n.minute === 0 ? n.hour : -1} onChange={(h) => updateNotify({ hour: h, minute: 0 })} />
      </View>

      <View style={{ gap: space.sm }}>
        <Label>How pushy?</Label>
        <Chips
          testPrefix="intensity"
          options={(Object.keys(INTENSITY) as Intensity[]).map((k) => ({ id: k, label: INTENSITY[k].label }))}
          value={n.intensity}
          onChange={(i) => updateNotify({ intensity: i })}
        />
        <Text style={[type.sub, { fontSize: 13 }]}>{INTENSITY[n.intensity].body}</Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>Quiet hours</Label>
        <Chips
          testPrefix="quiet"
          options={[
            { id: 'off', label: 'Off' },
            { id: '22', label: '10 PM to 8 AM' },
            { id: '23', label: '11 PM to 8 AM' },
          ]}
          value={n.quiet}
          onChange={(q) => updateNotify({ quiet: q as NotifyPrefs['quiet'] })}
        />
        <Text style={[type.sub, { fontSize: 13 }]}>Nothing is sent in quiet hours.</Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Label>What to send</Label>
        <Card style={{ paddingVertical: 4 }}>
          {TYPES.map((t, i) => (
            <View key={t.key} style={[styles.row, i < TYPES.length - 1 && styles.border]}>
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '600' }]}>{t.title}</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>{t.body}</Text>
              </View>
              <Switch
                testID={`notify-${t.key}`}
                value={!!n[t.key]}
                onValueChange={(v) => {
                  haptic.select();
                  updateNotify({ [t.key]: v } as Partial<NotifyPrefs>);
                }}
                trackColor={{ true: colors.accent, false: colors.line }}
              />
            </View>
          ))}
        </Card>
      </View>

      {n.enabled ? (
        <View style={{ gap: space.sm }}>
          <Label>Coming up</Label>
          <Card style={{ paddingVertical: 4 }}>
            {plan.length === 0 ? (
              <Text style={[type.sub, { paddingVertical: space.md, textAlign: 'center' }]}>Nothing scheduled. You are all caught up.</Text>
            ) : (
              plan.map((p, i) => (
                <View key={p.id} testID="planned" style={[styles.row, i < plan.length - 1 && styles.border, { alignItems: 'flex-start' }]}>
                  <Text style={styles.when}>
                    {shortDate(p.date)}
                    {'\n'}
                    {timeLabel(p.date.getHours(), p.date.getMinutes())}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { fontWeight: '700' }]}>{p.title}</Text>
                    <Text style={[type.sub, { fontSize: 13 }]}>{p.body}</Text>
                  </View>
                </View>
              ))
            )}
          </Card>
          <Text style={[type.sub, { fontSize: 13 }]}>Reminders for a day you already logged are cancelled automatically.</Text>
        </View>
      ) : null}

      {notificationsSupported && perm === 'granted' ? (
        <Button
          title={sent ? 'Sent. Check your lock screen' : 'Send a test notification'}
          variant="ghost"
          onPress={() => {
            sendTest('This is what a reminder looks like. Your streak thanks you.');
            setSent(true);
          }}
        />
      ) : null}
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  master: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  denied: { flexDirection: 'row', gap: space.sm, backgroundColor: colors.coralSoft, borderRadius: radius.md, padding: space.md },
  time: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  timeText: { fontSize: 28, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  when: { width: 64, fontSize: 12, fontWeight: '700', color: colors.sub, lineHeight: 17 },
});
