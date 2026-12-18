import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { formatMoney } from '@/lib/finance/fees';

import { Brand, CARD_SHADOW } from '../palette';
import { dayNumber, monthOf } from './sessions';
import type { BookingDay, TeacherPage } from './types';

/** Days shown at a time; the arrows page through the rest. */
const DAYS_SHOWN = 5;

/**
 * Book tutoring, as Edwin's mockup draws it (18 Dec 2026): 1-on-1 or group, a day and an open time in East Africa
 * Time, then Continue to booking, paid with mobile money. Without published times it shows the 1-on-1 offer.
 */
export function BookingCard({ t }: { t: TeacherPage }) {
  if (t.booking.modes.length === 0) return null;
  if (t.booking.days && t.booking.days.length > 0) return <SlotBooking t={t} days={t.booking.days} />;
  return <OfferBooking t={t} />;
}

function Head() {
  return (
    <View style={styles.head}>
      <Icon name="calendar" size={28} color={Brand.blue} />
      <Text style={styles.title} accessibilityRole="header">
        Book tutoring
      </Text>
    </View>
  );
}

function PayNote() {
  return (
    <View style={styles.pay}>
      <Icon name="wallet" size={20} color={Brand.muted} />
      <Text style={styles.payText}>Pay with mobile money</Text>
    </View>
  );
}

/** The teacher's 1-on-1 offer; learners book a session in the Live hub. */
function OfferBooking({ t }: { t: TeacherPage }) {
  const mode = t.booking.modes[0];
  const open = t.booking.available !== false;
  return (
    <View style={styles.card}>
      <Head />
      <View style={styles.offer}>
        <View style={styles.flex}>
          <Text style={styles.offerTitle}>{mode.title}</Text>
          <Text style={styles.muted}>{`${mode.minutes} minutes`}</Text>
        </View>
        <Text style={styles.price}>{formatMoney(mode.priceUGX, 'UGX')}</Text>
      </View>
      {open ? null : <Text style={styles.muted}>Not taking new bookings right now.</Text>}
      <Pressable style={[styles.book, !open && styles.disabled]} disabled={!open} onPress={() => router.push('/learn/live')} accessibilityRole="button">
        <Text style={styles.bookText}>{open ? 'Continue to booking' : 'Unavailable'}</Text>
        {open ? <Icon name="arrowRight" size={20} color={Brand.surface} /> : null}
      </Pressable>
      <PayNote />
    </View>
  );
}

