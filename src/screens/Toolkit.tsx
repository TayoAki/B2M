import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RouteSheet } from '../components/RouteSheet';
import { IconCircle } from '../components/ui';
import { featuresOf, fmt, fundBalance, shortDate, startOfDay } from '../lib/budget';
import { householdView } from '../lib/householdData';
import { IconName } from '../lib/categories';
import { fireSummary } from '../lib/fire';
import { netWorth } from '../lib/networth';
import { debtNow } from '../lib/debts';
import { protectionStatus } from '../lib/protection';
import { portfolioSummary } from '../lib/portfolio';
import { baseline, emergency, givingYear, utilization, yearProgress } from '../lib/tools';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';

export function Toolkit() {
  const { state } = useStore();
  const money = (c: number) => fmt(Math.round(c / 100) * 100, state.settings.currency, { trim: true });
  const s = state.settings;
  const y = yearProgress(state);
  const e = emergency(state);
  const debt = state.tools.debts.reduce((t, d) => t + debtNow(state, d).balance, 0);
  const give = givingYear(state);
  const base = baseline(state);
  const credit = state.tools.credit;
  const f = featuresOf(state.settings);
  const openFunds = state.funds.filter((x) => !x.closedAt);
  const heldFunds = openFunds.reduce((t, x) => t + Math.max(0, fundBalance(state, x).balance), 0);
  const nw = netWorth(state);
  const nextTrip = [...state.trips].filter((t) => t.end >= startOfDay(new Date()).getTime()).sort((a, z) => a.start - z.start)[0];
  const prot = protectionStatus(state);
  const fire = state.tools.fire ? fireSummary(state, state.tools.fire) : null;
  const inv = { holdings: state.portfolio.holdings.length, total: portfolioSummary(state).total };
  const subs = state.bills.filter((b) => b.kind === 'subscription');
  const tools: { href: Href; icon: IconName; title: string; status: string; id: string }[] = [
    { id: 'shortcuts', href: '/shortcuts', icon: 'flash-outline', title: 'Faster logging', status: 'Siri, Shortcuts and the widget' },
    { id: 'funds', href: '/funds', icon: 'layers-outline', title: 'Saving for things', status: openFunds.length ? `${openFunds.length} ${openFunds.length === 1 ? 'fund' : 'funds'} · ${money(heldFunds)} held` : 'A little each paycheck for the big things' },
    { id: 'together', href: '/together', icon: 'people-outline', title: 'Budget together', status: state.household ? (householdView(state.household).partnerName ? `With ${householdView(state.household).partnerName}` : 'Waiting for your partner') : 'Share spending with a partner' },
    { id: 'trips', href: '/trips', icon: 'airplane-outline', title: 'Trips', status: nextTrip ? `${nextTrip.name} · ${shortDate(new Date(nextTrip.start))}` : 'Save up, then spend from its own budget' },
    { id: 'protect', href: '/protect', icon: 'shield-checkmark-outline', title: 'Protection checklist', status: `${prot.done} of ${prot.total} in place` },
    { id: 'networth', href: '/networth', icon: 'stats-chart-outline', title: 'Net worth', status: nw.empty ? 'What you own minus what you owe' : money(nw.net) },
    { id: 'invest', href: '/invest', icon: 'trending-up-outline', title: 'Investing', status: inv.holdings ? `${money(inv.total)} · crypto live` : 'Track crypto, stocks and your 401(k)' },
    { id: 'fire', href: '/fire', icon: 'flame-outline', title: 'FIRE plan', status: fire ? (fire.reached ? 'Number reached' : fire.fiAge !== null ? `Work optional at ${Math.floor(fire.fiAge)}` : `${money(fire.target)} to aim for`) : 'When work becomes optional' },
    { id: 'year', href: '/year', icon: 'map-outline', title: 'Your year', status: y ? `Month ${y.month} · ${y.done} of ${y.total} steps` : 'A 12-month plan, one step at a time' },
    { id: 'split', href: '/split', icon: 'pie-chart-outline', title: 'Money plan', status: s.investCents ? `${money(s.investCents)} invested each paycheck` : '55 / 20 / 15 / 10' },
    { id: 'baseline', href: '/baseline', icon: 'calculator-outline', title: 'What your life costs', status: `About ${money(base.beforeTaxYear)} a year, before tax` },
    { id: 'emergency', href: '/emergency', icon: 'umbrella-outline', title: 'Emergency fund', status: e.months < 0.05 ? 'Not started yet' : `${e.months.toFixed(1)} of 6 months saved` },
    { id: 'debts', href: '/debts', icon: 'card-outline', title: 'Debts', status: debt ? `${money(debt)} to pay off` : 'List what you owe' },
    { id: 'credit', href: '/credit', icon: 'speedometer-outline', title: 'Credit habits', status: credit.scores.length ? `Score ${credit.scores[credit.scores.length - 1].score}` : credit.limitCents ? `${Math.round(utilization(state) * 100)}% of limits used` : 'Five habits that move your score' },
    { id: 'giving', href: '/giving', icon: 'gift-outline', title: 'Sharing', status: give.limit ? `${money(Math.max(0, give.left))} left to give this year` : 'Set a giving limit' },
    { id: 'windfall', href: '/windfall', icon: 'cash-outline', title: 'Windfall plan', status: 'Bonus or refund? Give it a job first' },
    { id: 'checkin', href: '/checkin', icon: 'calendar-outline', title: 'Weekly check-in', status: 'Thirty seconds to look back' },
    { id: 'audit', href: '/audit', icon: 'cut-outline', title: 'Subscription check', status: subs.length ? `${subs.length} ${subs.length === 1 ? 'subscription' : 'subscriptions'}` : 'Nothing to check yet' },
    { id: 'wait', href: '/wait', icon: 'hourglass-outline', title: 'Waiting list', status: `${state.wishlist.filter((w) => w.status === 'waiting').length} waiting` },
  ];
  // Hide the tools for things you have not switched on.
  const off = new Set<string>([...(f.investing ? [] : ['invest', 'fire']), ...(f.travel ? [] : ['trips']), ...(f.together ? [] : ['together'])]);
  const shown = tools.filter((t) => !off.has(t.id));
  return (
    <RouteSheet title="Money toolkit">
      <Text style={[type.sub, { fontSize: 15, lineHeight: 22 }]}>
        Tools from You Deserve to Be Rich for earning more, owing less and keeping more of it.
      </Text>
      <View style={styles.grid}>
        {shown.map((t) => (
          <Pressable
            key={t.id}
            testID={`tool-${t.id}`}
            accessibilityRole="button"
            accessibilityLabel={t.title}
            onPress={() => router.push(t.href)}
            style={({ pressed }) => [styles.tile, pressed && { opacity: 0.75 }]}
          >
            <IconCircle icon={t.icon} size={42} />
            <Text style={[type.body, { fontWeight: '800' }]}>{t.title}</Text>
            <Text style={[type.sub, { fontSize: 13 }]} numberOfLines={2}>
              {t.status}
            </Text>
            <Ionicons name="arrow-forward" size={16} color={colors.faint} style={{ position: 'absolute', right: 12, top: 14 }} />
          </Pressable>
        ))}
      </View>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '48.5%', backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: 6, minHeight: 140 },
});
