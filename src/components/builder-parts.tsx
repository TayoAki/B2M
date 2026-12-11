// Pieces of the suit builder: picture tiles for options, the fit panel, the review sections
// and the made-for-you agreement shown before ordering.
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { config } from '../lib/config';
import type { Quote } from '../lib/charges';
import { money, plus } from '../lib/pricing';
import { patternLengths } from '../lib/estimate';
import { fmtLen, suitSize } from '../lib/sizing';
import type { Fit, Profile, Units } from '../lib/types';
import { c, radius, space } from '../theme';
import { BodyFigure } from './figures';
import { Body, Button, H2, Segmented, Small } from './ui';

const optionImage = (group: string, value: string) => `${config.apiUrl}/v1/catalog/image?f=options/${group}-${value}.jpg`;

/** A choice shown as the factory's own drawing of it, with what it adds to the price. */
export function OptionTiles<T extends string>({
  label,
  group,
  value,
  options,
  onChange,
  delta,
}: {
  label: string;
  group: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  delta?: (v: T) => number;
}) {
  return (
    <View style={{ marginTop: space.md }}>
      <Small style={s.label}>{label}</Small>
      <View style={s.tiles} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map(([v, name]) => {
          const on = v === value;
          const extra = delta?.(v) ?? 0;
          return (
            <Pressable
              key={v}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${name}${extra ? `, ${plus(extra)}` : ''}`}
              onPress={() => onChange(v)}
              style={({ pressed }) => [s.tile, options.length > 3 && s.tile4, pressed && { opacity: 0.8 }]}>
              <View style={[s.tileImgWrap, on && s.tileOn]}>
                <Image source={{ uri: optionImage(group, v) }} style={s.tileImg} resizeMode="contain" />
                {on ? (
                  <View style={s.check}>
                    <Text style={s.checkText}>✓</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[s.tileName, on && s.tileNameOn]} numberOfLines={2}>
                {name}
              </Text>
              {extra ? <Text style={s.tileDelta}>{plus(extra)}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** "Cut to you": the sizes and measurements the suit is made to. Opens the fit panel. */
export function FitChip({ profile, onPress }: { profile: Profile; onPress: () => void }) {
  const m = profile.measurements;
  if (!m) {
    return (
      <Pressable accessibilityRole="button" onPress={() => router.push('/basics')} style={s.fitChip}>
        <Text style={s.fitChipText}>Add your measurements to have it cut to you ›</Text>
      </Pressable>
    );
  }
  const size = suitSize(m, profile.heightCm, profile.fit);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Cut to you: jacket ${size.jacketLabel}. See your fit`} onPress={onPress} style={s.fitChip}>
      <Text style={s.fitChipText}>
        Cut to you · {size.jacketLabel} · {profile.fit} fit ›
      </Text>
    </Pressable>
  );
}

const FIT_KEYS = [
  ['shoulders', 'Shoulders'],
  ['chest', 'Chest'],
  ['waist', 'Waist'],
  ['hips', 'Hips'],
  ['sleeve', 'Sleeve'],
  ['neck', 'Neck'],
  ['inseam', 'Inseam'],
] as const;

function postureWords(p: Profile) {
  const x = p.posture;
  if (!x) return [];
  return [
    x.shoulders !== 'normal' ? `${x.shoulders} shoulders` : '',
    x.stance !== 'normal' ? `${x.stance}-leaning stance` : '',
    x.stomach !== 'flat' ? `${x.stomach === 'slight' ? 'slightly fuller' : 'fuller'} stomach` : '',
    x.head === 'forward' ? 'head carried forward' : '',
    x.seat === 'prominent' ? 'fuller seat' : '',
  ].filter(Boolean);
}

const SOURCE = { scan: 'from your photo scan', manual: 'entered by you', estimate: 'estimated from height and weight' } as const;

/** The measurements this suit is cut to, the fit, and where the numbers came from. */
export function FitPanel({ profile, units, onFit }: { profile: Profile; units: Units; onFit: (f: Fit) => void }) {
  const m = profile.measurements;
  if (!m) return null;
  const size = suitSize(m, profile.heightCm, profile.fit);
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <BodyFigure height={190} />
        <View style={{ flex: 1, gap: 2 }}>
          {FIT_KEYS.map(([k, name]) => (
            <View key={k} style={s.fitRow}>
              <Text style={s.fitName}>{name}</Text>
              <Text style={s.fitValue}>{fmtLen(m[k], units)}</Text>
            </View>
          ))}
          {(() => {
            const l = patternLengths(profile);
            return (
              <>
                <View style={s.fitRow}>
                  <Text style={s.fitName}>Jacket length</Text>
                  <Text style={s.fitValue}>{fmtLen(l.backLength, units)}{l.measured ? '' : '*'}</Text>
                </View>
                <View style={s.fitRow}>
                  <Text style={s.fitName}>Outseam</Text>
                  <Text style={s.fitValue}>{fmtLen(l.outseam, units)}{l.measured ? '' : '*'}</Text>
                </View>
              </>
            );
          })()}
        </View>
      </View>
      <View style={s.sizeRow}>
        <View style={s.sizeBox}>
          <Small>Jacket</Small>
          <Text style={s.sizeBig}>{size.jacketLabel}</Text>
        </View>
        <View style={s.sizeBox}>
          <Small>Trousers</Small>
          <Text style={s.sizeBig}>{size.trouserLabel}</Text>
        </View>
      </View>
      <Small style={[s.label, { marginTop: space.md }]}>How you like it to fit</Small>
      <Segmented
        value={profile.fit}
        onChange={onFit}
        options={[
          { value: 'slim', label: 'Slim' },
          { value: 'regular', label: 'Regular' },
          { value: 'relaxed', label: 'Relaxed' },
        ]}
      />
      {postureWords(profile).length ? (
        <Small style={{ marginTop: space.md }}>Posture from your scan: {postureWords(profile).join(', ')}. The factory adjusts the pattern for these.</Small>
      ) : null}
      {!patternLengths(profile).measured ? <Small style={{ marginTop: 4 }}>* Estimated from your height; your tailor confirms it.</Small> : null}
      <Small style={{ marginTop: space.sm }}>
        Measurements {profile.source ? SOURCE[profile.source] : ''}. Your tailor checks them with a tape before anything is cut.
      </Small>
      {profile.source === 'estimate' ? (
        <Small style={{ marginTop: 4, color: c.warn }}>An estimate isn&apos;t enough to cut a suit from. Scan with the camera for your own measurements.</Small>
      ) : null}
    </View>
  );
}

/** Bottom sheet holding the fit panel. */
export function FitSheet({ open, onClose, profile, units, onFit }: { open: boolean; onClose: () => void; profile: Profile; units: Units; onFit: (f: Fit) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <View style={s.grabber} />
        <H2>Cut to you</H2>
        <Small style={{ marginBottom: space.md }}>Your suit is made to these measurements, not a standard size.</Small>
        <ScrollView style={{ maxHeight: 520 }}>
          <FitPanel profile={profile} units={units} onFit={onFit} />
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
          <Button kind="secondary" label="Scan again" onPress={() => (onClose(), router.push('/scan/prep'))} style={{ flex: 1 }} />
          <Button label="Done" onPress={onClose} style={{ flex: 1 }} />
        </View>
      </View>
    </Modal>
  );
}

/** One part of the review, with its price and a way back to change it. */
export function ReviewSection({ title, lines, extra, onEdit, children }: { title: string; lines?: string[]; extra?: number; onEdit?: () => void; children?: React.ReactNode }) {
  return (
    <View style={s.review}>
      <View style={s.reviewHead}>
        <Text style={s.reviewTitle}>{title}</Text>
        {extra ? <Text style={s.reviewExtra}>{plus(extra)}</Text> : null}
        {onEdit ? (
          <Text accessibilityRole="button" accessibilityLabel={`Edit ${title.toLowerCase()}`} onPress={onEdit} style={s.edit}>
            Edit
          </Text>
        ) : null}
      </View>
      {lines?.map((l) => (
        <Text key={l} style={s.reviewLine}>
          {l}
        </Text>
      ))}
      {children}
    </View>
  );
}

/** The price, line by line, with the total. */
export function PriceSummary({ lines, confirmed, quote }: { lines: { label: string; amount: number }[]; confirmed: boolean; quote?: Quote | null }) {
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  const total = quote && !quote.problem ? quote.total : subtotal;
  return (
    <View style={s.review}>
      {lines.map((l, i) => (
        <View key={l.label} style={s.priceRow}>
          <Text style={s.priceLabel}>{l.label}</Text>
          <Text style={s.priceValue}>{i === 0 ? money(l.amount) : plus(l.amount)}</Text>
        </View>
      ))}
      {quote && !quote.problem ? (
        <>
          <View style={s.priceRow}>
            <Text style={s.priceLabel}>{quote.shippingLabel}</Text>
            <Text style={s.priceValue}>{quote.shipping ? money(quote.shipping) : 'Free'}</Text>
          </View>
          <View style={s.priceRow}>
            <Text style={s.priceLabel}>{quote.taxLabel}</Text>
            <Text style={s.priceValue}>{money(quote.tax)}</Text>
          </View>
        </>
      ) : quote?.problem ? (
        <Small style={{ marginTop: 4 }}>{quote.problem} Shipping and tax are added then.</Small>
      ) : null}
      <View style={[s.priceRow, s.totalRow]}>
        <Text style={s.totalLabel}>{confirmed ? 'Total' : 'Estimated total'}</Text>
        <Text style={s.totalValue}>{money(total)}</Text>
      </View>
      {!confirmed ? <Small style={{ marginTop: 4 }}>Final price confirmed by Nyoni Couture at your appointment.</Small> : (
        <Small style={{ marginTop: 4 }}>One price for every custom suit: your choice of cloth, two- or three-piece, every style option, lining, buttons and monogram.</Small>
      )}
    </View>
  );
}

/**
 * Shown before ordering: a made-to-measure suit is cut for one person, so it can't be returned,
 * and the customer says they understand before going on.
 */
export function MadeForYouSheet({ open, onClose, onAgree, total, deposit, balance }: { open: boolean; onClose: () => void; onAgree: (pay: 'full' | 'deposit') => void; total: string; deposit: string; balance: string }) {
  const insets = useSafeAreaInsets();
  const [ok, setOk] = useState(false);
  // Owner, 2026-12-10: customers choose to pay for the suit in full now, or reserve it with the deposit.
  const [pay, setPay] = useState<'full' | 'deposit' | null>(null);
  const choice = (key: 'full' | 'deposit', title: string, detail: string) => (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: pay === key }} onPress={() => setPay(key)} style={[s.payOpt, pay === key && s.payOptOn]}>
      <View style={[s.radio, pay === key && s.radioOn]}>{pay === key ? <View style={s.radioDot} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={s.payTitle}>{title}</Text>
        <Text style={s.payDetail}>{detail}</Text>
      </View>
    </Pressable>
  );
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <View style={s.grabber} />
        <H2>Made for you</H2>
        <Text style={[s.label, { marginTop: space.sm }]}>How would you like to pay?</Text>
        <View style={{ gap: space.sm }}>
          {choice('full', `Pay in full now · ${total}`, 'Pay today on Square’s secure page. Nothing more to pay at your appointment.')}
          {choice('deposit', `Reserve with a ${deposit} deposit`, `Pay ${deposit} now and the rest (${balance}) once your tailor confirms the order.`)}
        </View>
        <View style={{ gap: space.sm, marginTop: space.md }}>
          <Body style={s.point}>• Your suit is cut to your measurements and your design, so it can&apos;t be returned or exchanged.</Body>
          <Body style={s.point}>• Next you book a bespoke appointment. Your tailor checks every measurement with a tape before anything is cut.</Body>
          <Body style={s.point}>• Cancel 24 hours or more before it and you get everything back. Later than that, the {deposit} deposit is kept{pay === 'full' ? ' and the rest refunded' : ''}.</Body>
        </View>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: ok }} onPress={() => setOk((v) => !v)} style={s.agree}>
          <View style={[s.box, ok && s.boxOn]}>{ok ? <Text style={s.boxTick}>✓</Text> : null}</View>
          <Text style={s.agreeText}>I understand this suit is made to order and can&apos;t be returned.</Text>
        </Pressable>
        <Button label={pay ? 'Continue to booking' : 'Choose how to pay'} onPress={() => pay && onAgree(pay)} disabled={!ok || !pay} />
        <Button kind="ghost" label="Not yet" onPress={onClose} style={{ marginTop: 4 }} />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  label: { marginBottom: 6, fontWeight: '600', color: c.body },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '31%' },
  tile4: { width: '23%' },
  tileImgWrap: { aspectRatio: 1, borderRadius: radius.sm, backgroundColor: '#fff', borderWidth: 1, borderColor: c.line, overflow: 'hidden', padding: 6 },
  tileOn: { borderColor: c.ink, borderWidth: 2, padding: 5 },
  tileImg: { width: '100%', height: '100%' },
  check: { position: 'absolute', right: 4, top: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: c.gold, alignItems: 'center', justifyContent: 'center' },
  checkText: { color: c.night, fontSize: 12, fontWeight: '800' },
  tileName: { fontSize: 12, lineHeight: 16, color: c.body, marginTop: 4, textAlign: 'center' },
  tileNameOn: { color: c.ink, fontWeight: '700' },
  tileDelta: { fontSize: 11, color: c.chalk, fontWeight: '700', textAlign: 'center' },
  fitChip: { alignSelf: 'center', minHeight: 32, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: c.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, justifyContent: 'center', marginTop: 6 },
  fitChipText: { fontSize: 13, fontWeight: '600', color: c.ink },
  fitRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  fitName: { fontSize: 14, color: c.body },
  fitValue: { fontSize: 14, fontWeight: '700', color: c.ink, fontVariant: ['tabular-nums'] },
  sizeRow: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  sizeBox: { flex: 1, backgroundColor: c.card, borderRadius: radius.sm, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line },
  sizeBig: { fontSize: 22, fontWeight: '700', color: c.ink },
  scrim: { flex: 1, backgroundColor: 'rgba(11,11,12,0.4)' },
  payOpt: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  payOptOn: { borderColor: c.gold, borderWidth: 2, padding: 13 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.line, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioOn: { borderColor: c.gold },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.gold },
  payTitle: { fontSize: 16, fontWeight: '700', color: c.ink },
  payDetail: { fontSize: 13, lineHeight: 18, color: c.body, marginTop: 2 },
  sheet: { backgroundColor: c.paper, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: space.lg, paddingTop: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.line, marginBottom: space.md },
  review: { backgroundColor: c.card, borderRadius: radius.md, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, marginTop: space.sm },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: 4 },
  reviewTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: c.ink },
  reviewExtra: { fontSize: 13, fontWeight: '700', color: c.chalk },
  edit: { fontSize: 14, fontWeight: '700', color: c.chalk, paddingVertical: 4, paddingLeft: 8 },
  reviewLine: { fontSize: 14, lineHeight: 20, color: c.body },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  priceLabel: { fontSize: 14, color: c.body, flex: 1, paddingRight: space.sm },
  priceValue: { fontSize: 14, color: c.ink, fontWeight: '600', fontVariant: ['tabular-nums'] },
  totalRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, marginTop: 6, paddingTop: 8 },
  totalLabel: { fontSize: 16, fontWeight: '700', color: c.ink },
  totalValue: { fontSize: 18, fontWeight: '800', color: c.ink, fontVariant: ['tabular-nums'] },
  point: { fontSize: 15, lineHeight: 21 },
  agree: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: space.md },
  box: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: c.gold },
  boxTick: { color: c.night, fontWeight: '800' },
  agreeText: { flex: 1, fontSize: 15, fontWeight: '600', color: c.ink },
  trimWrap: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  trimOn: { borderColor: c.ink },
});

