import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useAccount } from '../components/Account';
import { MascotSays } from '../components/Mascot';
import { closeRoute, RouteSheet } from '../components/RouteSheet';
import { ChooseBudget, SignInForm, type SignInResult } from '../components/SignInForm';
import { Button } from '../components/ui';
import * as A from '../lib/account';
import { colors, space, type } from '../theme';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Sign in, or finish signing in from the email link (leftover://signin?token=...). */
export function SignInScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { status, user, signedIn } = useAccount();
  const [phase, setPhase] = useState<'form' | 'verifying' | 'choose' | 'done' | 'failed'>(token ? 'verifying' : 'form');
  const [result, setResult] = useState<SignInResult | null>(null);
  const [error, setError] = useState('');
  const used = useRef(false);

  useEffect(() => {
    if (!token || used.current || status === 'loading') return;
    used.current = true;
    A.verifyLink(token)
      .then((u) => signedIn(u))
      .then((r) => {
        setResult(r);
        setPhase(r === 'choose' ? 'choose' : 'done');
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : 'Could not sign in.');
        setPhase('failed');
      });
  }, [token, status, signedIn]);

  const finished = (r: SignInResult) => {
    setResult(r);
    setPhase(r === 'choose' ? 'choose' : 'done');
  };

  return (
    <RouteSheet title="Your account">
      {phase === 'verifying' ? (
        <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
          <ActivityIndicator color={colors.ink} />
          <Text style={type.body}>Signing you in…</Text>
        </View>
      ) : phase === 'choose' ? (
        <ChooseBudget onDone={() => setPhase('done')} />
      ) : phase === 'done' || (phase === 'form' && status === 'signed-in') ? (
        <View style={{ gap: space.md }}>
          <MascotSays
            compact
            mood="happy"
            message={result === 'pulled' ? 'Welcome back! Your budget is here.' : `You're signed in${user ? ` as ${user.email}` : ''}. Your budget is saved to your account.`}
          />
          <Button testID="signin-done" title="Done" onPress={leave} />
          <Button title="Connect your AI" variant="ghost" onPress={() => router.replace('/account')} />
        </View>
      ) : (
        <View style={{ gap: space.lg }}>
          {phase === 'failed' ? <Text style={{ color: colors.coral, fontWeight: '600' }}>{error}</Text> : null}
          <MascotSays compact mood="wave" message="Sign in with your email. Your budget is saved to your account, and you can use it from Claude or ChatGPT." />
          <SignInForm onSignedIn={finished} />
          <Button title="Not now" variant="ghost" onPress={closeRoute} />
        </View>
      )}
    </RouteSheet>
  );
}
