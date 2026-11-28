import { Link, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BodyFigure } from '../components/figures';
import { Button } from '../components/ui';
import { c, serif, space } from '../theme';

const logo = require('../../assets/nyoni-logo.png');

const Tag = ({ label, value, style }: { label: string; value: string; style: object }) => (
  <View style={[s.tag, style]}>
    <Text style={s.tagLabel}>{label}</Text>
    <Text style={s.tagValue}>{value}</Text>
  </View>
);

export default function Welcome() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <Image source={logo} accessibilityLabel="Nyoni Couture" style={s.logo} resizeMode="contain" />
        <Text style={s.title} accessibilityRole="header">Your suit size from two photos.</Text>
        <Text style={s.body}>
          No tape measure, no guessing between a 40 and a 42. Stand in front of your phone and get
          the jacket and trouser sizes to buy.
        </Text>
        <View style={s.hero}>
          <BodyFigure height={280} />
          <Tag label="Jacket" value="40R" style={{ top: 52, right: 4 }} />
          <Tag label="Trousers" value="34 × 32" style={{ top: 140, left: 0 }} />
          <Tag label="Shirt" value="15.5 / 34" style={{ bottom: 30, right: 10 }} />
        </View>
      </ScrollView>
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <Button label="Get my size" onPress={() => router.push('/basics')} />
        <Text style={s.signIn} accessibilityRole="link" onPress={() => router.push('/sign-in')}>
          I already have an account – sign in
        </Text>
        <Text style={s.fine}>
          Free. No account. By continuing you agree to the{' '}
          <Link href="/legal/terms" style={s.link}>Terms</Link> and{' '}
          <Link href="/legal/privacy" style={s.link}>Privacy Policy</Link>.
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.night },
  content: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  logo: { width: 150, height: 86, alignSelf: 'center', marginBottom: space.lg },
  title: { fontFamily: serif, fontSize: 38, lineHeight: 44, color: c.paper, letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 23, color: 'rgba(244,240,232,0.72)', marginTop: space.sm },
  hero: { alignItems: 'center', marginTop: space.lg, alignSelf: 'center', width: 300 },
  tag: {
    position: 'absolute',
    backgroundColor: '#17171A',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(196,164,106,0.45)',
  },
  tagLabel: { fontSize: 11, color: 'rgba(244,240,232,0.6)' },
  tagValue: { fontFamily: serif, fontSize: 22, lineHeight: 28, color: c.gold },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  signIn: { color: c.paper, fontSize: 15, fontWeight: '600', textAlign: 'center', paddingVertical: 8 },
  fine: { fontSize: 13, lineHeight: 18, color: 'rgba(244,240,232,0.6)', textAlign: 'center', paddingVertical: 4 },
  link: { textDecorationLine: 'underline', color: c.paper },
});
