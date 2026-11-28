import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as A from '../lib/account';
import { appleAvailable, appleSignIn } from '../lib/apple';
import { haptic } from '../lib/haptics';
import { colors, space, type } from '../theme';
import { useAccount } from './Account';
import { AppleButton } from './AppleButton';
import { Button, Field } from './ui';

export type SignInResult = 'pushed' | 'pulled' | 'choose';

/**
 * Email in, link out. The same email has a 6-digit code, so someone reading their mail on this
 * phone can type it here without leaving the app, and someone on a computer can too.
 */
export function SignInForm({ onSignedIn, cta = 'Email me a sign-in link' }: { onSignedIn: (r: SignInResult) => void; cta?: string }) {
  const { signedIn } = useAccount();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  // Sign in with Apple on iPhone: one Face ID glance, nothing to type.
  const [apple, setApple] = useState(false);
  useEffect(() => {
    let live = true;
    appleAvailable().then((ok) => live && setApple(ok));
    return () => {
      live = false;
    };
  }, []);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await A.requestLink(email);
      haptic.success();
      setSentTo(email.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the email.');
    } finally {
      setBusy(false);
    }
  };
  const enter = async (value: string) => {
    setCode(value.replace(/\D/g, '').slice(0, 6));
    if (value.replace(/\D/g, '').length !== 6) return;
    setBusy(true);
    setError('');
    try {
      const user = await A.verifyCode(sentTo, value.replace(/\D/g, ''));
      haptic.success();
      onSignedIn(await signedIn(user));
    } catch (e) {
      setCode('');
      setError(e instanceof Error ? e.message : 'That code did not work.');
    } finally {
      setBusy(false);
    }
  };

  if (sentTo)
    return (
      <View style={{ gap: space.md }}>
        <Text style={type.body}>
          We sent a link to <Text style={{ fontWeight: '700' }}>{sentTo}</Text>. Tap it on this phone, or type the 6-digit code from the email.
        </Text>
        <Field
          testID="signin-code"
          label="Code"
          value={code}
          onChangeText={enter}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          placeholder="000000"
          maxLength={6}
          editable={!busy}
          style={{ letterSpacing: 6, fontSize: 22, fontWeight: '700' }}
        />
        {error ? <Text style={{ color: colors.coral, fontWeight: '600' }}>{error}</Text> : null}
        <Button testID="signin-resend" title="Send another email" variant="ghost" disabled={busy} onPress={send} />
        <Button title="Use a different email" variant="ghost" onPress={() => { setSentTo(''); setCode(''); setError(''); }} />
      </View>
    );

  return (
    <View style={{ gap: space.md }}>
      {apple ? (
        <>
          <AppleButton
            onPress={async () => {
              setError('');
              try {
                const r = await appleSignIn();
                if (!r) return;
                setBusy(true);
                const user = await A.verifyApple(r);
                haptic.success();
                onSignedIn(await signedIn(user));
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Sign in with Apple did not work.');
              } finally {
                setBusy(false);
              }
            }}
          />
          <Text style={[type.sub, { textAlign: 'center' }]}>or use your email</Text>
        </>
      ) : null}
      <Field
        testID="signin-email"
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="you@example.com"
        returnKeyType="send"
        onSubmitEditing={() => valid && !busy && send()}
      />
      {error ? <Text style={{ color: colors.coral, fontWeight: '600' }}>{error}</Text> : null}
      <Button testID="signin-send" title={busy ? 'Sending…' : cta} disabled={!valid || busy} onPress={send} />
      <Text style={[type.sub, { fontSize: 13 }]}>No password. The link and code work once and expire in 10 minutes.</Text>
    </View>
  );
}

/** Both this phone and the account have a budget: which one to keep. */
export function ChooseBudget({ onDone }: { onDone: () => void }) {
  const { choose } = useAccount();
  const [busy, setBusy] = useState(false);
  const pick = async (keep: 'phone' | 'account') => {
    setBusy(true);
    try {
      await choose(keep);
    } finally {
      setBusy(false);
      onDone();
    }
  };
  return (
    <View style={{ gap: space.md }}>
      <Text style={type.h2}>Which budget should we keep?</Text>
      <Text style={type.body}>This phone and your account both have a budget. The one you keep replaces the other.</Text>
      <Button testID="keep-phone" title="Keep this phone's budget" disabled={busy} onPress={() => pick('phone')} />
      <Button testID="keep-account" title="Use the one in my account" variant="ghost" disabled={busy} onPress={() => pick('account')} />
    </View>
  );
}
