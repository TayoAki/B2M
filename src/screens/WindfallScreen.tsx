import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Chips, Tip } from '../components/bits';
import { MascotSays } from '../components/Mascot';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, Field, Label } from '../components/ui';
import { addDays, fmt, parseCents, shortDate, uid } from '../lib/budget';
import { haptic } from '../lib/haptics';
import { emergency, HIGH_INTEREST, payoffOrder } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const KINDS = ['Bonus', 'Tax refund', 'Gift', 'Inheritance', 'Other'] as const;

export function WindfallScreen() {
  const { state, updateTools, updateSettings, setGoal } = useStore();
  const s = state.settings;
  const money = (c: number) => fmt(c, s.currency, { trim: true });
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<(typeof KINDS)[number]>('Bonus');
  const [tax, setTax] = useState(0);
  const [useDebt, setUseDebt] = useState(true);
  const [useCushion, setUseCushion] = useState(true);
  const [done, setDone] = useState(false);
  const [applied, setApplied] = useState<{ label: string; amountCents: number; icon: React.ComponentProps<typeof Ionicons>['name'] }[]>([]);
  const [bounce, setBounce] = useState(0);

  const gross = parseCents(amount);
  const taxCents = Math.round((gross * tax) / 100);
  let left = gross - taxCents;
  const high = payoffOrder(state.tools.debts).filter((d) => d.apr > HIGH_INTEREST);
  const debtCents = useDebt ? Math.min(left, high.reduce((t, d) => t + d.balanceCents, 0)) : 0;
  left -= debtCents;
  const e = emergency(state);
  const cushionCents = useCushion ? Math.min(left, Math.max(0, e.living * 3 - e.cushion)) : 0;
  left -= cushionCents;
  // Whatever is left follows the money plan, so a windfall does not undo your habits.
  const income = Math.max(1, s.incomeCents);
  const pct = {
    invest: s.investCents / income,
    save: s.savingsCents / income,
    share: s.shareCents / income,
  };
  const hasPlan = pct.invest + pct.save + pct.share > 0;
  const investCents = Math.round(left * (hasPlan ? pct.invest : 0.2));
  const saveCents = Math.round(left * (hasPlan ? pct.save : 0.15));
  const shareCents = Math.round(left * (hasPlan ? pct.share : 0.1));
  const enjoyCents = left - investCents - saveCents - shareCents;
  const parts = [
    { label: 'Set aside for tax', amountCents: taxCents, icon: 'document-text-outline' as const },
    { label: 'High-interest debt', amountCents: debtCents, icon: 'card-outline' as const },
    { label: 'Emergency fund to 3 months', amountCents: cushionCents, icon: 'umbrella-outline' as const },
    { label: 'Invest', amountCents: investCents, icon: 'trending-up' as const },
    { label: state.goal ? 'Toward your goal' : 'Save', amountCents: saveCents, icon: 'flag-outline' as const },
    { label: 'Share', amountCents: shareCents, icon: 'gift-outline' as const },
    { label: 'Enjoy, guilt-free', amountCents: enjoyCents, icon: 'sparkles-outline' as const },
  ].filter((p) => p.amountCents > 0);

  const apply = () => {
    // Pay down the highest-interest debts first.
    let rest = debtCents;
    updateTools((t) => ({
      ...t,
      debts: t.debts
        .slice()
        .sort((a, z) => z.apr - a.apr)
        .map((d) => {
          if (d.apr <= HIGH_INTEREST || rest <= 0) return d;
          const pay = Math.min(rest, d.balanceCents);
          rest -= pay;
          return { ...d, balanceCents: d.balanceCents - pay };
        }),
      windfalls: [...t.windfalls, { id: uid(), kind, amountCents: gross, ts: Date.now(), parts: parts.map(({ label, amountCents }) => ({ label, amountCents })) }],
    }));
    if (state.goal && saveCents > 0) {
      setGoal({ ...state.goal, deposits: [...state.goal.deposits, { id: uid(), amountCents: saveCents, ts: Date.now(), note: `${kind}` }] });
      updateSettings({ cushionCents: s.cushionCents + cushionCents });
    } else {
      updateSettings({ cushionCents: s.cushionCents + cushionCents + saveCents });
    }
    setApplied(parts);
    haptic.success();
    setBounce((n) => n + 1);
    setDone(true);
  };

  return (
    <RouteSheet
      title="Windfall plan"
      footer={
        done ? undefined : (
          <Button testID="windfall-apply" title="Use this plan" disabled={gross <= 0} onPress={apply} />
        )
      }
    >
      <MascotSays
        compact
        mood={done ? 'cheer' : 'happy'}
        bounceKey={bounce}
        message={
          done
            ? 'Done. Debt is smaller, your cushion is bigger, and you still get to enjoy some of it.'
            : 'Big money in? Pause first. Give every dollar a job before you spend any of it.'
        }
      />
      {!done ? (
        <>
          <Field label="How much came in?" prefix={s.currency} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" testID="windfall-amount" />
          <Chips options={KINDS.map((k) => ({ id: k, label: k }))} value={kind} onChange={setKind} testPrefix="windfall-kind" />
          <View style={{ gap: space.xs }}>
            <Label>Tax to set aside</Label>
            <Chips testPrefix="windfall-tax" options={[0, 22, 37].map((t) => ({ id: t, label: t ? `${t}%` : 'None' }))} value={tax} onChange={setTax} />
            <Text style={[type.sub, { fontSize: 13 }]}>
              Bonuses and refunds are usually taxed already. A large gift, inheritance or win may not be: ask a tax professional.
            </Text>
          </View>
          <Card style={styles.pause}>
            <Ionicons name="pause-circle" size={26} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { fontWeight: '700' }]}>Wait 30 days before any big purchase</Text>
              <Text style={type.sub}>Decide on anything large after {shortDate(addDays(new Date(), 30))}.</Text>
            </View>
          </Card>
        </>
      ) : null}

      {gross > 0 ? (
        <View style={{ gap: space.sm }}>
          <Label>{done ? 'Where it went' : 'The plan'}</Label>
          <Card style={{ paddingVertical: 4 }}>
            {(done ? applied : parts).map((p, i, list) => (
              <View key={p.label} style={[styles.row, i < list.length - 1 && styles.border]}>
                <View style={styles.icon}>
                  <Ionicons name={p.icon} size={18} color={colors.ink} />
                </View>
                <Text style={[type.body, { flex: 1, fontWeight: '600' }]}>{p.label}</Text>
                <Text style={styles.amount}>{money(p.amountCents)}</Text>
              </View>
            ))}
          </Card>
          {!done ? (
            <View style={{ gap: 8 }}>
              {high.length ? <Toggle on={useDebt} onPress={() => setUseDebt(!useDebt)} label={`Pay down debt above ${HIGH_INTEREST}% first`} testID="windfall-debt" /> : null}
              {e.living > 0 && e.cushion < e.living * 3 ? (
                <Toggle on={useCushion} onPress={() => setUseCushion(!useCushion)} label="Top up the emergency fund to 3 months" testID="windfall-cushion" />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {state.tools.windfalls.length ? (
        <View style={{ gap: space.sm }}>
          <Label>Past windfalls</Label>
          <Card style={{ paddingVertical: 4 }}>
            {[...state.tools.windfalls].reverse().map((w, i, all) => (
              <View key={w.id} style={[styles.row, i < all.length - 1 && styles.border]}>
                <Text style={[type.body, { flex: 1 }]}>
                  {w.kind} · {shortDate(new Date(w.ts))}
                </Text>
                <Text style={styles.amount}>{money(w.amountCents)}</Text>
              </View>
            ))}
          </Card>
        </View>
      ) : null}
      <Tip>For anything life-changing, talk to a tax professional before you spend, and update your beneficiaries.</Tip>
    </RouteSheet>
  );
}

function Toggle({ on, onPress, label, testID }: { on: boolean; onPress: () => void; label: string; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={styles.toggle}
    >
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={colors.ink} />
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pause: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.warmSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  amount: { fontSize: 16, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.card, borderRadius: radius.md, padding: space.md },
});
