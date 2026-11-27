import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Tip } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { Ring } from '../components/Ring';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field, Label } from '../components/ui';
import { fmt, parseCents } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { emergency } from '../lib/tools';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

export function EmergencyScreen() {
  const { state, updateSettings } = useStore();
  const money = (c: number) => fmt(Math.round(c / 100) * 100, state.settings.currency, { trim: true });
  const e = emergency(state);
  const [add, setAdd] = useState('');
  const [bounce, setBounce] = useState(0);
  const next = e.milestones.find((m) => !m.reached);

  return (
    <RouteSheet title="Emergency fund">
      <MascotSays
        compact
        mood={e.months >= 6 ? 'cheer' : e.months >= 1 ? 'happy' : 'worried'}
        bounceKey={bounce}
        message={
          e.living <= 0
            ? 'Log a few days of spending so I can work out what a month of life costs you.'
            : next
              ? `${money(Math.max(0, next.target - e.cushion))} more gets you to ${next.months} ${next.months === 1 ? 'month' : 'months'} covered.`
              : 'Six months covered. That is real freedom.'
        }
      />
      <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.lg }}>
        <Ring size={180} stroke={18} track={colors.chip} total={6} segments={[{ value: Math.min(6, e.months), color: colors.accent }]}>
          <Text testID="ef-months" style={styles.big}>
            {e.months.toFixed(1)}
          </Text>
          <Text style={type.sub}>months covered</Text>
        </Ring>
        <Text style={type.sub}>
          {money(e.cushion)} saved · life costs about {money(e.living)} a month
        </Text>
      </Card>

      <View style={{ gap: space.sm }}>
        <Label>Milestones</Label>
        <Card style={{ paddingVertical: 4 }}>
          {e.milestones.map((m, i) => (
            <View key={m.months} style={[styles.row, i < 2 && styles.border]}>
              <View style={[styles.medal, m.reached && { backgroundColor: colors.lime }]}>
                <Ionicons name={m.reached ? 'trophy' : 'lock-closed-outline'} size={18} color={m.reached ? colors.onLime : colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>
                  {m.months} {m.months === 1 ? 'month' : 'months'}
                  {m.months === 6 ? ' · the aim' : m.months === 1 ? ' · start here' : ''}
                </Text>
                <Text style={type.sub}>{m.reached ? 'Reached' : `${money(m.target)} · ${money(Math.max(0, m.target - e.cushion))} to go`}</Text>
              </View>
            </View>
          ))}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Field label="Add to your emergency fund" prefix={state.settings.currency} value={add} onChangeText={setAdd} keyboardType="decimal-pad" placeholder="0" testID="ef-add" />
        <Button
          testID="ef-add-save"
          title="Add"
          disabled={parseCents(add) <= 0}
          onPress={() => {
            updateSettings({ cushionCents: state.settings.cushionCents + parseCents(add) });
            setAdd('');
            haptic.success();
            setBounce((n) => n + 1);
          }}
        />
      </View>
      <Tip>
        Aim for one to three months first, then six. Keep it somewhere you can reach quickly without a withdrawal
        penalty, and separate from your everyday account.
      </Tip>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 40, fontWeight: '800', color: colors.ink, letterSpacing: -1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  medal: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
});
