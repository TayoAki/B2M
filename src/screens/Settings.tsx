import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Modal, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAccount } from '../components/Account';
import { Button, Card, Confirm, Label, Row, SheetHeader } from '../components/ui';
import { APP_NAME, APP_VERSION, PRIVACY_URL, SUPPORT_EMAIL, SUPPORT_URL } from '../config';
import { computeBudget, describePay, FEATURE_LIST, featuresOf, fmt, monthlyCost, shortDate, toCsv } from '../lib/budget';
import { parseBackup, pickBackup, shareBackup } from '../lib/backup';
import { useStore } from '../store';
import { colors, space, type } from '../theme';

type Sheet = null | 'privacy' | 'how';

export function Settings() {
  const { state, reset, restore } = useStore();
  const account = useAccount();
  const { settings } = state;
  const b = computeBudget(state);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState('');
  const [pendingRestore, setPendingRestore] = useState<ReturnType<typeof parseBackup> | null>(null);
  const money = (c: number) => fmt(c, settings.currency, { trim: true });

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
          <Label>Account</Label>
          <Card style={{ paddingVertical: 4 }}>
            <Row
              testID="row-account"
              icon={account.status === 'signed-in' ? 'person-circle-outline' : 'log-in-outline'}
              title={account.status === 'signed-in' ? (account.user?.email ?? 'Your account') : 'Sign in'}
              subtitle={account.status === 'signed-in' ? 'Synced to your account' : 'Save your budget to an account'}
              onPress={() => router.push('/account')}
            />
            <Row
              testID="row-connect-ai"
              icon="sparkles-outline"
              title="Connect your AI"
              subtitle="Use your budget from Claude or ChatGPT"
              onPress={() => router.push('/account')}
              last={!account.bank}
            />
            {account.bank ? (
              <Row
                testID="row-bank"
                icon="business-outline"
                title="Connect your bank"
                subtitle="Catch purchases you forgot to log"
                onPress={() => router.push('/bank')}
                last
              />
            ) : null}
          </Card>
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Your plan</Label>
          <Card style={{ paddingVertical: 4 }}>
            <Row
              testID="row-plan"
              icon="wallet-outline"
              title="Paycheck and payday"
              subtitle={`${money(settings.incomeCents)} per paycheck · ${describePay(settings.pay)}`}
              onPress={() => router.push('/plan')}
            />
            <Row
              testID="row-bills"
              icon="receipt-outline"
              title="Bills and subscriptions"
              subtitle={`${state.bills.length} ${state.bills.length === 1 ? 'item' : 'items'} · about ${money(state.bills.reduce((s, x) => s + monthlyCost(x), 0))} a month`}
              onPress={() => router.push('/bills')}
            />
            <Row
              testID="row-categories"
              icon="pricetags-outline"
              title="Spending categories"
              subtitle={(settings.customCategories ?? []).length ? `${(settings.customCategories ?? []).length} of your own` : 'Add your own, hide the ones you do not use'}
              onPress={() => router.push('/categories')}
            />
            <Row icon="help-circle-outline" title="How your number is worked out" onPress={() => setSheet('how')} last />
          </Card>
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Money habits</Label>
          <Card style={{ paddingVertical: 4 }}>
            <Row
              testID="row-notifications"
              icon="notifications-outline"
              title="Notifications and streak"
              subtitle={state.notify.enabled ? `On · daily at ${((state.notify.hour + 11) % 12) + 1}:${String(state.notify.minute).padStart(2, '0')} PM` : 'Off'}
              onPress={() => router.push('/notifications')}
            />
            <Row
              testID="row-shortcuts"
              icon="flash-outline"
              title="Faster logging"
              subtitle="Siri, Shortcuts and the home screen widget"
              onPress={() => router.push('/shortcuts')}
            />
            <Row
              testID="row-features"
              icon="options-outline"
              title="What you want help with"
              subtitle={FEATURE_LIST.filter((x) => featuresOf(settings)[x.id]).map((x) => x.title).join(', ') || 'Everyday budgeting only'}
              onPress={() => router.push('/features')}
            />
            {featuresOf(settings).together ? (
              <Row
                testID="row-together"
                icon="people-outline"
                title="Budget together"
                subtitle={state.household ? 'Shared spending with your partner' : 'Share spending with one person'}
                onPress={() => router.push('/together')}
              />
            ) : null}
            <Row
              testID="row-tools"
              icon="construct-outline"
              title="Money toolkit"
              subtitle="Money plan, check-ins, subscriptions, debts, credit and more"
              onPress={() => router.push('/tools')}
              last
            />
          </Card>
        </View>

        <View style={{ gap: space.sm }}>
          <Label>Your data</Label>
          <Card style={{ paddingVertical: 4 }}>
            <Row
              testID="row-backup"
              icon="cloud-download-outline"
              title="Back up everything"
              subtitle="One file with your plan, bills, goals, business and history"
              onPress={() => shareBackup(state).catch(() => setNotice('Could not create the backup. Please try again.'))}
            />
            <Row
              testID="row-restore"
              icon="refresh-outline"
              title="Restore from a backup"
              onPress={async () => {
                try {
                  const text = await pickBackup();
                  if (!text) return;
                  const parsed = parseBackup(text);
                  setPendingRestore(parsed);
                } catch (e) {
                  setNotice(e instanceof Error ? e.message : 'Could not read that file.');
                }
              }}
            />
            <Row icon="download-outline" title="Export expenses as CSV" onPress={exportCsv} />
            <Row testID="row-help" icon="help-buoy-outline" title="Help and common questions" onPress={() => open(SUPPORT_URL)} />
            <Row icon="lock-closed-outline" title="Privacy policy" onPress={() => setSheet('privacy')} last />
          </Card>
          <Text style={[type.sub, { fontSize: 13 }]}>
            Everything is stored on this device only. There is no account and nothing is uploaded, so keep a backup file somewhere safe.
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

      <Modal visible={sheet === 'how'} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSheet(null)}>
        <SafeAreaView style={styles.sheet}>
          <SheetHeader title="How your number works" onClose={() => setSheet(null)} />
          <ScrollView contentContainerStyle={styles.sheetBody}>
            <Card style={{ gap: 12 }}>
              <Line label="This paycheck" value={money(settings.incomeCents)} />
              <Line label="Paid to you first" value={'-' + money(settings.savingsCents + settings.investCents)} />
              {settings.shareCents > 0 ? <Line label="Set aside to share" value={'-' + money(settings.shareCents)} /> : null}
              <Line label="Bills before next payday" value={'-' + money(b.billsTotal)} />
              {b.plannedTotal > 0 ? <Line label="Saving ahead for bills and trips" value={'-' + money(b.plannedTotal)} /> : null}
              {b.otherIncome.map((o) => (
                <Line key={o.source.id + o.date.getTime()} label={`${o.source.name}, ${shortDate(o.date)}`} value={'+' + money(o.amountCents)} />
              ))}
              {b.received > 0 ? <Line label="Held back last paycheck for these bills" value={'+' + money(b.received)} /> : null}
              {b.holdBack > 0 ? <Line label="Held back for next paycheck's bills" value={'-' + money(b.holdBack)} /> : null}
              {b.carry !== 0 ? <Line label={b.carry < 0 ? 'Overspent last paycheck' : 'Left over from last paycheck'} value={(b.carry > 0 ? '+' : '') + money(b.carry)} /> : null}
              <Line label="Spent so far this paycheck" value={'-' + fmt(b.spentCycle - b.spentToday, settings.currency)} />
              <View style={{ height: 1, backgroundColor: colors.line }} />
              <Line
                label={`Split over ${b.daysLeft} ${b.daysLeft === 1 ? 'day' : 'days'} left`}
                value={fmt(b.allowanceToday, settings.currency) + ' today'}
                bold
              />
            </Card>
            <Text style={styles.para}>
              Your money runs from one payday to the next. Leftover pays you first, then sets aside every bill that is due
              before your next payday. What remains is split across the days until then. That is your number for the day.
            </Text>
            <Text style={styles.para}>
              Spend less than your number and the difference is shared across the days that remain, so tomorrow goes up a
              little. Spend more and the following days go down a little.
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
            <Text style={type.h2}>Your data, your choice.</Text>
            <Text style={styles.para}>
              Without an account, your income, bills, expenses and investments stay on your phone. If you sign in, a copy of
              your budget is saved to your account so it is safe and works on your other devices. There is no advertising,
              no analytics or tracking, and we never sell your data. Ask Nia understands what you type on your phone.
            </Text>
            <Text style={type.h2}>AI apps you connect</Text>
            <Text style={styles.para}>
              AI apps such as Claude or ChatGPT can read your budget only after you sign in there and tap Allow. They can log
              spending only if you turn that on. You can disconnect them any time under Connect your AI, and {'"Delete my account"'}
              removes the account, its copy of your budget and every connection.
            </Text>
            <Text style={type.h2}>Live crypto prices</Text>
            <Text style={styles.para}>
              If you add crypto, the app asks our price server for the current price of those coins. It sends only the coin
              names and your currency, never how much you hold. Stock prices and account values are the ones you type.
            </Text>
            <Text style={type.h2}>Budgeting together</Text>
            <Text style={styles.para}>
              If you share a budget, shared spending, notes and settle-ups go through our server, end-to-end encrypted with
              a key that only exists in your invite code. We cannot read them. You can delete them for both of you at any
              time.
            </Text>
            <Text style={type.h2}>Reminders</Text>
            <Text style={styles.para}>
              If you turn on reminders, they are scheduled on your phone by the app itself. No push service or server is
              involved, and you can change or turn them off in Settings at any time.
            </Text>
            <Text style={type.h2}>Export and deletion</Text>
            <Text style={styles.para}>
              You can export your expenses as a CSV file from Settings. You can erase everything at any time with{' '}
              {'"Delete all my data"'}, or by deleting the app.
            </Text>
            <Text style={type.h2}>Backups</Text>
            <Text style={styles.para}>
              {'"Back up everything" creates a file with all your data for you to keep wherever you choose. We never receive it. '}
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
        visible={!!pendingRestore}
        title="Restore this backup?"
        message={`This replaces everything on this phone with the backup${pendingRestore?.exportedAt ? ` from ${shortDate(new Date(pendingRestore.exportedAt))}` : ''}. It cannot be undone.`}
        confirmLabel="Restore"
        onCancel={() => setPendingRestore(null)}
        onConfirm={() => {
          if (pendingRestore) restore(pendingRestore.data);
          setPendingRestore(null);
          setNotice('Backup restored.');
        }}
      />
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
  para: { ...type.sub, fontSize: 16, lineHeight: 24, color: colors.ink, marginTop: -space.sm },
});
