import { router } from 'expo-router';
import React from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { BodyFigure } from '../../components/figures';
import { CalendarIcon } from '../../components/icons';
import { InboxBell } from '../../components/inbox-bell';
import { NotifyPrompt } from '../../components/notify';
import { Body, Button, Card, Display, Logo, H2, Screen, Small } from '../../components/ui';
import { dropAdvice, fmtHeight, fmtLen, fmtWeight, suitSize, tailorNotes } from '../../lib/sizing';
import { useStore } from '../../lib/store';
import { MEASUREMENT_KEYS, MEASUREMENT_LABELS, type Source } from '../../lib/types';
import { config } from '../../lib/config';
import { c, serif, space } from '../../theme';

const SOURCE: Record<Source, { label: string; note: string }> = {
  scan: {
    label: 'From your photo scan',
    note: 'Photo estimates are usually within an inch. Check with a tape before ordering made-to-measure.',
  },
  estimate: {
    label: 'Estimated from height and weight',
    note: 'This is a starting point for your build. Scan with the camera for sizes based on your own shape.',
  },
  manual: { label: 'From measurements you entered', note: '' },
};

/** Whose sizes these are, and a way to measure someone else. */
function PersonSwitch() {
  const { personName, others } = useStore();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={others.length ? `Sizes for ${personName}. Switch or add a person` : 'Measure someone else'}
      onPress={() => router.push('/people')}
      style={({ pressed }) => [s.person, pressed && { opacity: 0.7 }]}>
      <View style={s.personDot}>
        <Text style={s.personInitial}>{personName.slice(0, 1).toUpperCase()}</Text>
      </View>
      <Text style={s.personText}>
        {others.length ? (
          <>
            Sizes for <Text style={{ color: c.ink, fontWeight: '700' }}>{personName}</Text> · Switch
          </>
        ) : (
          'Measure someone else'
        )}
      </Text>
      <Text style={s.personChevron}>›</Text>
    </Pressable>
  );
}

