import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MascotSays, Mood } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { Button, Card, Field, IconCircle, Label, Money } from '../components/ui';
import { centsToInput, diffDays, fmt, parseCents, shortDate, uid } from '../lib/budget';
import {
  Business as BusinessT,
  businessMetrics,
  DEFAULT_TAX_RATE,
  Customer,
  lifetimeValue,
  moveCustomer,
  newBusiness,
  Table,
  TABLES,
  taxSummary,
} from '../lib/business';
import { haptic } from '../lib/haptics';
import { usePage } from '../lib/layout';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const DAY = 86400000;
const openLead = (id?: string, params: Record<string, string> = {}) =>
  router.push({ pathname: '/lead', params: id ? { id, ...params } : params });

export function Business() {
  const { state, updateBusiness } = useStore();
  const [editing, setEditing] = useState(false);
  if (!state.business || editing) {
    return (
      <Setup
        initial={state.business}
        onSave={(name, offer, priceCents) => {
          if (state.business) updateBusiness((b) => ({ ...b, name, offer, priceCents }));
          else updateBusiness(newBusiness(name, offer, priceCents));
          haptic.success();
          setEditing(false);
        }}
        onCancel={state.business ? () => setEditing(false) : undefined}
      />
    );
  }
  return <Pipeline business={state.business} onEdit={() => setEditing(true)} />;
}

function Setup({
  initial,
  onSave,
  onCancel,
}: {
  initial: BusinessT | null;
  onSave: (name: string, offer: string, priceCents: number) => void;
  onCancel?: () => void;
}) {
  const { state } = useStore();
  const page = usePage();
  const [name, setName] = useState(initial?.name ?? '');
  const [offer, setOffer] = useState(initial?.offer ?? '');
  const [price, setPrice] = useState(centsToInput(initial?.priceCents ?? 0));
  return (
    <ScrollView contentContainerStyle={[styles.body, page]} keyboardShouldPersistTaps="handled">
      <View>
        <Text style={type.sub}>Business mode</Text>
        <Text style={type.title}>{initial ? 'Edit your business' : 'Make money, not just save it'}</Text>
      </View>
      {!initial ? (
        <MascotSays
          mood="wave"
          message="Track every step from first ad to repeat customer, and see what you actually keep."
        />
      ) : null}
      <Card style={{ gap: space.md }}>
        <Field label="Business name" value={name} onChangeText={setName} placeholder="Glow Lashes" testID="biz-name" maxLength={40} />
        <Field label="What you sell" value={offer} onChangeText={setOffer} placeholder="Lash sets and refills" testID="biz-offer" maxLength={60} />
        <Field
          label="Typical price"
          prefix={state.settings.currency}
          value={price}
          onChangeText={setPrice}
          placeholder="0"
          keyboardType="decimal-pad"
          testID="biz-price"
        />
      </Card>
      {!initial ? (
        <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: colors.greenSoft }}>
          <Ionicons name="flask-outline" size={22} color={colors.accent} />
          <Text style={[type.sub, { flex: 1, color: colors.ink }]}>
            Starting out? Treat your first ten customers as a test. Revenue is not profit, so watch what is left after
            marketing and delivery.
          </Text>
        </Card>
      ) : null}
      <Button
        testID="biz-save"
        title={initial ? 'Save' : 'Start business mode'}
        disabled={!name.trim()}
        onPress={() => onSave(name.trim(), offer.trim(), parseCents(price))}
      />
      {onCancel ? <Button title="Cancel" variant="ghost" onPress={onCancel} /> : null}
    </ScrollView>
  );
}

