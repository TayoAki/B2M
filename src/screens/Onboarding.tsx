import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAccount } from '../components/Account';
import { BankFill } from '../components/BankFill';
import { Mascot } from '../components/Mascot';
import { NumberSummary } from '../components/NumberSummary';
import { CurrencyPicker, PaySchedulePicker } from '../components/PlanFields';
import { ChooseBudget, SignInForm } from '../components/SignInForm';
import { Button, Field } from '../components/ui';
import { WelcomeSlides } from '../components/WelcomeSlides';
import { parseBackup, pickBackup } from '../lib/backup';
import { joinHousehold } from '../lib/household';
import { centsToInput, parseCents } from '../lib/budget';
import { useWide } from '../lib/layout';
import { useStore } from '../store';
import { colors, radius, space, type } from '../theme';
import { track } from '../lib/analytics';

type StepId = 'welcome' | 'join' | 'pay' | 'number' | 'account';

/**
 * Welcome, your pay, your number. That is all it takes; bills, savings and the rest are offered
 * on Today ("Make your number accurate"). Saving to an account is an optional last step.
 */
export function Onboarding() {
  const { state, updateSettings, restore, updateHousehold } = useStore();
  const account = useAccount();
  const wide = useWide();
  const [restoreError, setRestoreError] = useState('');
  const { settings } = state;
  const [id, setId] = useState<StepId>('welcome');
  const [income, setIncome] = useState(centsToInput(settings.incomeCents));
  const [choosing, setChoosing] = useState(false);
  const [filled, setFilled] = useState(false);
  const next = () => setId('pay');
  const back = () => setId(id === 'account' ? 'number' : id === 'number' ? 'pay' : 'welcome');
  // Opened from a partner's invite link: join first, then your own pay.
  const invite = settings.pendingInvite;
  const [partnerName, setPartnerName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const join = async () => {
    setJoining(true);
    setJoinError('');
    try {
      const h = await joinHousehold(invite ?? '', partnerName);
      updateHousehold(() => h);
      updateSettings({ pendingInvite: undefined, features: { business: false, investing: false, travel: false, together: true } });
      setId('pay');
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : 'Could not join. Try again.');
    } finally {
      setJoining(false);
    }
  };

  const finish = (pulled = false) => {
    track('onboarding_done');
    // Everyday budgeting is always on; the rest starts off, offered later on Today.
    if (pulled) updateSettings({ onboarded: true });
    else updateSettings({ onboarded: true, startedAt: new Date().getTime(), features: settings.features ?? { business: false, investing: false, travel: false, together: false } });
  };
  const toNumber = () => {
    if (!filled) updateSettings({ incomeCents: parseCents(income) });
    setId('number');
  };
  const offerAccount = account.available && account.status !== 'signed-in';
  const step = { welcome: 0, join: 0, pay: 1, number: 2, account: 3 }[id];

  if (id === 'welcome') {
    return (
      <SafeAreaView style={[styles.wrap, { backgroundColor: colors.strong }, wide && styles.wideWrap]}>
        <View style={wide ? styles.wideCol : { flex: 1 }}>
        <StatusBar style="light" />
        <WelcomeSlides />
        <View style={styles.footer}>
          {invite ? (
            <Pressable testID="welcome-join" accessibilityRole="button" onPress={() => setId('join')} style={({ pressed }) => [styles.joinBanner, pressed && { opacity: 0.85 }]}>
              <Ionicons name="people" size={20} color={colors.onStrong} />
              <Text style={{ flex: 1, color: colors.onStrong, fontWeight: '700' }}>Your partner invited you. Join their shared budget</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.onStrong} />
            </Pressable>
          ) : null}
          <Pressable
            testID="get-started"
            accessibilityRole="button"
            accessibilityLabel="Get started"
            onPress={next}
            style={({ pressed }) => [styles.limeButton, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.limeButtonText}>Get started</Text>
          </Pressable>
          <Pressable
            testID="welcome-restore"
            accessibilityRole="button"
            accessibilityLabel="Restore from a backup"
            onPress={async () => {
              try {
                const text = await pickBackup();
                if (text) restore(parseBackup(text).data);
              } catch (e) {
                setRestoreError(e instanceof Error ? e.message : 'Could not read that file.');
              }
            }}
            style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, marginTop: space.xs }}
          >
            <Text style={{ color: colors.onStrong, opacity: 0.75, fontWeight: '600' }}>Restore from a backup</Text>
          </Pressable>
          <Pressable
            testID="welcome-signin"
            accessibilityRole="button"
            accessibilityLabel="I already have an account"
            onPress={() => router.push('/signin')}
            style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md }}
          >
            <Text style={{ color: colors.onStrong, opacity: 0.75, fontWeight: '600' }}>I already have an account</Text>
          </Pressable>
          {restoreError ? <Text style={{ color: colors.coralBright, textAlign: 'center' }}>{restoreError}</Text> : null}
        </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.wrap, wide && styles.wideWrap]}>
      <KeyboardAvoidingView style={wide ? styles.wideCol : { flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </Pressable>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${(step / 2) * 100}%` }]} />
          </View>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Animated.View key={id} entering={FadeInRight.duration(220)} style={{ gap: space.lg }}>
            {id === 'join' && (
              <>
                <Text style={type.title}>Join your partner</Text>
                <Text style={styles.help}>Shared spending shows on both phones. Your own budget stays private.</Text>
                <Field testID="join-name" label="Your first name" value={partnerName} onChangeText={setPartnerName} placeholder="Jordan" maxLength={20} autoFocus />
                {joinError ? <Text style={{ color: colors.coral, fontWeight: '600' }}>{joinError}</Text> : null}
              </>
            )}
            {id === 'pay' && (
              <>
                <Text style={type.title}>What do you take home each paycheck?</Text>
                {!filled ? (
                  <BankFill
                    onDone={() => {
                      setFilled(true);
                      setId('number');
                    }}
                  />
                ) : null}
                <Field
                  label={settings.incomeKind === 'varies' ? 'A paycheck you can count on' : 'After tax, per paycheck'}
                  prefix={settings.currency}
                  value={income}
                  onChangeText={(t) => {
                    setFilled(false);
                    setIncome(t);
                  }}
                  placeholder="1,600"
                  keyboardType="decimal-pad"
                  testID="income"
                />
                <Pressable
                  testID="income-varies"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: settings.incomeKind === 'varies' }}
                  onPress={() => updateSettings({ incomeKind: settings.incomeKind === 'varies' ? 'steady' : 'varies' })}
                  style={styles.varies}
                >
                  <Ionicons name={settings.incomeKind === 'varies' ? 'checkbox' : 'square-outline'} size={22} color={settings.incomeKind === 'varies' ? colors.accent : colors.sub} />
                  <Text style={[type.body, { flex: 1, fontWeight: '600' }]}>
                    {settings.incomeKind === 'varies' ? 'My pay changes. Use a lean paycheck; extra tops up short ones.' : 'My pay changes from paycheck to paycheck'}
                  </Text>
                </Pressable>
                <PaySchedulePicker value={settings.pay} onChange={(pay) => updateSettings({ pay })} />
                <CurrencyPicker value={settings.currency} onChange={(c) => updateSettings({ currency: c })} />
              </>
            )}
            {id === 'number' && (
              <>
                <View style={{ alignItems: 'center', marginBottom: -space.md }}>
                  <Mascot size={120} mood="cheer" onPress={() => {}} />
                </View>
                <Text style={type.title}>Here is your number.</Text>
                <NumberSummary detail={state.bills.length > 0} />
                <Text testID="number-note" style={styles.help}>
                  {state.bills.length ? 'It resets every morning. Spend less today and tomorrow goes up.' : 'Before bills. Add them next, about a minute, and it gets accurate.'}
                </Text>
              </>
            )}
            {id === 'account' &&
              (choosing ? (
                <ChooseBudget onDone={() => finish(true)} />
              ) : (
                <>
                  <Text style={type.title}>Save your plan</Text>
                  <Text style={styles.help}>No password. We email you a code. Use it on any device, and from Claude or ChatGPT.</Text>
                  <SignInForm
                    cta="Email me a code"
                    onSignedIn={(r) => {
                      if (r === 'choose') setChoosing(true);
                      else finish(r === 'pulled');
                    }}
                  />
                </>
              ))}
          </Animated.View>
        </ScrollView>

        <View style={styles.footer}>
          {id === 'join' ? (
            <Button testID="join-go" title={joining ? 'Joining…' : 'Join, then set up my pay'} disabled={joining || !partnerName.trim()} onPress={join} />
          ) : id === 'pay' ? (
            <Button testID="continue" title="Show my number" onPress={toNumber} disabled={parseCents(income) <= 0} />
          ) : id === 'number' ? (
            <>
              <Button testID="continue" title="Start using Leftover" onPress={() => finish()} />
              {offerAccount ? (
                <Pressable testID="save-plan" accessibilityRole="button" onPress={() => setId('account')} style={styles.secondary}>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>Save my plan with email</Text>
                </Pressable>
              ) : null}
            </>
          ) : id === 'account' && !choosing ? (
            <Button testID="continue" variant="ghost" title="Not now" onPress={() => finish()} />
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  varies: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 },
  wrap: { flex: 1, backgroundColor: colors.bg },
  welcome: { flex: 1, padding: space.lg, justifyContent: 'center' },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    transform: [{ rotate: '-3deg' }],
  },
  halo: { marginLeft: space.sm, marginBottom: -6 },
  badgeText: { ...type.label, color: colors.onLime },
  welcomeTitle: { color: colors.onStrong, fontSize: 44, fontWeight: '800', letterSpacing: -1.5, lineHeight: 46 },
  welcomeBody: { color: colors.onStrong, opacity: 0.75, fontSize: 17, lineHeight: 25, marginTop: space.md },
  limeButton: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  limeButtonText: { fontSize: 17, fontWeight: '700', color: colors.onLime },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.md },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.strong },
  body: { padding: space.lg, gap: space.lg, paddingBottom: space.xl },
  help: { ...type.sub, fontSize: 16, lineHeight: 23, marginTop: -space.sm },
  quick: { flexDirection: 'row', gap: space.sm },
  eyl: { padding: space.md, borderRadius: radius.lg, backgroundColor: colors.greenSoft, gap: 4, borderWidth: 1.5, borderColor: colors.greenSoft },
  eylOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  eylTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  eylBody: { ...type.sub, fontSize: 13, lineHeight: 18 },
  quickChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  quickOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  quickPct: { fontSize: 16, fontWeight: '800', color: colors.ink },
  quickAmt: { ...type.sub, fontSize: 13, marginTop: 2 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 58,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  choiceOn: { backgroundColor: colors.strong, borderColor: colors.strong },
  choiceText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.ink },
  skip: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.lg },
  joinBanner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.12)', marginBottom: space.sm },
  // Desktop: a centered column, the page around it in the same color.
  wideWrap: { alignItems: 'center' },
  wideCol: { flex: 1, width: '100%', maxWidth: 480 },
  secondary: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.md, paddingTop: space.sm },
});
