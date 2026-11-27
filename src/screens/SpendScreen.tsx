import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { closeRoute, RouteSheet } from '../components/RouteSheet';
import { Button, Field, Label } from '../components/ui';
import { addDays, parseCents, startOfDay, uid } from '../lib/budget';
import { CHANNEL_SUGGESTIONS } from '../lib/business';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function SpendScreen() {
  const { state, updateBusiness } = useStore();
  const b = state.business;
  const used = [...new Set((b?.spends ?? []).map((s) => s.channel))];
  const options = [...used, ...CHANNEL_SUGGESTIONS.filter((c) => !used.includes(c))];
  const [channel, setChannel] = useState(used[0] ?? '');
  const [custom, setCustom] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);
  const finalChannel = custom.trim() || channel;

  const save = () => {
    const ts = daysAgo === 0 ? Date.now() : addDays(startOfDay(new Date()), -daysAgo).getTime() + 12 * 3600000;
    updateBusiness((x) => ({
      ...x,
      spends: [...x.spends, { id: uid(), channel: finalChannel, amountCents: parseCents(amount), ts, note: note.trim() }],
    }));
    haptic.success();
    closeRoute();
  };

  return (
    <RouteSheet
      title="Log marketing spend"
      footer={<Button testID="save-spend" title="Log spend" disabled={!finalChannel || parseCents(amount) <= 0} onPress={save} />}
    >
      <Text style={[type.sub, { fontSize: 15, lineHeight: 22 }]}>
        Ads, flyers, boosted posts, event tables. Logging each one shows what every sale really cost you.
      </Text>
      <Field label="Amount" prefix={state.settings.currency} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" autoFocus testID="spend-amount" />
      <View style={{ gap: space.xs }}>
        <Label>Channel</Label>
        <View style={styles.chips}>
          {options.map((c) => {
            const on = !custom.trim() && channel === c;
            return (
              <Pressable
                key={c}
                testID={`channel-${c}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  haptic.select();
                  setChannel(c);
                  setCustom('');
                }}
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && { color: '#fff' }]}>{c}</Text>
              </Pressable>
            );
          })}
        </View>
        <Field value={custom} onChangeText={setCustom} placeholder="Or type another channel" maxLength={30} />
      </View>
      <View style={styles.days}>
        {['Today', 'Yesterday'].map((d, i) => (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityState={{ selected: daysAgo === i }}
            onPress={() => {
              haptic.select();
              setDaysAgo(i);
            }}
            style={[styles.day, daysAgo === i && styles.dayOn]}
          >
            <Text style={[styles.dayText, daysAgo === i && { color: '#fff' }]}>{d}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Note" value={note} onChangeText={setNote} placeholder="Optional, e.g. holiday promo" maxLength={60} style={{ fontSize: 16, fontWeight: '400' }} />
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  days: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.pill, padding: 3, alignSelf: 'flex-start' },
  day: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill },
  dayOn: { backgroundColor: colors.ink },
  dayText: { fontSize: 13, fontWeight: '700', color: colors.sub },
});
