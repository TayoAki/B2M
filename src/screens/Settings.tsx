import React, { useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BillsEditor } from '../components/BillsEditor';
import { CurrencyPicker, PaydayPicker } from '../components/PlanFields';
import { Button, Card, Confirm, Field, Label, Row, SheetHeader } from '../components/ui';
import { APP_NAME, APP_VERSION, PRIVACY_URL, SUPPORT_EMAIL } from '../config';
import { centsToInput, computeBudget, fmt, ordinal, parseCents, toCsv } from '../lib/budget';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

type Sheet = null | 'plan' | 'bills' | 'privacy' | 'how';

export function Settings() {
  const { state, updateSettings, reset } = useStore();
  const { settings } = state;
  const b = computeBudget(state);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState(false);
  const [income, setIncome] = useState('');
  const [savings, setSavings] = useState('');
  const [notice, setNotice] = useState('');

  const openPlan = () => {
    setIncome(centsToInput(settings.incomeCents));
    setSavings(centsToInput(settings.savingsCents));
    setSheet('plan');
  };
  const savePlan = () => {
    updateSettings({ incomeCents: parseCents(income), savingsCents: parseCents(savings) });
    setSheet(null);
  };

  const exportCsv = async () => {
    const csv = toCsv(state);
    if (state.expenses.length === 0) {
      setNotice('There is nothing to export yet.');
      return;
    }
    setNotice('');
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'leftover-expenses.csv';
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    try {
      await Share.share({ title: 'Leftover expenses', message: csv });
    } catch {
      setNotice('Could not open the share sheet. Please try again.');
    }
  };

  const open = (url: string) =>
    Linking.openURL(url).catch(() => setNotice(`Could not open ${url.replace('mailto:', '')}.`));

  return (
    <>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={type.title}>Settings</Text>

        <View style={{ gap: space.sm }}>
          <Label>Your plan</Label>
          <Card style={{ paddingVertical: 4 }}>
            <Row
              testID="row-plan"
              icon="wallet-outline"
              title="Income and payday"
              subtitle={`${fmt(settings.incomeCents, settings.currency, { trim: true })} a month · paid on the ${settings.payday === 31 ? 'last day' : ordinal(settings.payday)}`}
              onPress={openPlan}
            />
            <Row
              testID="row-bills"
              icon="receipt-outline"
              title="Monthly bills"
              subtitle={`${state.bills.length} ${state.bills.length === 1 ? 'bill' : 'bills'} · ${fmt(b.billsTotal, settings.currency, { trim: true })}`}
              onPress={() => setSheet('bills')}
            />
            <Row icon="help-circle-outline" title="How your number is worked out" onPress={() => setSheet('how')} last />
          </Card>
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Your data</Label>
          <Card style={{ paddingVertical: 4 }}>
            <Row icon="download-outline" title="Export expenses as CSV" onPress={exportCsv} />
            <Row icon="lock-closed-outline" title="Privacy policy" onPress={() => setSheet('privacy')} last />
          </Card>
          <Text style={[type.sub, { fontSize: 13 }]}>
            Everything is stored on this device only. There is no account and nothing is uploaded.
          </Text>
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Help</Label>
          <Card style={{ paddingVertical: 4 }}>
            <Row
              icon="mail-outline"
              title="Contact support"
              subtitle={SUPPORT_EMAIL}
              onPress={() => open(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(APP_NAME + ' support')}`)}
              last
            />
          </Card>
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Danger zone</Label>
          <Card style={{ paddingVertical: 4, backgroundColor: colors.coralSoft }}>
            <Row testID="row-delete" icon="trash-outline" title="Delete all my data" danger onPress={() => setConfirm(true)} last />
          </Card>
        </View>

        {notice ? <Text style={[type.sub, { textAlign: 'center', color: colors.coral }]}>{notice}</Text> : null}
        <Text style={styles.footer}>
          {APP_NAME} {APP_VERSION}
          {'\n'}A budgeting aid, not financial advice.
        </Text>
      </ScrollView>

      <Modal visible={sheet === 'plan'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSheet(null)}>
        <SafeAreaView style={styles.sheet}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <SheetHeader title="Income and payday" onClose={() => setSheet(null)} />
            <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
              <Field label="Monthly income" prefix={settings.currency} value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="0" />
              <Field label="Save each month" prefix={settings.currency} value={savings} onChangeText={setSavings} keyboardType="decimal-pad" placeholder="0" />
              <CurrencyPicker value={settings.currency} onChange={(c) => updateSettings({ currency: c })} />
              <PaydayPicker value={settings.payday} onChange={(d) => updateSettings({ payday: d })} />
            </ScrollView>
            <View style={styles.sheetFooter}>
              <Button title="Save" onPress={savePlan} disabled={parseCents(income) <= 0} />
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <Modal visible={sheet === 'bills'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSheet(null)}>
        <SafeAreaView style={styles.sheet}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <SheetHeader title="Monthly bills" onClose={() => setSheet(null)} />
            <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
              <Text style={[type.sub, { fontSize: 15, lineHeight: 22 }]}>
                Bills are set aside before your daily number is worked out. Tap a bill to change or remove it.
              </Text>
              <BillsEditor />
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <Modal visible={sheet === 'how'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSheet(null)}>
        <SafeAreaView style={styles.sheet}>
          <SheetHeader title="How your number works" onClose={() => setSheet(null)} />
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <Card style={{ gap: 12 }}>
              <Line label="Monthly income" value={fmt(settings.incomeCents, settings.currency, { trim: true })} />
              <Line label="Bills" value={'-' + fmt(b.billsTotal, settings.currency, { trim: true })} />
              <Line label="Savings" value={'-' + fmt(settings.savingsCents, settings.currency, { trim: true })} />
              <Line label="Spent so far this cycle" value={'-' + fmt(b.spentCycle - b.spentToday, settings.currency)} />
              <View style={{ height: 1, backgroundColor: colors.line }} />
              <Line label={`Split over ${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'} left`} value={fmt(b.allowanceToday, settings.currency) + ' today'} bold />
            </Card>
            <Text style={styles.para}>
              Each morning Leftover takes what you have left for the cycle and divides it by the days until payday.
              That is your number for the day.
            </Text>
            <Text style={styles.para}>
              Spend less than your number and the difference is shared across the days that remain, so tomorrow goes
              up a little. Spend more and the following days go down a little. You never have to move money between
              categories.
            </Text>
            <Text style={styles.para}>
              Leftover is a planning aid. It does not connect to your bank and it does not provide financial advice.
            </Text>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal visible={sheet === 'privacy'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSheet(null)}>
        <SafeAreaView style={styles.sheet}>
          <SheetHeader title="Privacy policy" onClose={() => setSheet(null)} />
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <Text style={type.h2}>We do not collect your data.</Text>
            <Text style={styles.para}>
              {APP_NAME} stores your income, bills and expenses on your device only. There is no account, no bank
              connection, no advertising and no analytics or tracking. Nothing you enter is sent to us or to anyone
              else.
            </Text>
            <Text style={type.h2}>Export and deletion</Text>
            <Text style={styles.para}>
              You can export your expenses as a CSV file from Settings. You can erase everything at any time with{' '}
              {'"Delete all my data"'}, or by deleting the app.
            </Text>
            <Text style={type.h2}>Backups</Text>
            <Text style={styles.para}>
              If device backups are turned on, your phone may include app data in your own backup. That backup is
              controlled by you and your platform account, not by us.
            </Text>
            <Text style={type.h2}>Contact</Text>
            <Text style={styles.para}>Questions about privacy: {SUPPORT_EMAIL}</Text>
            <Button title="Open the policy on the web" variant="ghost" onPress={() => open(PRIVACY_URL)} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Confirm
        visible={confirm}
        title="Delete all your data?"
        message="This erases your plan, bills and every expense from this device. It cannot be undone."
        confirmLabel="Delete"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          reset();
        }}
      />
    </>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
      <Text style={[type.body, { flex: 1 }, bold && { fontWeight: '700' }]}>{label}</Text>
      <Text style={[type.body, { fontVariant: ['tabular-nums'] }, bold && { fontWeight: '700' }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.md, gap: space.lg, paddingBottom: 120 },
  footer: { ...type.sub, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetBody: { padding: space.md, gap: space.lg, paddingBottom: space.xl },
  sheetFooter: { paddingHorizontal: space.md, paddingBottom: space.md, paddingTop: space.sm },
  para: { ...type.sub, fontSize: 16, lineHeight: 24, color: colors.ink, marginTop: -space.sm },
});
