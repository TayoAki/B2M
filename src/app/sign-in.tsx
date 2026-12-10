import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button, Display, Screen, Small } from '../components/ui';
import { appleSignIn, makeBackup, mergeBackup, sendCode, uploadBackup, verifyCode, type SignInResult } from '../lib/account';
import { useStore } from '../lib/store';
import { c, radius, space } from '../theme';

const ERRORS: Record<string, string> = {
  bad_email: 'Enter a valid email address.',
  wrong_code: "That code isn't right. Check the email and try again.",
  expired: 'That code has expired. Send a new one.',
  too_many_attempts: 'Too many wrong codes. Send a new one.',
  too_many_codes: "You've asked for a lot of codes. Try again in an hour.",
  email_failed: "We couldn't send the email just now. Try again in a minute.",
  accounts_off: "Accounts aren't available right now. You can keep using the app without one.",
  bad_token: 'Sign in with Apple did not work. Try again, or use your email.',
  no_email: 'Apple did not share an email. Use your email instead, or remove Nyoni Couture from Apple ID settings and try again.',
  offline: 'Check your connection and try again.',
};
const message = (reason?: string) => ERRORS[reason || ''] || 'Something went wrong. Try again.';

export default function SignIn() {
  const { installId, units, ownProfile: profile, designs, saved, setAccount, applySynced, onboarded } = useStore();
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(0);
  const [result, setResult] = useState<{ email: string; isNew: boolean } | null>(null);
  const [apple, setApple] = useState(false);
  const [cameFromApp] = useState(onboarded);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setApple).catch(() => {});
  }, []);
  useEffect(() => {
    if (step !== 'code') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);

  const done = async (r: SignInResult) => {
    if (!r.ok) {
      setError(message(r.reason));
      return;
    }
    setAccount(r.account);
    const merged = mergeBackup({ units, profile, designs, saved }, r.backup);
    applySynced(merged);
    await uploadBackup(makeBackup(merged.units, merged.profile, merged.designs, merged.saved));
    setResult({ email: r.account.email, isNew: r.isNew });
    setStep('done');
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    const r = await sendCode(email);
    setBusy(false);
    if (!r.ok) return setError(message(r.reason));
    setSentAt(Date.now());
    setNow(Date.now());
    setCode('');
    setStep('code');
  };

  const verify = async (value = code) => {
    setBusy(true);
    setError(null);
    const r = await verifyCode(email, value, installId);
    setBusy(false);
    await done(r);
  };

  const withApple = async () => {
    setError(null);
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!cred.identityToken) return setError(message('bad_token'));
      setBusy(true);
      const r = await appleSignIn(cred.identityToken, cred.fullName?.givenName ?? '', cred.fullName?.familyName ?? '', installId);
      setBusy(false);
      await done(r);
    } catch (e: any) {
      setBusy(false);
      if (e?.code !== 'ERR_REQUEST_CANCELED') setError(message('bad_token'));
    }
  };

  // Signed in from Settings or a prompt: go back. From the welcome screen: go to the restored
  // sizes, or on to the basics if the account has none yet.
  const finishUp = () => {
    if (cameFromApp && router.canGoBack()) return router.back();
    if (onboarded) {
      if (router.canDismiss()) router.dismissAll();
      router.replace('/(tabs)');
    } else router.replace('/basics');
  };

  if (step === 'done' && result) {
    return (
      <Screen footer={<Button label="Done" onPress={finishUp} />}>
        <Display>{result.isNew ? 'Account created' : "You're signed in"}</Display>
        <Body style={{ marginTop: space.sm }}>
          {result.email} is your Nyoni Couture account, the same one you use on nyonicouture.com. Your sizes and
          suit designs are saved to it, so they come back on any phone you sign in on.
        </Body>
        {result.isNew && (
          <Small style={{ marginTop: space.md, fontSize: 14 }}>
            To sign in on the website with a password, use &quot;Lost your password?&quot; on nyonicouture.com to set one.
          </Small>
        )}
      </Screen>
    );
  }

  const wait = Math.max(0, 30 - Math.floor((now - sentAt) / 1000));
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        back
        footer={
          step === 'email' ? (
            <Button label={busy ? 'Sending…' : 'Email me a code'} onPress={send} disabled={busy || !/\S+@\S+\.\S+/.test(email)} />
          ) : (
            <>
              <Button label={busy ? 'Checking…' : 'Sign in'} onPress={() => verify()} disabled={busy || code.length !== 6} />
              <Button kind="ghost" label={wait ? `Send a new code in ${wait}s` : 'Send a new code'} onPress={send} disabled={busy || wait > 0} />
            </>
          )
        }>
        <Display>{step === 'email' ? 'Sign in or create an account' : 'Check your email'}</Display>
        <Body style={{ marginTop: space.sm }}>
          {step === 'email'
            ? 'Use the email from your Nyoni Couture account, or a new one. We save your sizes and designs to it, and send order updates for purchases in store, online and in the app.'
            : `We sent a 6-digit code to ${email.trim().toLowerCase()}. It works for 10 minutes.`}
        </Body>

        {step === 'email' && apple && (
          <View style={{ marginTop: space.lg }}>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={radius.pill}
              style={{ height: 52 }}
              onPress={withApple}
            />
            <Small style={{ textAlign: 'center', marginTop: space.md }}>or use your email</Small>
          </View>
        )}

        {step === 'email' ? (
          <TextInput
            accessibilityLabel="Email"
            value={email}
            onChangeText={(t) => (setEmail(t), setError(null))}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
            textContentType="emailAddress"
            placeholder="you@example.com"
            placeholderTextColor={c.muted}
            returnKeyType="send"
            onSubmitEditing={send}
            style={[s.input, { marginTop: space.lg }]}
          />
        ) : (
          <>
            <TextInput
              accessibilityLabel="6-digit code"
              value={code}
              onChangeText={(t) => {
                const v = t.replace(/\D/g, '').slice(0, 6);
                setCode(v);
                setError(null);
                if (v.length === 6) verify(v);
              }}
              keyboardType="number-pad"
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              placeholder="123456"
              placeholderTextColor="#C3BDB2"
              style={[s.input, s.code, { marginTop: space.lg }]}
            />
            <Text style={s.change} onPress={() => (setStep('email'), setError(null))} accessibilityRole="link">
              Use a different email
            </Text>
          </>
        )}
        {error ? <Small style={{ color: c.warn, marginTop: space.md, fontSize: 14 }}>{error}</Small> : null}
        <Small style={{ marginTop: space.lg }}>
          Signing in is optional. Without an account the app keeps everything on this phone only.
        </Small>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  input: {
    backgroundColor: c.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: c.line,
    paddingHorizontal: space.md,
    minHeight: 54,
    fontSize: 17,
    color: c.ink,
  },
  code: { fontSize: 28, letterSpacing: 8, textAlign: 'center' },
  change: { color: c.chalk, fontWeight: '600', fontSize: 15, marginTop: space.md, alignSelf: 'flex-start', padding: 4, marginLeft: -4 },
});
