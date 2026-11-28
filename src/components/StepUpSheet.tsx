import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import * as M from '../lib/mfa';
import { haptic } from '../lib/haptics';
import { colors, radius, space, type } from '../theme';
import { Button, Field, SheetHeader } from './ui';

type View_ = 'loading' | 'choose' | 'verify' | 'authenticator' | 'codes';

/**
 * Confirms it is you before a bank action. Verifies with the second factor you set up, or helps
 * you set one up the first time (this phone with Face ID, or an authenticator app), then shows
 * the backup codes once.
 */
export function StepUpSheet({ visible, reason, onDone, mode = 'verify' }: { visible: boolean; reason: string; onDone: (ok: boolean) => void; mode?: 'verify' | 'add' }) {
  const [view, setView] = useState<View_>('loading');
  const [status, setStatus] = useState<M.MfaStatus | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [code, setCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [setup, setSetup] = useState<{ key: string; uri: string; qrSvg: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const autoTried = useRef(false);
  const canDevice = M.deviceFactorAvailable();

  const finish = useCallback(
    (ok: boolean) => {
      setCode('');
      setError('');
      setUseBackup(false);
      autoTried.current = false;
      onDone(ok);
    },
    [onDone],
  );
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      haptic.success();
      after?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const deviceVerify = useCallback(() => run(() => M.verifyWithDevice(), () => finish(true)), [finish]);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    (async () => {
      setView('loading');
      try {
        const [s, k] = await Promise.all([M.mfaStatus(), M.hasDeviceKey()]);
        if (!live) return;
        setStatus(s);
        setHasKey(k);
        if (mode === 'verify' && M.isVerified(s)) return finish(true);
        setView(!s.enrolled || mode === 'add' ? 'choose' : 'verify');
        // Face ID straight away when this phone is the way to confirm.
        if (mode === 'verify' && s.enrolled && s.device && k && !autoTried.current) {
          autoTried.current = true;
          deviceVerify();
        }
      } catch (e) {
        if (live) {
          setError(e instanceof Error ? e.message : 'Could not reach Leftover.');
          setView('verify');
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [visible, mode, finish, deviceVerify]);

  const enrolled = (r: { backupCodes?: string[] }) => {
    if (r.backupCodes?.length) {
      setCodes(r.backupCodes);
      setView('codes');
    } else finish(true);
  };

  const body = () => {
    if (view === 'loading') return <ActivityIndicator color={colors.ink} style={{ marginTop: space.xl }} />;

    if (view === 'codes')
      return (
        <View style={{ gap: space.md }}>
          <Text style={type.h2}>Save your backup codes</Text>
          <Text style={type.body}>If you lose this phone, each code works once instead. Keep them somewhere safe, like a password manager.</Text>
          <View testID="mfa-codes" style={styles.codes}>
            {codes.map((c) => (
              <Text key={c} selectable style={styles.code}>
                {c}
              </Text>
            ))}
          </View>
          <Button
            title={Platform.OS === 'web' ? 'Copy codes' : 'Share or save codes'}
            variant="ghost"
            onPress={async () => {
              const text = `Leftover backup codes\n${codes.join('\n')}`;
              if (Platform.OS === 'web') await globalThis.navigator?.clipboard?.writeText(text).catch(() => {});
              else await Share.share({ message: text }).catch(() => {});
            }}
          />
          <Button testID="mfa-codes-done" title="I saved them" onPress={() => finish(true)} />
        </View>
      );

    if (view === 'authenticator' && setup)
      return (
        <View style={{ gap: space.md }}>
          <Text style={type.h2}>Add Leftover to your authenticator</Text>
          <Text style={type.body}>Scan this with Google Authenticator, 1Password, Authy or similar, then type the 6-digit code it shows.</Text>
          <View style={styles.qr}>
            <SvgXml xml={setup.qrSvg} width={200} height={200} />
          </View>
          {Platform.OS !== 'web' ? <Button title="Open my authenticator app" variant="ghost" onPress={() => Linking.openURL(setup.uri).catch(() => setError('No authenticator app found on this phone.'))} /> : null}
          <Text style={[type.sub, { fontSize: 13 }]}>
            Or enter this key by hand: <Text testID="mfa-key" selectable style={{ fontWeight: '700', color: colors.ink }}>{setup.key}</Text>
          </Text>
          <Field testID="mfa-totp-confirm" label="6-digit code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" placeholder="000000" maxLength={6} />
          <Button testID="mfa-totp-confirm-go" title={busy ? 'Checking…' : 'Confirm'} disabled={code.length !== 6 || busy} onPress={() => run(async () => enrolled(await M.confirmAuthenticator(code)))} />
        </View>
      );

    if (view === 'choose')
      return (
        <View style={{ gap: space.md }}>
          <Text style={type.h2}>{mode === 'add' ? 'Add a way to confirm it is you' : 'Protect your bank connection'}</Text>
          <Text style={type.body}>
            {mode === 'add'
              ? 'You can have both. Either one works.'
              : 'Before a bank is connected, Leftover asks for a second step after your email, so nobody with your email alone can reach your bank data.'}
          </Text>
          {canDevice && !(status?.device && hasKey) ? (
            <Pressable
              testID="mfa-choose-device"
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                run(async () => {
                  const r = await M.enrollDevice(Platform.OS === 'ios' ? 'iPhone' : 'Android phone');
                  await M.rememberDeviceKey();
                  enrolled(r);
                })
              }
              style={styles.option}
            >
              <Ionicons name="scan-outline" size={24} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>Use Face ID on this phone</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>Recommended. One glance, nothing to type.</Text>
              </View>
            </Pressable>
          ) : null}
          {!status?.authenticator ? (
            <Pressable
              testID="mfa-choose-authenticator"
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                run(async () => {
                  setSetup(await M.setupAuthenticator());
                  setCode('');
                  setView('authenticator');
                })
              }
              style={styles.option}
            >
              <Ionicons name="keypad-outline" size={24} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[type.body, { fontWeight: '700' }]}>Use an authenticator app</Text>
                <Text style={[type.sub, { fontSize: 13 }]}>A 6-digit code from Google Authenticator, 1Password or similar.</Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      );

    // verify
    const byDevice = !!status?.device && hasKey;
    const byCode = !!status?.authenticator;
    return (
      <View style={{ gap: space.md }}>
        <Text style={type.h2}>Confirm it is you</Text>
        <Text style={type.body}>{reason}</Text>
        {byDevice && !useBackup ? <Button testID="mfa-device-verify" title={busy ? 'Checking…' : 'Confirm with Face ID'} disabled={busy} onPress={deviceVerify} /> : null}
        {(byCode || useBackup || !byDevice) ? (
          <>
            <Field
              testID="mfa-code"
              label={useBackup || !byCode ? 'Backup code' : 'Code from your authenticator app'}
              value={code}
              onChangeText={(t) => setCode(useBackup || !byCode ? t.slice(0, 11) : t.replace(/\D/g, '').slice(0, 6))}
              keyboardType={useBackup || !byCode ? 'default' : 'number-pad'}
              autoCapitalize="none"
              textContentType="oneTimeCode"
              placeholder={useBackup || !byCode ? 'abcde-12345' : '000000'}
            />
            <Button
              testID="mfa-code-go"
              title={busy ? 'Checking…' : 'Confirm'}
              disabled={busy || code.length < 6}
              onPress={() => run(() => (useBackup || !byCode ? M.verifyBackupCode(code) : M.verifyAuthenticator(code)), () => finish(true))}
            />
          </>
        ) : null}
        {!useBackup ? (
          <Pressable testID="mfa-use-backup" accessibilityRole="button" onPress={() => { setUseBackup(true); setCode(''); setError(''); }} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>Use a backup code</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => finish(false)}>
      <SafeAreaView style={styles.wrap}>
        <SheetHeader title="Two-step verification" onClose={() => finish(false)} />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {body()}
          {error ? <Text testID="mfa-error" style={{ color: colors.coral, fontWeight: '600' }}>{error}</Text> : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  body: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, minHeight: 72, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.card },
  qr: { alignSelf: 'center', padding: 12, borderRadius: radius.md, backgroundColor: '#FFFFFF' },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: space.md, borderRadius: radius.md, backgroundColor: colors.card },
  code: { width: '46%', fontSize: 16, fontWeight: '700', color: colors.ink, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
});