function Pipeline({ business: b, onEdit }: { business: BusinessT; onEdit: () => void }) {
  const { state, updateBusiness } = useStore();
  const page = usePage();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const [period, setPeriod] = useState<'30' | 'all'>('30');
  const [table, setTable] = useState<Table>('sales');
  const [bounce, setBounce] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [since] = useState(() => Date.now() - 30 * DAY);
  const m = businessMetrics(b, period === '30' ? since : 0);
  const all = businessMetrics(b);

  const update = (id: string, change: (c: Customer) => Customer) =>
    updateBusiness((x) => ({ ...x, customers: x.customers.map((c) => (c.id === id ? change(c) : c)) }));
  const celebrate = (text: string) => {
    haptic.success();
    setBounce((n) => n + 1);
    setFlash(text);
  };

  const mood: Mood = flash ? 'cheer' : m.profit < 0 ? 'worried' : 'happy';
  const message =
    flash ??
    (m.spent === 0 && m.revenue === 0
      ? 'Log what you spend on marketing and add your first lead. I will do the maths.'
      : m.spent > 0
        ? `Every ${money(100)} on marketing brought back ${money(Math.round(m.returnPerDollar * 100))}. You kept ${money(m.profit)}.`
        : `You made ${money(m.revenue)} and kept ${money(m.profit)}.`);

  return (
    <ScrollView contentContainerStyle={[styles.body, page]} showsVerticalScrollIndicator={false}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={type.sub}>Business mode</Text>
          <Text style={type.title} numberOfLines={1}>
            {b.name}
          </Text>
        </View>
        <Pressable testID="biz-edit" accessibilityRole="button" accessibilityLabel="Edit business" onPress={onEdit} hitSlop={10} style={styles.iconBtn}>
          <Ionicons name="create-outline" size={20} color={colors.ink} />
        </Pressable>
      </View>

      <MascotSays mood={mood} message={message} bounceKey={bounce} onPress={() => setFlash(null)} />

      <View style={styles.periods}>
        {(
          [
            ['30', 'Last 30 days'],
            ['all', 'All time'],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            testID={`period-${id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: period === id }}
            onPress={() => {
              haptic.select();
              setPeriod(id);
            }}
            style={[styles.period, period === id && styles.periodOn]}
          >
            <Text style={[styles.periodText, period === id && { color: colors.onStrong }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <FadeInUp style={styles.hero}>
        <Text style={[type.label, { color: m.profit < 0 ? colors.coral : colors.lime }]}>Profit</Text>
        <View testID="biz-profit">
          <Money cents={m.profit} currency={currency} size={46} color={colors.onStrong} />
        </View>
        <View style={{ alignSelf: 'stretch', gap: 8, marginTop: space.sm }}>
          <HeroLine label="Revenue" value={money(m.revenue)} />
          <HeroLine label="Marketing" value={(m.spent ? '-' : '') + money(m.spent)} />
          <HeroLine label="Delivery costs" value={(m.delivery ? '-' : '') + money(m.delivery)} />
        </View>
      </FadeInUp>

      <FadeInUp delay={80} style={{ gap: space.sm }}>
        <Label>Your pipeline</Label>
        <View testID="pipeline" style={styles.funnelRow}>
          {[
            { label: 'Spent', value: money(m.spent) },
            { label: 'Leads', value: `${m.leads}` },
            { label: 'Sales', value: `${m.won}` },
            { label: 'Onboarded', value: `${m.onboarded}` },
            { label: 'Delivered', value: `${m.delivered}` },
          ].map((f) => (
            <View key={f.label} style={styles.funnel} accessible accessibilityLabel={`${f.label}: ${f.value}`}>
              <Text style={styles.funnelValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
                {f.value}
              </Text>
              <Text style={styles.funnelLabel} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
                {f.label}
              </Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Ratio label="Cost per sale" value={m.won ? money(m.costPerSale) : '-'} />
          <Ratio label="Close rate" value={m.leads ? `${Math.round(m.closeRate * 100)}%` : '-'} />
          <Ratio label={`Back per ${currency}1`} value={m.spent ? `${currency}${m.returnPerDollar.toFixed(2)}` : '-'} />
        </View>
      </FadeInUp>

      <OwnerPay business={b} profit30={businessMetrics(b, since).profit} />
      <TaxCard business={b} />

      <Pressable
        testID="open-ready"
        accessibilityRole="button"
        accessibilityLabel="Ready to go full-time?"
        onPress={() => router.push('/ready')}
        style={({ pressed }) => [styles.ready, pressed && { opacity: 0.8 }]}
      >
        <IconCircle icon="rocket-outline" size={44} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>Ready to go full-time?</Text>
          <Text style={type.sub}>Six checks before you leave a paycheck behind.</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </Pressable>

      <View style={styles.tabs}>
        {TABLES.map((t) => {
          const on = t.id === table;
          return (
            <Pressable
              key={t.id}
              testID={`table-${t.id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => {
                haptic.select();
                setTable(t.id);
              }}
              style={[styles.tab, on && styles.tabOn]}
            >
              <Ionicons name={t.icon} size={16} color={on ? colors.onStrong : colors.ink} />
              <Text style={[styles.tabText, on && { color: colors.onStrong }]}>{t.label}</Text>
              <View style={[styles.count, on && { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
                <Text style={[styles.countText, on && { color: colors.onStrong }]}>{all.stages[t.id]}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={[type.sub, { marginTop: -space.sm }]}>{TABLES.find((t) => t.id === table)!.blurb}</Text>

      {table === 'marketing' ? <MarketingTable business={b} money={money} metrics={m} /> : null}
      {table === 'sales' ? (
        <StageList
          business={b}
          stage="sales"
          empty="No open leads. Add someone who showed interest."
          add={{ label: 'Add lead', onPress: () => openLead() }}
          meta={(c) => `${c.source} · ${money(c.valueCents)} · ${ageText(c.createdAt)}`}
          actions={(c) => [
            {
              label: 'Lost',
              tone: 'ghost',
              onPress: () => {
                haptic.thud();
                update(c.id, (x) => moveCustomer(x, 'lost'));
              },
            },
            {
              label: 'Won',
              onPress: () => {
                update(c.id, (x) => ({
                  ...moveCustomer(x, 'onboarding'),
                  payments: x.valueCents > 0 ? [...x.payments, { id: uid(), amountCents: x.valueCents, ts: Date.now(), note: 'First sale' }] : x.payments,
                }));
                celebrate(`Sale! ${c.name} is in for ${money(c.valueCents)}. Time to onboard them.`);
              },
            },
          ]}
          footer={all.stages.lost ? `${all.stages.lost} lost so far. Every no teaches you something.` : undefined}
        />
      ) : null}
      {table === 'onboarding' ? (
        <StageList
          business={b}
          stage="onboarding"
          empty="Nobody to onboard. Win a sale and they land here."
          meta={(c) => `${c.done.filter(Boolean).length} of ${b.steps.length} steps done`}
          extra={(c) => (
            <View style={styles.steps}>
              {b.steps.map((step, i) => {
                const done = !!c.done[i];
                return (
                  <Pressable
                    key={step}
                    testID={`step-${c.id}-${i}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done }}
                    onPress={() => {
                      haptic.select();
                      update(c.id, (x) => {
                        const next = [...x.done];
                        next[i] = !done;
                        return { ...x, done: next };
                      });
                    }}
                    style={styles.step}
                  >
                    <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={done ? colors.accent : colors.faint} />
                    <Text style={[type.body, { fontSize: 15 }, done && { color: colors.sub, textDecorationLine: 'line-through' }]}>{step}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          actions={(c) => [
            {
              label: 'Start the work',
              disabled: c.done.filter(Boolean).length < b.steps.length,
              onPress: () => {
                update(c.id, (x) => moveCustomer(x, 'fulfillment'));
                celebrate(`${c.name} is onboarded. On to the work.`);
              },
            },
          ]}
        />
      ) : null}
      {table === 'fulfillment' ? (
        <StageList
          business={b}
          stage="fulfillment"
          empty="No work in progress right now."
          meta={(c) => `Started ${c.onboardedAt ? ageText(c.onboardedAt) : 'recently'} · ${money(lifetimeValue(c))} paid`}
          actions={(c) => [
            {
              label: 'Delivered',
              onPress: () => {
                update(c.id, (x) => moveCustomer(x, 'retention'));
                celebrate(`Delivered for ${c.name}. I'll remind you to check in next month.`);
              },
            },
          ]}
        />
      ) : null}
      {table === 'retention' ? (
        <StageList
          business={b}
          stage="retention"
          empty="Customers land here after you deliver. Keep them coming back."
          meta={(c) => {
            const due = c.checkinAt ?? 0;
            const d = diffDays(new Date(), new Date(due));
            return `${money(lifetimeValue(c))} lifetime · ${d <= 0 ? 'check in now' : `check in ${shortDate(new Date(due))}`}`;
          }}
          alert={(c) => (c.checkinAt ?? 0) <= Date.now()}
          actions={(c) => [
            {
              label: 'Referral',
              tone: 'ghost',
              onPress: () => openLead(undefined, { referrer: c.name }),
            },
            {
              label: 'Checked in',
              tone: 'ghost',
              onPress: () => {
                haptic.select();
                update(c.id, (x) => ({ ...x, checkinAt: Date.now() + 30 * DAY }));
              },
            },
            {
              label: 'Sold again',
              onPress: () => {
                const amount = c.valueCents || b.priceCents;
                update(c.id, (x) => ({
                  ...x,
                  stage: 'fulfillment',
                  payments: amount > 0 ? [...x.payments, { id: uid(), amountCents: amount, ts: Date.now(), note: 'Repeat sale' }] : x.payments,
                }));
                celebrate(`Repeat sale from ${c.name}. Repeat customers cost nothing to find.`);
              },
            },
          ]}
        />
      ) : null}
    </ScrollView>
  );
}

/** Pay yourself from the business: a monthly income source that feeds the daily number. */
function OwnerPay({ business: b, profit30 }: { business: BusinessT; profit30: number }) {
  const { state, updateSettings } = useStore();
  const s = state.settings;
  const money = (c: number) => fmt(c, s.currency, { trim: true });
  const src = s.otherIncome.find((x) => x.business);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(src ? centsToInput(src.amountCents) : '');
  const [day, setDay] = useState(src && src.pay.kind === 'monthly' ? src.pay.day : 1);
  const save = () => {
    const next = { id: src?.id ?? uid(), name: `${b.name} owner's pay`, amountCents: parseCents(amount), pay: { kind: 'monthly' as const, day }, business: true };
    updateSettings({ otherIncome: [...s.otherIncome.filter((x) => !x.business), ...(next.amountCents > 0 ? [next] : [])] });
    haptic.success();
    setOpen(false);
  };
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <IconCircle icon="wallet-outline" size={44} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>{src ? `You pay yourself ${money(src.amountCents)} a month` : 'Pay yourself from the business'}</Text>
          <Text style={type.sub}>{src ? 'Added to your daily number on payday.' : 'Turn profit into income your daily number can use.'}</Text>
        </View>
        <Pressable testID="owner-pay-edit" accessibilityRole="button" onPress={() => setOpen(!open)} hitSlop={10}>
          <Ionicons name={open ? 'chevron-up' : 'create-outline'} size={20} color={colors.ink} />
        </Pressable>
      </View>
      {src && Math.round(profit30 * (1 - (b.taxRate ?? DEFAULT_TAX_RATE) / 100)) < src.amountCents ? (
        <Text style={[type.sub, { fontSize: 13, color: colors.coral }]}>
          Profit in the last 30 days was {money(profit30)}, {money(Math.max(0, Math.round(profit30 * (1 - (b.taxRate ?? DEFAULT_TAX_RATE) / 100))))} after
          putting away taxes. That is less than you pay yourself, so lower it until sales catch up.
        </Text>
      ) : null}
      {open ? (
        <View style={{ gap: space.sm }}>
          <Field label="Each month" prefix={s.currency} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" testID="owner-pay-amount" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[1, 15, 31].map((dd) => (
              <Pressable key={dd} accessibilityRole="radio" accessibilityState={{ checked: day === dd }} onPress={() => setDay(dd)} style={[styles.period, day === dd && styles.periodOn, { borderWidth: 1.5, borderColor: colors.line }]}>
                <Text style={[styles.periodText, day === dd && { color: colors.onStrong }]}>{dd === 31 ? 'Last day' : dd === 1 ? 'On the 1st' : 'On the 15th'}</Text>
              </Pressable>
            ))}
          </View>
          <Button testID="owner-pay-save" title={parseCents(amount) > 0 ? 'Save' : src ? 'Stop paying myself' : 'Save'} onPress={save} />
        </View>
      ) : null}
    </Card>
  );
}

const TAX_RATES = [15, 20, 25, 30, 35];

/** Hold back part of each profit for taxes, log what you have paid, and see the next due date. */
function TaxCard({ business: b }: { business: BusinessT }) {
  const { state, updateBusiness } = useStore();
  const currency = state.settings.currency;
  const money = (c: number) => fmt(c, currency, { trim: true });
  const t = taxSummary(b);
  const [pay, setPay] = useState('');
  const us = currency === '$';
  const daysToNext = diffDays(new Date(), t.next.date);
  return (
    <Card testID="tax-card" style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <IconCircle icon="document-text-outline" size={44} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { fontWeight: '700' }]}>Taxes for {t.year}</Text>
          <Text style={type.sub}>Hold back {t.rate}% of profit so tax time is not a surprise.</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={styles.taxStat}>
          <Text testID="tax-left" style={styles.taxValue}>{money(t.left)}</Text>
          <Text style={[type.sub, { fontSize: 12 }]}>to put away or pay</Text>
        </View>
        <View style={styles.taxStat}>
          <Text style={styles.taxValue}>{money(t.paid)}</Text>
          <Text style={[type.sub, { fontSize: 12 }]}>paid so far</Text>
        </View>
      </View>
      <Text style={[type.sub, { fontSize: 13 }]}>
        {money(Math.max(0, t.profit))} profit this year × {t.rate}% = {money(t.owed)}.
        {us && t.left > 0
          ? ` Next estimated payment (${t.next.label}) is due ${shortDate(t.next.date)}${daysToNext <= 30 ? `, in ${daysToNext} ${daysToNext === 1 ? 'day' : 'days'}` : ''}.`
          : ''}
      </Text>
      <View style={styles.taxRates}>
        {TAX_RATES.map((r) => (
          <Pressable
            key={r}
            testID={`tax-rate-${r}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: t.rate === r }}
            onPress={() => {
              haptic.select();
              updateBusiness((x) => ({ ...x, taxRate: r }));
            }}
            style={[styles.taxRate, t.rate === r && styles.periodOn]}
          >
            <Text style={[styles.periodText, t.rate === r && { color: colors.onStrong }]}>{r}%</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label="Log a tax payment" prefix={currency} value={pay} onChangeText={setPay} keyboardType="decimal-pad" placeholder="0" testID="tax-pay" />
        </View>
        <Button
          testID="tax-pay-save"
          title="Add"
          disabled={parseCents(pay) <= 0}
          style={{ height: 58, paddingHorizontal: space.lg }}
          onPress={() => {
            updateBusiness((x) => ({ ...x, taxPaid: [...(x.taxPaid ?? []), { id: uid(), amountCents: parseCents(pay), ts: new Date().getTime() }] }));
            setPay('');
            haptic.success();
          }}
        />
      </View>
      <Text style={[type.sub, { fontSize: 12, lineHeight: 17 }]}>
        {us
          ? 'In the US, self-employment tax is about 15% on top of income tax, so 25–30% covers most people. Keep it in a separate savings account. A tax professional can give you your exact number.'
          : 'Keep it in a separate savings account. Rates and due dates depend on where you live, so check with a tax professional.'}
      </Text>
    </Card>
  );
}

const ageText = (ts: number) => {
  const d = diffDays(new Date(ts), new Date());
  return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

function MarketingTable({
  business: b,
  money,
  metrics: m,
}: {
  business: BusinessT;
  money: (c: number) => string;
  metrics: ReturnType<typeof businessMetrics>;
}) {
  const recent = [...b.spends].sort((a, z) => z.ts - a.ts).slice(0, 5);
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button testID="log-spend" title="Log spend" style={{ flex: 1 }} onPress={() => router.push('/spend')} />
        <Button testID="add-lead-mkt" title="Add lead" variant="ghost" style={{ flex: 1 }} onPress={() => openLead()} />
      </View>
      {m.channels.length === 0 ? (
        <Card>
          <Text style={[type.sub, { textAlign: 'center', paddingVertical: space.md }]}>
            Log what you spend on ads, flyers or events, and tag each lead with where they came from.
          </Text>
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          <View style={[styles.mRow, styles.border]}>
            <Text style={[styles.mHead, { flex: 1.6, textAlign: 'left' }]}>Channel</Text>
            <Text style={styles.mHead}>Spent</Text>
            <Text style={styles.mHead}>Leads</Text>
            <Text style={styles.mHead}>Sales</Text>
            <Text style={styles.mHead}>Per sale</Text>
          </View>
          {m.channels.map((c, i) => (
            <View key={c.channel} style={[styles.mRow, i < m.channels.length - 1 && styles.border]}>
              <Text style={[styles.mCell, { flex: 1.6, textAlign: 'left', fontWeight: '700' }]} numberOfLines={1}>
                {c.channel}
              </Text>
              <Text style={styles.mCell}>{money(c.spent)}</Text>
              <Text style={styles.mCell}>{c.leads}</Text>
              <Text style={styles.mCell}>{c.won}</Text>
              <Text style={[styles.mCell, { fontWeight: '700' }]}>{c.won && c.spent ? money(Math.round(c.spent / c.won)) : '-'}</Text>
            </View>
          ))}
        </Card>
      )}
      {recent.length ? (
        <View style={{ gap: space.sm }}>
          <Label>Recent spend</Label>
          <Card style={{ paddingVertical: 4 }}>
            {recent.map((s, i) => (
              <View key={s.id} style={[styles.row, i < recent.length - 1 && styles.border]}>
                <IconCircle icon="megaphone-outline" size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '600' }]}>{s.channel}</Text>
                  <Text style={type.sub}>
                    {shortDate(new Date(s.ts))}
                    {s.note ? ` · ${s.note}` : ''}
                  </Text>
                </View>
                <Text style={styles.amount}>{money(s.amountCents)}</Text>
              </View>
            ))}
          </Card>
        </View>
      ) : null}
    </View>
  );
}

type Action = { label: string; onPress: () => void; tone?: 'ghost'; disabled?: boolean };

function StageList({
  business: b,
  stage,
  empty,
  meta,
  actions,
  extra,
  add,
  alert,
  footer,
}: {
  business: BusinessT;
  stage: Customer['stage'];
  empty: string;
  meta: (c: Customer) => string;
  actions: (c: Customer) => Action[];
  extra?: (c: Customer) => React.ReactNode;
  add?: { label: string; onPress: () => void };
  alert?: (c: Customer) => boolean;
  footer?: string;
}) {
  const rows = b.customers.filter((c) => c.stage === stage).sort((a, z) => z.createdAt - a.createdAt);
  return (
    <View style={{ gap: space.md }}>
      {add ? <Button testID={`add-${stage}`} title={add.label} onPress={add.onPress} /> : null}
      {rows.length === 0 ? (
        <Card>
          <Text style={[type.sub, { textAlign: 'center', paddingVertical: space.md }]}>{empty}</Text>
        </Card>
      ) : (
        rows.map((c) => (
          <FadeInUp key={c.id}>
            <Card style={{ gap: space.sm }}>
              <Pressable
                testID={`customer-${c.name}`}
                accessibilityRole="button"
                accessibilityLabel={`Open ${c.name}`}
                onPress={() => openLead(c.id)}
                style={styles.row}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{c.name.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { fontWeight: '700' }]}>{c.name}</Text>
                  <Text style={[type.sub, alert?.(c) && { color: colors.coral, fontWeight: '700' }]}>{meta(c)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.faint} />
              </Pressable>
              {extra?.(c)}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {actions(c).map((a) => (
                  <Pressable
                    key={a.label}
                    testID={`${a.label.toLowerCase().replace(/ /g, '-')}-${c.name}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${a.label}: ${c.name}`}
                    disabled={a.disabled}
                    onPress={a.onPress}
                    style={({ pressed }) => [
                      styles.action,
                      a.tone === 'ghost' ? styles.actionGhost : styles.actionMain,
                      a.disabled && { opacity: 0.35 },
                      pressed && { transform: [{ scale: 0.97 }] },
                    ]}
                  >
                    <Text style={[styles.actionText, a.tone !== 'ghost' && { color: colors.onStrong }]}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          </FadeInUp>
        ))
      )}
      {footer ? <Text style={[type.sub, { textAlign: 'center', fontSize: 13 }]}>{footer}</Text> : null}
    </View>
  );
}

function HeroLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: colors.onStrong, opacity: 0.65, fontSize: 15 }}>{label}</Text>
      <Text style={{ color: colors.onStrong, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

function Ratio({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.ratio}>
      <Text style={styles.ratioValue}>{value}</Text>
      <Text style={[type.sub, { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.lg, paddingBottom: 120 },
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  ready: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md },
  iconBtn: { width: 44, height: 44, borderRadius: 20, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  periods: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.pill, padding: 3, alignSelf: 'flex-start' },
  period: { paddingHorizontal: 14, minHeight: 38, justifyContent: 'center', borderRadius: radius.pill },
  periodOn: { backgroundColor: colors.strong },
  periodText: { fontSize: 13, fontWeight: '700', color: colors.sub },
  hero: { backgroundColor: colors.strong, borderRadius: radius.lg + 6, padding: space.lg, alignItems: 'flex-start', gap: 2 },
  funnelRow: { flexDirection: 'row', gap: 4 },
  funnel: { flex: 1, backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: 4, paddingVertical: 10, alignItems: 'center' },
  funnelValue: { fontSize: 18, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  funnelLabel: { ...type.sub, fontSize: 12 },
  taxStat: { flex: 1, backgroundColor: colors.chip, borderRadius: radius.md, padding: space.sm, gap: 2 },
  taxValue: { fontSize: 20, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  taxRates: { flexDirection: 'row', gap: 6 },
  taxRate: { flex: 1, minHeight: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.line },
  ratio: { flex: 1, backgroundColor: colors.card, borderRadius: radius.md, padding: space.sm, alignItems: 'center' },
  ratioValue: { fontSize: 17, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 6,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tabOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  tabText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  count: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  countText: { fontSize: 12, fontWeight: '800', color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  amount: { fontSize: 16, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 17, fontWeight: '800', color: colors.onLime },
  steps: { gap: 4, paddingLeft: 4 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  action: { flex: 1, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  actionMain: { backgroundColor: colors.strong },
  actionGhost: { borderWidth: 1.5, borderColor: colors.line },
  actionText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  mRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 4 },
  mHead: { flex: 1, fontSize: 11, fontWeight: '700', color: colors.sub, textAlign: 'right', textTransform: 'uppercase' },
  mCell: { flex: 1, fontSize: 14, color: colors.ink, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