/** Pick 1-on-1 or group, a day and a time, then continue to checkout. */
function SlotBooking({ t, days }: { t: TeacherPage; days: readonly BookingDay[] }) {
  const modes = t.booking.modes;
  const [modeKey, setModeKey] = useState(modes[0].key);
  // A group class has its own times where a 1:1 is taken but seats are left.
  const slotsOf = (d: BookingDay, key: string): readonly string[] => (key === 'group' && d.groupSlots ? d.groupSlots : d.slots);
  const firstOpen = days.find((d) => slotsOf(d, modeKey).length > 0) ?? days[0];
  const [dayKey, setDayKey] = useState(firstOpen.key);
  const day = days.find((d) => d.key === dayKey) ?? firstOpen;
  const [page, setPage] = useState(Math.floor(Math.max(days.indexOf(day), 0) / DAYS_SHOWN));
  const daySlots = slotsOf(day, modeKey);
  const [slot, setSlot] = useState<string | null>(daySlots[0] ?? null);
  const mode = modes.find((m) => m.key === modeKey) ?? modes[0];
  // A time in a session the teacher created is booked at the session's own title, price and length.
  const offer = (slot ? day.sessions?.[slot] : undefined) ?? mode;
  const shown = days.slice(page * DAYS_SHOWN, (page + 1) * DAYS_SHOWN);
  const lastPage = Math.ceil(days.length / DAYS_SHOWN) - 1;

  const pickDay = (key: string) => {
    const next = days.find((d) => d.key === key);
    setDayKey(key);
    setSlot(next ? (slotsOf(next, modeKey)[0] ?? null) : null);
  };
  const pickMode = (key: string) => {
    setModeKey(key);
    const open = slotsOf(day, key);
    setSlot(slot && open.includes(slot) ? slot : (open[0] ?? null));
  };
  // A real build books the time's instant through checkout; the design build opens its sample checkout.
  const book = () => {
    const at = slot ? day.startsAt?.[slot] : undefined;
    if (at) router.push({ pathname: '/checkout', params: { teacher: t.handle, mode: mode.key, at } });
    else router.push('/checkout');
  };

  return (
    <View style={styles.card}>
      <Head />
      <View style={styles.modes} accessibilityRole="tablist">
        {modes.map((m) => {
          const on = m.key === modeKey;
          return (
            <Pressable key={m.key} style={[styles.mode, on && styles.modeOn]} onPress={() => pickMode(m.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.modeText, on && styles.modeTextOn]}>{m.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.month}>
        <Pressable style={[styles.arrow, page === 0 && styles.disabled]} disabled={page === 0} onPress={() => setPage(page - 1)} accessibilityRole="button" accessibilityLabel="Earlier days" accessibilityState={{ disabled: page === 0 }}>
          <Icon name="chevronLeft" size={18} color={Brand.ink} />
        </Pressable>
        <Text style={styles.monthText}>{monthOf(shown[0]?.key ?? '')}</Text>
        <Pressable style={[styles.arrow, page >= lastPage && styles.disabled]} disabled={page >= lastPage} onPress={() => setPage(page + 1)} accessibilityRole="button" accessibilityLabel="Later days" accessibilityState={{ disabled: page >= lastPage }}>
          <Icon name="chevronRight" size={18} color={Brand.ink} />
        </Pressable>
      </View>
      <View style={styles.days}>
        {shown.map((d) => {
          const on = d.key === dayKey;
          const full = slotsOf(d, modeKey).length === 0;
          return (
            <Pressable
              key={d.key}
              style={[styles.day, on && styles.dayOn, full && styles.dayFull]}
              onPress={() => pickDay(d.key)}
              disabled={full}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: full }}
              accessibilityLabel={`${d.day} ${d.date}${full ? ', fully booked' : ''}`}>
              <Text style={[styles.dayName, on && styles.onText]}>{d.day}</Text>
              <Text style={[styles.dayNumber, on && styles.onText]}>{dayNumber(d.key, d.date)}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.between}>
        <Text style={styles.label}>Available times</Text>
        <View style={styles.zone}>
          <Icon name="clock" size={16} color={Brand.muted} />
          <Text style={styles.muted}>East Africa Time</Text>
        </View>
      </View>
      <View style={styles.slots}>
        {daySlots.length === 0 ? <Text style={styles.muted}>Fully booked. Pick another day.</Text> : null}
        {daySlots.map((s) => {
          const on = s === slot;
          return (
            <Pressable key={s} style={[styles.slot, on && styles.slotOn]} onPress={() => setSlot(s)} accessibilityRole="radio" accessibilityLabel={s} accessibilityState={{ selected: on }}>
              <Text style={[styles.slotText, on && styles.onText]}>{s}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.offer}>
        <View style={styles.flex}>
          <Text style={styles.offerTitle}>{offer.title}</Text>
          <Text style={styles.muted}>{`${offer.minutes} minutes`}</Text>
        </View>
        <Text style={styles.price}>{formatMoney(offer.priceUGX, 'UGX')}</Text>
      </View>
      <Pressable style={[styles.book, !slot && styles.disabled]} disabled={!slot} onPress={book} accessibilityRole="button" accessibilityLabel={slot ? `Continue to booking, ${day.day} ${slot}` : 'Pick a time'}>
        <Text style={styles.bookText}>{slot ? 'Continue to booking' : 'Pick a time'}</Text>
        {slot ? <Icon name="arrowRight" size={20} color={Brand.surface} /> : null}
      </Pressable>
      <PayNote />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  card: { gap: 14, padding: 20, borderRadius: 16, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line, ...CARD_SHADOW },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { fontSize: 25, fontWeight: '800', color: Brand.ink, letterSpacing: -0.4 },
  muted: { fontSize: 14, color: Brand.muted },
  modes: { flexDirection: 'row', borderRadius: 8, borderWidth: 1, borderColor: Brand.line },
  mode: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 36, borderRadius: 7, borderWidth: 1.5, borderColor: 'transparent' },
  modeOn: { backgroundColor: Brand.blueSoft, borderColor: Brand.blue },
  modeText: { fontSize: 15, color: Brand.ink },
  modeTextOn: { color: Brand.blue, fontWeight: '700' },
  month: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, borderColor: Brand.line, alignItems: 'center', justifyContent: 'center' },
  monthText: { fontSize: 16, fontWeight: '700', color: Brand.ink },
  days: { flexDirection: 'row', gap: 8 },
  day: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: Brand.line },
  dayOn: { backgroundColor: Brand.blue, borderColor: Brand.blue },
  dayFull: { opacity: 0.4 },
  dayName: { fontSize: 13, color: Brand.body },
  dayNumber: { fontSize: 18, fontWeight: '700', color: Brand.ink },
  onText: { color: Brand.surface },
  label: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  zone: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: Brand.line },
  slot: { flexBasis: '46%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 7, borderWidth: 1, borderColor: Brand.line },
  slotOn: { backgroundColor: Brand.blue, borderColor: Brand.blue },
  slotText: { fontSize: 15, color: Brand.ink },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  offerTitle: { fontSize: 18, fontWeight: '700', color: Brand.ink },
  price: { fontSize: 20, fontWeight: '800', color: Brand.ink },
  book: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 44, borderRadius: 8, backgroundColor: Brand.blue },
  bookText: { fontSize: 17, fontWeight: '700', color: Brand.surface },
  pay: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  payText: { fontSize: 15, color: Brand.body },
  disabled: { opacity: 0.45 },
});
