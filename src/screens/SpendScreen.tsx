import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { closeRoute, RouteSheet, useDirty } from '../components/RouteSheet';
import { Button, Field, Label } from '../components/ui';
import { addDays, parseCents, startOfDay, uid } from '../lib/budget';
import { CHANNEL_SUGGESTIONS, channelKey } from '../lib/business';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function SpendScreen() {
  const { state, updateBusiness } = useStore();
  const b = state.business;
  const used = [...new Map((b?.spends ?? []).map((s) => [channelKey(s.channel), s.channel.trim()])).values()];
  const options = [...used, ...CHANNEL_SUGGESTIONS.filter((c) => !used.some((u) => channelKey(u) === channelKey(c)))];
  const [channel, setChannel] = useState(used[0] ?? '');
  const [custom, setCustom] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);
  // A typed channel that matches an existing one reuses its spelling, so stats stay together.
  const typed = custom.trim();
  const finalChannel = typed ? (options.find((o) => channelKey(o) === channelKey(typed)) ?? typed) : channel;

  const save = () => {
    const ts = daysAgo === 0 ? Date.now() : addDays(startOfDay(new Date()), -daysAgo).getTime() + 12 * 3600000;
    updateBusiness((x) => ({
      ...x,
      spends: [...x.spends, { id: uid(), channel: finalChannel, amountCents: parseCents(amount), ts, note: note.trim() }],
    }));
    haptic.success();
    closeRoute();
  };

  const dirty = useDirty([custom, amount, note]);

  return (
    <RouteSheet
      dirty={dirty}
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
                <Text style={[styles.chipText, on && { color: colors.onStrong }]}>{c}</Text>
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
            <Text style={[styles.dayText, daysAgo === i && { color: colors.onStrong }]}>{d}</Text>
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
  chipOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  days: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.pill, padding: 3, alignSelf: 'flex-start' },
  day: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill },
  dayOn: { backgroundColor: colors.strong },
  dayText: { fontSize: 13, fontWeight: '700', color: colors.sub },
});