export default function Sizes() {
  const { profile, units, account } = useStore();
  const m = profile.measurements;

  if (!m || !profile.source) {
    return (
      <Screen footer={<Button label="Scan with camera" onPress={() => router.push('/basics')} />}>
        <View style={s.headRow}>
          <Logo />
          <InboxBell />
        </View>
        <PersonSwitch />
        <Display style={{ marginTop: space.sm }}>No sizes yet</Display>
        <Body style={{ marginTop: space.sm }}>
          Take two photos and your jacket, trouser and shirt sizes will show up here.
        </Body>
        <FittingCard />
        <View style={{ alignItems: 'center', marginTop: space.xl }}>
          <BodyFigure height={280} />
        </View>
      </Screen>
    );
  }

  const size = suitSize(m, profile.heightCm, profile.fit);
  const advice = dropAdvice(size);
  const notes = tailorNotes(size, m);
  const src = SOURCE[profile.source];

  const share = () => {
    const lines = [
      `My suit sizes (${config.appName})`,
      `Jacket: ${size.jacketLabel} (EU ${size.eu})${size.jacketAlt ? `, or ${size.jacketAlt}` : ''}`,
      `Trousers: ${size.trouserWaist}W ${size.trouserInseam}L`,
      `Shirt: ${size.shirtNeck}" neck, ${size.shirtSleeve}" sleeve`,
      `Fit: ${profile.fit}`,
      '',
      ...MEASUREMENT_KEYS.map((k) => `${MEASUREMENT_LABELS[k]}: ${fmtLen(m[k], units)}`),
      `Height: ${fmtHeight(profile.heightCm, units)}`,
    ];
    Share.share({ message: lines.join('\n') }).catch(() => {});
  };

  return (
    <Screen>
      <View style={s.headRow}>
        <Logo />
        <InboxBell />
      </View>
      <PersonSwitch />
      <View style={s.heroRow}>
        <View style={{ flex: 1 }}>
          <Small>Jacket</Small>
          <Text style={s.hero} accessibilityLabel={`Jacket size ${size.jacketLabel}`}>{size.jacketLabel}</Text>
          {size.jacketAlt ? (
            <Text style={s.between} accessibilityLabel={`Between sizes: try ${size.jacketLabel} first, or ${size.jacketAlt}`}>
              Between sizes: try {size.jacketLabel} first, or {size.jacketAlt}
            </Text>
          ) : null}
        </View>
        <BodyFigure height={150} />
      </View>
      <View style={s.pair}>
        <Card style={{ flex: 1 }}>
          <Small>Trousers</Small>
          <Text style={s.big}>{size.trouserLabel}</Text>
          <Small>waist × inseam</Small>
        </Card>
        <Card style={{ flex: 1 }}>
          <Small>Dress shirt</Small>
          <Text style={s.big}>{size.shirtLabel}</Text>
          <Small>neck / sleeve</Small>
        </Card>
      </View>
      <Small style={{ marginTop: space.sm }}>
        Also sold as EU {size.eu} · UK {size.jacketChest}{size.jacketLength} · {size.alpha} · {profile.fit} fit
      </Small>

      <NotifyPrompt />
      <FittingCard />
      {!account && (
        <Pressable accessibilityRole="button" onPress={() => router.push('/sign-in')} style={s.backup}>
          <View style={{ flex: 1 }}>
            <Text style={s.backupTitle}>Save your sizes to your account</Text>
            <Small>Sign in to keep them on every phone and in store.</Small>
          </View>
          <Text style={s.backupGo}>Sign in ›</Text>
        </Pressable>
      )}

      <View style={[s.advice, { backgroundColor: advice.tone === 'good' ? c.goodBg : c.warnBg }]}>
        <H2 style={{ color: advice.tone === 'good' ? c.good : c.warn }}>{advice.title}</H2>
        <Body style={{ fontSize: 15, lineHeight: 21, marginTop: 4 }}>{advice.body}</Body>
      </View>

      <View style={s.sectionHead}>
        <H2>Body measurements</H2>
        <Text accessibilityRole="link" onPress={() => router.push('/measurements')} style={s.link}>Edit</Text>
      </View>
      <Card style={{ paddingVertical: 4 }}>
        {MEASUREMENT_KEYS.map((k, i) => (
          <View key={k} style={[s.row, i > 0 && s.rowLine]}>
            <Text style={s.rowLabel}>{MEASUREMENT_LABELS[k]}</Text>
            <Text style={s.rowValue}>{fmtLen(m[k], units)}</Text>
          </View>
        ))}
        <View style={[s.row, s.rowLine]}>
          <Text style={s.rowLabel}>Height · weight</Text>
          <Text style={s.rowValue}>
            {fmtHeight(profile.heightCm, units)} · {fmtWeight(profile.weightKg, units)}
          </Text>
        </View>
      </Card>
      <Small style={{ marginTop: space.sm }}>
        {src.label}. {src.note}
      </Small>

      <H2 style={{ marginTop: space.lg, marginBottom: space.sm }}>Tell your tailor</H2>
      <Card style={{ gap: 10 }}>
        {[...profile.observations, ...notes].map((n) => (
          <View key={n} style={{ flexDirection: 'row', gap: 10 }}>
            <Text style={{ color: c.chalk, fontSize: 15, lineHeight: 21 }}>•</Text>
            <Body style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>{n}</Body>
          </View>
        ))}
      </Card>

      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Button label={`Shop suits in ${size.jacketLabel}`} onPress={() => router.push('/(tabs)/shop')} />
        <Button kind="secondary" label="Build a suit in these sizes" onPress={() => router.push('/builder')} />
        <Button kind="secondary" label="Share my size card" onPress={share} />
        <Button
          kind="ghost"
          label={profile.source === 'scan' ? 'Scan again' : 'Scan with camera'}
          onPress={() => router.push('/scan/prep')}
        />
      </View>
    </Screen>
  );
}

function FittingCard() {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/fittings')} style={s.backup}>
      <CalendarIcon color={c.chalk} />
      <View style={{ flex: 1 }}>
        <Text style={s.backupTitle}>Book a fitting</Text>
        <Small>Measurements, a second fitting or a wedding consultation at a Nyoni store.</Small>
      </View>
      <Text style={s.backupGo}>Book ›</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start', minHeight: 40, paddingLeft: 4, paddingRight: 14, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, marginTop: space.sm },
  personDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' },
  personInitial: { color: c.night, fontSize: 14, fontWeight: '700' },
  personText: { color: c.body, fontSize: 14 },
  personChevron: { color: c.chalk, fontSize: 16, fontWeight: '700' },
  between: { color: c.chalk, fontSize: 14, fontWeight: '600', marginTop: -4, marginBottom: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -10, marginRight: -10 },
  backup: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: c.card, borderRadius: 16, padding: space.md, marginTop: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  backupTitle: { fontSize: 15, fontWeight: '600', color: c.ink },
  backupGo: { fontSize: 15, fontWeight: '600', color: c.chalk },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: space.sm },
  hero: { fontFamily: serif, fontSize: 96, lineHeight: 104, color: c.ink, letterSpacing: -2 },
  pair: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  big: { fontFamily: serif, fontSize: 32, lineHeight: 38, color: c.ink },
  advice: { borderRadius: 16, padding: space.md, marginTop: space.md },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  link: { fontSize: 15, fontWeight: '600', color: c.chalk, padding: 8, margin: -8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
  rowLabel: { fontSize: 15, color: c.body },
  rowValue: { fontSize: 15, fontWeight: '600', color: c.ink, fontVariant: ['tabular-nums'] },
});
