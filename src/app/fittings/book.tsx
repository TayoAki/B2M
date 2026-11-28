import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Body, Button, Display, H2, Small } from '../../components/ui';
import { bookFitting, fittingTime, loadFittingOptions, loadSlots, slotsByDay, type Fitting, type FittingOptions, type Slot } from '../../lib/fittings';
import { askPermission, notificationsSupported, permission } from '../../lib/notifications';
import { formatPrice } from '../../lib/shop';
import { useStore } from '../../lib/store';
import { c, radius, space } from '../../theme';

export default function BookFitting() {
  const insets = useSafeAreaInsets();
  const { installId, account, contact, setContact, preferredStore, notify, setNotify } = useStore();
  const [options, setOptions] = useState<FittingOptions | null>(null);
  const [failed, setFailed] = useState(false);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsFailed, setSlotsFailed] = useState(false);
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [details, setDetails] = useState({ ...contact, email: account?.email || contact.email });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Fitting | null>(null);
  const [reminders, setReminders] = useState<'ask' | 'on' | 'off'>('ask');

  useEffect(() => {
    let live = true;
    loadFittingOptions().then((o) => {
      if (!live) return;
      setOptions(o);
      setFailed(!o);
    });
    return () => {
      live = false;
    };
  }, []);

  const service = options?.services.find((x) => x.id === serviceId) ?? null;
  const stores = useMemo(() => (service ? options!.stores.filter((l) => service.stores.includes(l.id)) : []), [service, options]);
  const store = stores.find((l) => l.id === storeId) ?? stores.find((l) => l.id === preferredStore) ?? (stores.length === 1 ? stores[0] : null);

  useEffect(() => {
    if (!service || !store) return;
    let live = true;
    loadSlots(service.id, store.id).then((r) => {
      if (!live) return;
      setSlots(r);
      setSlotsFailed(!r);
    });
    return () => {
      live = false;
    };
  }, [service, store]);

  const days = useMemo(() => (slots ? slotsByDay(slots, store?.timezone) : []), [slots, store]);
  const day = days.find((d) => d.key === dayKey) ?? days[0] ?? null;

  const pickService = (id: string) => {
    setServiceId(id);
    setSlots(null);
    setSlot(null);
    setDayKey(null);
    setError(null);
  };
  const pickStore = (id: string) => {
    setStoreId(id);
    setSlots(null);
    setSlot(null);
    setDayKey(null);
    setError(null);
  };

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(details.email.trim());
  const ready = !!service && !!store && !!slot && details.givenName.trim().length > 0 && emailOk;

  const book = async () => {
    if (!service || !store || !slot) return;
    setBusy(true);
    setError(null);
    setContact({ givenName: details.givenName.trim(), familyName: details.familyName.trim(), email: account ? contact.email : details.email.trim(), phone: details.phone.trim() });
    const r = await bookFitting({
      installId,
      serviceId: service.id,
      locationId: store.id,
      startAt: slot.startAt,
      teamMemberId: slot.teamMemberId,
      givenName: details.givenName.trim(),
      familyName: details.familyName.trim(),
      email: details.email.trim(),
      phone: details.phone.trim(),
      note: note.trim(),
    });
    setBusy(false);
    if (r.ok) {
      setBooked(r.fitting);
      if (notificationsSupported && (await permission()) === 'granted' && notify.orders) setReminders('on');
      return;
    }
    if (r.reason === 'slot_taken') {
      setError('Someone just took that time. Pick another one.');
      setSlot(null);
      loadSlots(service.id, store.id).then((x) => x && setSlots(x));
    } else if (r.reason === 'book_online' && (r.bookingSite || store.bookingSite)) {
      setError('This store takes bookings on its booking page. Opening it now.');
      WebBrowser.openBrowserAsync((r.bookingSite || store.bookingSite)!).catch(() => {});
    } else if (r.reason === 'need_contact') setError('Add your first name and email so the store can confirm.');
    else setError('The booking did not go through. Check your connection and try again.');
  };

  const turnOnReminders = async () => {
    if ((await permission()) === 'granted' || (await askPermission())) {
      setNotify({ ...notify, orders: true });
      setReminders('on');
    } else setReminders('off');
  };

  if (booked) {
    const t = fittingTime(booked.startAt, booked.store?.timezone);
    return (
      <View style={[s.root, s.center, { paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
        <View style={s.done}>
          <Text style={s.tick}>✓</Text>
          <Display style={{ textAlign: 'center' }}>You&apos;re booked</Display>
          <Body style={{ textAlign: 'center' }}>
            {booked.serviceName}
            {'\n'}
            {t.both}
            {booked.store ? `\n${booked.store.name}${booked.store.address ? `, ${booked.store.address}` : ''}` : ''}
            {booked.staffName ? `\nWith ${booked.staffName}` : ''}
          </Body>
          <Small style={{ textAlign: 'center' }}>Square emails your confirmation. Wear the shoes you plan to wear with the suit.</Small>
          {notificationsSupported && reminders === 'ask' ? (
            <Button label="Remind me before" onPress={turnOnReminders} style={{ alignSelf: 'stretch' }} />
          ) : reminders === 'on' ? (
            <Small style={{ textAlign: 'center', color: c.good }}>We&apos;ll remind you the day before and two hours before.</Small>
          ) : null}
          <Button kind="secondary" label="See my fittings" onPress={() => router.replace('/fittings')} style={{ alignSelf: 'stretch' }} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={[s.root, { paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.top}>
        <BackButton />
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Display>Book a fitting</Display>
        {!options && !failed && <ActivityIndicator color={c.ink} style={{ marginTop: space.xl }} />}
        {failed && <Body>Booking isn&apos;t available right now. Check your connection and try again, or call your store.</Body>}
        {options && !options.enabled && <Body>Online booking is closed right now. Please call your nearest store.</Body>}

        {options?.enabled && (
          <>
            <H2 style={s.head}>What for</H2>
            {options.services.map((x) => {
              const on = x.id === serviceId;
              return (
                <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => pickService(x.id)} style={[s.option, on && s.optionOn]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                    <Text style={s.optionName}>{x.name}</Text>
                    <Small>
                      {x.minutes} min{x.price ? ` · ${formatPrice(x.price)}${x.deposit ? ' deposit' : ''}` : ''}
                    </Small>
                  </View>
                  {x.description ? <Small numberOfLines={on ? undefined : 2}>{x.description}</Small> : null}
                </Pressable>
              );
            })}

            {service && (
              <>
                <H2 style={s.head}>Where</H2>
                {stores.map((l) => {
                  const on = l.id === store?.id;
                  return (
                    <Pressable key={l.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => pickStore(l.id)} style={[s.option, on && s.optionOn]}>
                      <Text style={s.optionName}>{l.name}</Text>
                      {l.address ? <Small>{l.address}</Small> : null}
                    </Pressable>
                  );
                })}
              </>
            )}

            {service?.deposit && store && (
              <View style={s.deposit}>
                <Body style={{ fontSize: 15, lineHeight: 21 }}>
                  {service.name} needs a {service.price ? formatPrice(service.price) : ''} deposit to hold the time. You choose the time and pay it on our Square booking page.
                </Body>
                {store.bookingSite ? (
                  <Button label="Continue to the booking page" onPress={() => WebBrowser.openBrowserAsync(store.bookingSite!).catch(() => {})} />
                ) : (
                  <Small>Call {store.name} to book this one.</Small>
                )}
              </View>
            )}

            {service && store && !service.deposit && (
              <>
                <H2 style={s.head}>When</H2>
                {!slots && !slotsFailed && <ActivityIndicator color={c.ink} />}
                {slotsFailed && <Small>We couldn&apos;t load times. Go back and try again.</Small>}
                {slots && !slots.length && <Body>No open times in the next two weeks. Try another store, or call {store.name}.</Body>}
                {days.length > 0 && (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: space.lg }} style={{ marginRight: -space.lg }}>
                      {days.map((d) => {
                        const on = d.key === day?.key;
                        return (
                          <Pressable key={d.key} accessibilityRole="radio" accessibilityLabel={d.label} accessibilityState={{ selected: on }} onPress={() => (setDayKey(d.key), setSlot(null))} style={[s.day, on && s.dayOn]}>
                            <Text style={[s.dayWeek, on && { color: c.gold }]}>{d.weekday}</Text>
                            <Text style={[s.dayNum, on && { color: c.paper }]}>{d.date}</Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                    <View style={s.times}>
                      {day?.slots.map((sl) => {
                        const on = sl.startAt === slot?.startAt;
                        return (
                          <Pressable key={sl.startAt} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => (setSlot(sl), setError(null))} style={[s.time, on && s.timeOn]}>
                            <Text style={[s.timeText, on && { color: c.paper }]}>{fittingTime(sl.startAt, store.timezone).time}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Small>Times are in the store&apos;s local time.</Small>
                  </>
                )}
              </>
            )}

            {slot && (
              <>
                <H2 style={s.head}>Your details</H2>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <TextInput style={[s.input, s.half]} placeholder="First name" placeholderTextColor={c.muted} accessibilityLabel="First name" value={details.givenName} onChangeText={(t) => setDetails({ ...details, givenName: t })} autoComplete="given-name" textContentType="givenName" />
                  <TextInput style={[s.input, s.half]} placeholder="Last name" placeholderTextColor={c.muted} accessibilityLabel="Last name" value={details.familyName} onChangeText={(t) => setDetails({ ...details, familyName: t })} autoComplete="family-name" textContentType="familyName" />
                </View>
                <TextInput
                  style={[s.input, account && { opacity: 0.6 }]}
                  editable={!account}
                  placeholder="Email"
                  placeholderTextColor={c.muted}
                  accessibilityLabel="Email"
                  value={details.email}
                  onChangeText={(t) => setDetails({ ...details, email: t })}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                />
                <TextInput style={s.input} placeholder="Phone (optional)" placeholderTextColor={c.muted} accessibilityLabel="Phone, optional" value={details.phone} onChangeText={(t) => setDetails({ ...details, phone: t })} autoComplete="tel" keyboardType="phone-pad" textContentType="telephoneNumber" />
                <TextInput style={[s.input, { minHeight: 80, paddingTop: 14, textAlignVertical: 'top' }]} placeholder="Anything we should know? A wedding date, the look you want…" placeholderTextColor={c.muted} accessibilityLabel="Note for the store" value={note} onChangeText={setNote} multiline maxLength={400} />
                {service?.price ? <Small>{formatPrice(service.price)}, paid in store at your appointment.</Small> : null}
                <Small>Your name, email and phone go to Nyoni Couture&apos;s booking system (Square) so the store can confirm and reach you.</Small>
                {options.cancellationPolicy ? <Small>{options.cancellationPolicy}</Small> : null}
              </>
            )}
          </>
        )}
      </ScrollView>
      {slot && store ? (
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          {error ? <Small style={{ color: c.warn, textAlign: 'center' }}>{error}</Small> : null}
          <Button label={busy ? 'Booking…' : `Book ${fittingTime(slot.startAt, store.timezone).both}`} onPress={book} disabled={!ready || busy} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.paper },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  top: { height: 48, justifyContent: 'center', paddingHorizontal: space.sm },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  head: { marginTop: space.md },
  option: { backgroundColor: c.card, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, padding: 14, gap: 4 },
  optionOn: { borderColor: c.ink, borderWidth: 2, padding: 13 },
  optionName: { fontSize: 16, fontWeight: '600', color: c.ink, flexShrink: 1 },
  day: { width: 58, height: 70, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: c.ink, borderColor: c.ink },
  dayWeek: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase' },
  dayNum: { fontSize: 22, fontWeight: '700', color: c.ink },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.sm },
  time: { minWidth: 92, minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  timeOn: { backgroundColor: c.ink, borderColor: c.ink },
  timeText: { fontSize: 15, fontWeight: '600', color: c.ink },
  input: { backgroundColor: c.card, borderRadius: radius.sm, borderWidth: 1, borderColor: c.line, paddingHorizontal: space.md, minHeight: 54, fontSize: 17, color: c.ink },
  half: { flex: 1, minWidth: 0, width: '100%' },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, backgroundColor: c.paper, width: '100%', maxWidth: 560, alignSelf: 'center' },
  deposit: { backgroundColor: c.warnBg, borderRadius: radius.md, padding: space.md, gap: space.sm, marginTop: space.md },
  done: { width: '100%', maxWidth: 420, alignItems: 'center', gap: space.md },
  tick: { fontSize: 34, color: c.ink, backgroundColor: c.gold, width: 64, height: 64, borderRadius: 32, textAlign: 'center', lineHeight: 64, overflow: 'hidden' },
});
