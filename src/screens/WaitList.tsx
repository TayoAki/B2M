import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MascotSays } from '../components/Mascot';
import { FadeInUp } from '../components/motion';
import { RouteSheet } from '../components/RouteSheet';
import { Button, Card, CategoryIcon, Field, Label } from '../components/ui';
import { fmt, parseCents, shortDate, uid, WishItem } from '../lib/budget';
import { categoryById } from '../lib/categories';
import { haptic } from '../lib/haptics';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

const HOUR = 3600000;
type Tab = 'waiting' | 'bought' | 'skipped';

export const readyAt = (w: WishItem) => w.addedAt + w.waitHours * HOUR;

export function WaitList() {
  const { state, updateWishlist, addExpense, setGoal } = useStore();
  const money = (c: number) => fmt(c, state.settings.currency, { trim: true });
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState<Tab>('waiting');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [hours, setHours] = useState(48);
  const [bounce, setBounce] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const list = state.wishlist;
  const byTab = (t: Tab) => list.filter((w) => w.status === t).sort((a, z) => (z.decidedAt ?? z.addedAt) - (a.decidedAt ?? a.addedAt));
  const saved = byTab('skipped').reduce((s, w) => s + w.amountCents, 0);
  const ready = byTab('waiting').filter((w) => readyAt(w) <= now).length;
  const decide = (w: WishItem, status: 'bought' | 'skipped') =>
    updateWishlist((l) => l.map((x) => (x.id === w.id ? { ...x, status, decidedAt: Date.now() } : x)));

  const add = () => {
    updateWishlist((l) => [
      ...l,
      { id: uid(), name: name.trim(), amountCents: parseCents(price), category: 'shopping', addedAt: Date.now(), waitHours: hours, status: 'waiting' },
    ]);
    setName('');
    setPrice('');
    setNow(Date.now());
    setTab('waiting');
    haptic.success();
    setFlash(`Parked. Ask yourself again in ${hours} hours.`);
  };

  const message =
    flash ??
    (ready
      ? `${ready} ${ready === 1 ? 'thing is' : 'things are'} ready to decide. Still want ${ready === 1 ? 'it' : 'them'}?`
      : saved > 0
        ? `Waiting has saved you ${money(saved)} so far.`
        : 'Want something? Park it here for 48 hours. Most urges pass.');

  return (
    <RouteSheet title="Waiting list">
      <MascotSays compact mood={flash || saved > 0 ? 'cheer' : 'happy'} message={message} bounceKey={bounce} />

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Card style={styles.stat}>
          <Text testID="wait-saved" style={[styles.statValue, { color: colors.accent }]}>
            {money(saved)}
          </Text>
          <Text style={[type.sub, { fontSize: 13 }]}>saved by waiting</Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.statValue}>{byTab('waiting').length}</Text>
          <Text style={[type.sub, { fontSize: 13 }]}>waiting now</Text>
        </Card>
      </View>

      <Card style={{ gap: space.md }}>
        <Label>Park something</Label>
        <Field value={name} onChangeText={setName} placeholder="New sneakers" testID="wish-name" maxLength={40} />
        <Field prefix={state.settings.currency} value={price} onChangeText={setPrice} placeholder="0" keyboardType="decimal-pad" testID="wish-price" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[48, 72].map((h) => (
            <Pressable
              key={h}
              testID={`wait-${h}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: hours === h }}
              onPress={() => {
                haptic.select();
                setHours(h);
              }}
              style={[styles.chip, hours === h && styles.chipOn]}
            >
              <Ionicons name="hourglass-outline" size={15} color={hours === h ? colors.onStrong : colors.ink} />
              <Text style={[styles.chipText, hours === h && { color: colors.onStrong }]}>Wait {h} hours</Text>
            </Pressable>
          ))}
        </View>
        <Button testID="wish-add" title="Wait on it" disabled={!name.trim() || parseCents(price) <= 0} onPress={add} />
      </Card>

      <View style={styles.tabs}>
        {(
          [
            ['waiting', 'Waiting'],
            ['bought', 'Bought'],
            ['skipped', 'Skipped'],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            testID={`wish-tab-${id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === id }}
            onPress={() => {
              haptic.select();
              setTab(id);
            }}
            style={[styles.tab, tab === id && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === id && { color: colors.onStrong }]}>
              {label} {byTab(id).length ? `(${byTab(id).length})` : ''}
            </Text>
          </Pressable>
        ))}
      </View>

      {byTab(tab).length === 0 ? (
        <Text style={[type.sub, { textAlign: 'center', paddingVertical: space.md }]}>
          {tab === 'waiting' ? 'Nothing parked right now.' : tab === 'bought' ? 'Nothing bought from here yet.' : 'Nothing skipped yet.'}
        </Text>
      ) : (
        byTab(tab).map((w) => {
          const left = readyAt(w) - now;
          const isReady = left <= 0;
          const elapsed = Math.min(1, (now - w.addedAt) / (w.waitHours * HOUR));
          return (
            <FadeInUp key={w.id}>
              <Card style={{ gap: space.sm }}>
                <View style={styles.row}>
                  <CategoryIcon category={categoryById(w.category)} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.body, { fontWeight: '700' }]}>{w.name}</Text>
                    <Text style={[type.sub, isReady && w.status === 'waiting' && { color: colors.accent, fontWeight: '700' }]}>
                      {w.status === 'waiting'
                        ? isReady
                          ? 'Ready to decide'
                          : `${Math.ceil(left / HOUR)} hours left`
                        : `${w.status === 'bought' ? 'Bought' : 'Skipped'} ${shortDate(new Date(w.decidedAt ?? w.addedAt))}`}
                    </Text>
                  </View>
                  <Text style={styles.amount}>{money(w.amountCents)}</Text>
                </View>
                {w.status === 'waiting' && !isReady ? (
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${Math.max(3, elapsed * 100)}%` }]} />
                  </View>
                ) : null}
                {w.status === 'waiting' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      testID={`skip-${w.name}`}
                      accessibilityRole="button"
                      onPress={() => {
                        decide(w, 'skipped');
                        haptic.success();
                        setBounce((n) => n + 1);
                        setFlash(`Skipped. ${money(w.amountCents)} stays with you.`);
                      }}
                      style={[styles.action, styles.actionGhost]}
                    >
                      <Text style={styles.actionText}>{isReady ? 'Skip it' : "Don't need it"}</Text>
                    </Pressable>
                    {isReady ? (
                      <Pressable
                        testID={`buy-${w.name}`}
                        accessibilityRole="button"
                        onPress={() => {
                          decide(w, 'bought');
                          addExpense({ amountCents: w.amountCents, category: w.category, note: w.name, ts: Date.now() });
                          haptic.press();
                          setFlash(`Logged ${w.name}. You thought it through, enjoy it.`);
                        }}
                        style={[styles.action, styles.actionMain]}
                      >
                        <Text style={[styles.actionText, { color: colors.onStrong }]}>Still want it, buy</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {w.status === 'skipped' && state.goal && !w.toGoal ? (
                  <Pressable
                    testID={`togoal-${w.name}`}
                    accessibilityRole="button"
                    onPress={() => {
                      const g = state.goal!;
                      setGoal({ ...g, deposits: [...g.deposits, { id: uid(), amountCents: w.amountCents, ts: Date.now(), note: `Skipped ${w.name}` }] });
                      updateWishlist((l) => l.map((x) => (x.id === w.id ? { ...x, toGoal: true } : x)));
                      haptic.success();
                      setFlash(`${money(w.amountCents)} moved toward your goal.`);
                    }}
                    style={[styles.action, styles.actionGreen]}
                  >
                    <Text style={[styles.actionText, { color: colors.accent }]}>Put {money(w.amountCents)} toward my goal</Text>
                  </Pressable>
                ) : null}
                {w.toGoal ? <Text style={[type.sub, { fontSize: 13, color: colors.accent }]}>Added to your goal</Text> : null}
              </Card>
            </FadeInUp>
          );
        })
      )}
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, gap: 2 },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  chip: { flex: 1, flexDirection: 'row', gap: 6, height: 42, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  tabs: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: radius.pill, padding: 3 },
  tab: { flex: 1, paddingVertical: 9, borderRadius: radius.pill, alignItems: 'center' },
  tabOn: { backgroundColor: colors.strong },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.sub },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  amount: { fontSize: 17, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.chip, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.lime },
  action: { flex: 1, height: 42, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  actionMain: { backgroundColor: colors.strong },
  actionGhost: { borderWidth: 1.5, borderColor: colors.line },
  actionGreen: { backgroundColor: colors.greenSoft },
  actionText: { fontSize: 14, fontWeight: '700', color: colors.ink },
});
