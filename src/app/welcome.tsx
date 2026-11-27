import { Link, router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BodyFigure } from '../components/figures';
import { Body, Button, Display, Eyebrow, Screen, Small } from '../components/ui';
import { config } from '../lib/config';
import { c, serif, space } from '../theme';

const Tag = ({ label, value, style }: { label: string; value: string; style: object }) => (
  <View style={[s.tag, style]}>
    <Small style={{ fontSize: 11 }}>{label}</Small>
    <Text style={s.tagValue}>{value}</Text>
  </View>
);

export default function Welcome() {
  return (
    <Screen
      footer={
        <>
          <Button label="Get my size" onPress={() => router.push('/basics')} />
          <Small style={{ textAlign: 'center', paddingVertical: 4 }}>
            Free. No account. By continuing you agree to the{' '}
            <Link href="/legal/terms" style={s.link}>Terms</Link> and{' '}
            <Link href="/legal/privacy" style={s.link}>Privacy Policy</Link>.
          </Small>
        </>
      }>
      <Eyebrow>{config.appName} · {config.tagline}</Eyebrow>
      <Display style={{ marginTop: space.sm }}>Your suit size from two photos.</Display>
      <Body style={{ marginTop: space.sm }}>
        No tape measure, no guessing between a 40 and a 42. Stand in front of your phone and get
        the jacket and trouser sizes to buy.
      </Body>
      <View style={s.hero}>
        <BodyFigure height={300} />
        <Tag label="Jacket" value="40R" style={{ top: 58, right: 0 }} />
        <Tag label="Trousers" value="34 × 32" style={{ top: 150, left: 0 }} />
        <Tag label="Shirt" value="15.5 / 34" style={{ bottom: 36, right: 6 }} />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: space.lg, alignSelf: 'center', width: 300 },
  tag: {
    position: 'absolute',
    backgroundColor: c.card,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
  },
  tagValue: { fontFamily: serif, fontSize: 24, lineHeight: 28, color: c.ink },
  link: { textDecorationLine: 'underline', color: c.body },
});
