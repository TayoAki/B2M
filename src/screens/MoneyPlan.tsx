import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MascotSays } from '../components/Mascot';
import { Ring } from '../components/Ring';
import { closeRoute, RouteSheet } from '../components/RouteSheet';
import { Button, Card, Label, Money } from '../components/ui';
import { computeBudget, fmt } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

/** The EYL money principle: of every paycheck, 55 to live on, 20 to invest, 15 to save, 10 to share. */
export const EYL = { invest: 20, save: 15, share: 10 };

type Key = keyof typeof EYL;
const ROWS: { key: Key | 'spend'; label: string; color: string; body: string }[] = [
  { key: 'spend', label: 'Spending', color: colors.ink, body: 'Bills and your daily number' },
  { key: 'invest', label: 'Investing', color: '#3E7BE8', body: 'Long-term money you leave alone' },
  { key: 'save', label: 'Saving', color: colors.accent, body: 'Your cushion and goals' },
  { key: 'share', label: 'Sharing', color: '#B7791F', body: 'Giving, family, community' },
];

const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function MoneyPlan() {
  const { state, updateSettings } = useStore();
  const { settings } = state;
  const money = (c: number) => fmt(c, settings.currency, { trim: true });
  const income = settings.incomeCents;
  const hasPlan = settings.savingsCents + settings.investCents + settings.shareCents > 0;
  const [pct, setPct] = useState<Record<Key, number>>(() =>
    hasPlan
      ? { invest: pctOf(settings.investCents, income), save: pctOf(settings.savingsCents, income), share: pctOf(settings.shareCents, income) }
      : { ...EYL },
  );
  const spendPct = 100 - pct.invest - pct.save - pct.share;
  const amount = (p: number) => Math.round((income * p) / 100);

  // Preview the daily number this split would give, with this paycheck's bills.
  const preview = computeBudget({
    ...state,
    settings: { ...settings, investCents: amount(pct.invest), savingsCents: amount(pct.save), shareCents: amount(pct.share) },
  });
  const spendBucket = amount(spendPct);
  const tight = preview.billsTotal > spendBucket;
  const isEyl = pct.invest === EYL.invest && pct.save === EYL.save && pct.share === EYL.share;

  const step = (key: Key, d: number) => {
    const next = Math.max(0, Math.min(60, pct[key] + d));
    if (100 - (pct.invest + pct.save + pct.share - pct[key] + next) < 0) return;
    haptic.select();
    setPct({ ...pct, [key]: next });
  };

  const apply = () => {
    updateSettings({ investCents: amount(pct.invest), savingsCents: amount(pct.save), shareCents: amount(pct.share) });
    haptic.success();
    closeRoute();
  };

  return (
    <RouteSheet title="Money plan" footer={<Button testID="apply-plan" title="Use this plan" onPress={apply} disabled={income <= 0} />}>
      <MascotSays
        compact
        mood={tight ? 'worried' : 'happy'}
        message={
          tight
            ? `Your bills this paycheck are ${money(preview.billsTotal)}, more than the spending bucket. Turn investing down for now.`
            : 'Every dollar gets a job before you spend it. Start here, then adjust it to fit your life.'
        }
      />

      <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
        <Text style={type.label}>{isEyl ? 'The 55 / 20 / 15 / 10 plan' : 'Your plan'}</Text>
        <Ring
          size={190}
          stroke={22}
          track={colors.chip}
          total={100}
          segments={ROWS.map((r) => ({ value: r.key === 'spend' ? spendPct : pct[r.key], color: r.color }))}
        >
          <Text style={type.sub}>Each paycheck</Text>
          <Money cents={income} currency={settings.currency} size={30} />
        </Ring>
        <View style={{ alignSelf: 'stretch' }}>
          {ROWS.map((r, i) => {
            const p = r.key === 'spend' ? spendPct : pct[r.key];
            return (
              <View key={r.key} style={[styles.row, i < ROWS.length - 1 && styles.border]}>
                <View style={[styles.dot, { backgroundColor: r.color }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>
                    {r.label} <Text style={{ color: colors.sub, fontWeight: '600' }}>{p}%</Text>
                  </Text>
                  <Text style={[type.sub, { fontSize: 13 }]}>{r.body}</Text>
                </View>
                {r.key !== 'spend' ? (
                  <View style={styles.stepper}>
                    <StepBtn icon="remove" testID={`minus-${r.key}`} onPress={() => step(r.key as Key, -5)} />
                    <StepBtn icon="add" testID={`plus-${r.key}`} onPress={() => step(r.key as Key, 5)} />
                  </View>
                ) : null}
                <Text style={styles.amount}>{money(amount(p))}</Text>
              </View>
            );
          })}
        </View>
      </Card>

      <Card style={{ gap: 4, backgroundColor: tight ? colors.coralSoft : colors.greenSoft }}>
        <Label>Spending bucket</Label>
        <Text style={styles.big}>
          {tight ? 'Bills do not fit' : `About ${money(Math.max(0, preview.baseDaily))} a day to live on`}
        </Text>
        <Text style={type.sub}>
          {money(spendBucket)} covers {money(preview.billsTotal)} of bills due before payday
          {tight ? '.' : `, leaving ${money(spendBucket - preview.billsTotal)} for ${preview.daysTotal} days.`}
        </Text>
      </Card>

      {!isEyl ? (
        <Button
          testID="reset-eyl"
          title="Reset to 55 / 20 / 15 / 10"
          variant="ghost"
          onPress={() => {
            haptic.select();
            setPct({ ...EYL });
          }}
        />
      ) : null}
      <Text style={[type.sub, { fontSize: 13 }]}>
        A starting point from You Deserve to Be Rich, not a rule. Giving you log under the Giving category comes out of
        sharing, not your daily number.
      </Text>
    </RouteSheet>
  );
}

function StepBtn({ icon, onPress, testID }: { icon: 'add' | 'remove'; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={icon === 'add' ? 'More' : 'Less'} onPress={onPress} hitSlop={6} style={styles.stepBtn}>
      <Ionicons name={icon} size={18} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  dot: { width: 12, height: 12, borderRadius: 6 },
  amount: { width: 72, textAlign: 'right', fontSize: 16, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  stepper: { flexDirection: 'row', gap: 4 },
  stepBtn: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  big: { fontSize: 20, fontWeight: '800', color: colors.ink },
});