/** Real buttons, linings or thread colours, as photos to pick from. */
export function TrimGrid({
  label,
  items,
  value,
  onChange,
  shape = 'round',
  size = 64,
  imageOf,
}: {
  label: string;
  items: { id: string; name: string; image: string }[];
  value: string;
  onChange: (id: string) => void;
  shape?: 'round' | 'square';
  size?: number;
  imageOf: (t: { id: string; name: string; image: string }) => string;
}) {
  const chosen = items.find((t) => t.id === value);
  return (
    <View style={{ marginTop: space.md }}>
      <Small style={s.label}>
        {label}
        {chosen ? <Text style={{ fontWeight: '400' }}> · {chosen.name}</Text> : null}
      </Small>
      <View style={[s.tiles, { gap: 8 }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {items.map((t) => {
          const on = t.id === value;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="radio"
              accessibilityLabel={t.name}
              accessibilityState={{ selected: on }}
              onPress={() => onChange(t.id)}
              style={({ pressed }) => [{ width: size + 8, alignItems: 'center' }, pressed && { opacity: 0.8 }]}>
              <View style={[s.trimWrap, { width: size + 6, height: size + 6, borderRadius: shape === 'round' ? (size + 6) / 2 : radius.sm }, on && s.trimOn]}>
                <Image source={{ uri: imageOf(t) }} style={{ width: size, height: size, borderRadius: shape === 'round' ? size / 2 : radius.sm - 2, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
