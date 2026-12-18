import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { bookingQuote } from '@/lib/booking';
import { formatMoney } from '@/lib/finance/fees';

import { Brand } from '../palette';
import type { BookingDay, TeacherPage } from './types';

interface BookingProps {
  t: TeacherPage;
  refParam: string | undefined;
}

/** The booking card: the design's day-and-time picker where the teacher publishes open times, else the 1:1 offer as stored. */
export function BookingCard({ t, refParam }: BookingProps) {
  if (t.booking.modes.length === 0) return null;
  if (t.booking.days && t.booking.days.length > 0) return <SlotBooking t={t} days={t.booking.days} refParam={refParam} />;
  return <OfferBooking t={t} />;
}

function Head({ t, sub }: { t: TeacherPage; sub: string }) {
  return (
    <View style={styles.head}>
      <View style={styles.headIcon}>
        <Icon name="calendar" size={22} color={Brand.blue} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.title} accessibilityRole="header">
          Book a Live Class or Tutoring Session
        </Text>
        <Text style={styles.muted}>{`Get personal help from ${t.name.split(' ').slice(0, 2).join(' ')}. ${sub}`}</Text>
      </View>
    </View>
  );
}

/** The teacher's 1:1 offer; learners book a session in the Live hub, paid from their Maple wallet. */
function OfferBooking({ t }: { t: TeacherPage }) {
  const mode = t.booking.modes[0];
  const open = t.booking.available !== false;
  return (
    <View style={styles.card}>
      <Head t={t} sub="One-to-one, online." />
      <View style={styles.quote}>
        <Text style={styles.quoteTitle}>{mode.title}</Text>
        <Text style={styles.price}>
          {formatMoney(mode.priceUGX, 'UGX')}
          <Text style={styles.muted}>{` / ${mode.minutes} minutes`}</Text>
        </Text>
        <Text style={styles.muted}>
          {open ? 'Book a session in Live Classes and pay from your Maple wallet.' : 'Not taking new bookings right now.'}
        </Text>
        <Pressable style={[styles.book, !open && styles.disabled]} disabled={!open} onPress={() => router.push('/learn/live')} accessibilityRole="button">
          <Icon name="calendar" size={18} color={Brand.surface} />
          <Text style={styles.bookText}>{open ? 'Book a session' : 'Unavailable'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Pick 1:1 or group, a day and a time, then book in one tap. The commission depends on how the learner arrived. */
function SlotBooking({ t, days, refParam }: BookingProps & { days: readonly BookingDay[] }) {
  const b = { ...t.booking, days };
  const [modeKey, setModeKey] = useState(b.modes[0].key);
  // A group class has its own times where a 1:1 is taken but seats are left.
  const slotsOf = (d: BookingDay, key: string): readonly string[] => (key === 'group' && d.groupSlots ? d.groupSlots : d.slots);
  const firstOpen = b.days.find((d) => slotsOf(d, modeKey).length > 0) ?? b.days[0];
  const [dayKey, setDayKey] = useState(firstOpen.key);
  const day = b.days.find((d) => d.key === dayKey) ?? firstOpen;
  const daySlots = slotsOf(day, modeKey);
  const [slot, setSlot] = useState<string | null>(daySlots[0] ?? null);
  const mode = b.modes.find((m) => m.key === modeKey) ?? b.modes[0];
  // A time in a session the teacher created is booked at the session's own title, price and length.
  const offer = (slot ? day.sessions?.[slot] : undefined) ?? mode;
  const quote = bookingQuote(offer.priceUGX, refParam);
  const pct = Math.round(quote.commissionRate * 100);
  const firstName = t.name.replace(/^(Mr|Ms|Mrs|Dr)\.\s*/, '').split(' ')[0];

  const pickDay = (key: string) => {
    const next = b.days.find((d) => d.key === key);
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
      <Head t={t} sub="Choose a time that works for you." />
      <View style={styles.modes} accessibilityRole="tablist">
        {b.modes.map((m) => {
          const on = m.key === modeKey;
          return (
            <Pressable key={m.key} style={[styles.mode, on && styles.modeOn]} onPress={() => pickMode(m.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.modeText, on && styles.modeTextOn]}>{m.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.days}>
        {b.days.map((d) => {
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
              <Text style={[styles.dayText, on && styles.dayTextOn]}>{d.day}</Text>
              <Text style={[styles.dayDate, on && styles.dayTextOn]}>{d.date}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.slots}>
        {daySlots.length === 0 ? <Text style={styles.muted}>Fully booked. Pick another day.</Text> : null}
        {daySlots.map((s) => {
          const on = s === slot;
          return (
            <Pressable key={s} style={[styles.slot, on && styles.slotOn]} onPress={() => setSlot(s)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Text style={[styles.slotText, on && styles.slotTextOn]}>{s}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.quote}>
        <View style={styles.between}>
          <Text style={styles.quoteTitle}>{offer.title}</Text>
          <Text style={[styles.commission, quote.direct ? styles.commissionZero : styles.commissionStd]}>{`${pct}% Commission`}</Text>
        </View>
        <Text style={styles.price}>
          {formatMoney(offer.priceUGX, 'UGX')}
          <Text style={styles.muted}>{` / ${offer.minutes} minutes`}</Text>
        </Text>
        <Text style={styles.muted}>
          {quote.direct
            ? `You came through ${firstName}'s own link, so the full amount goes to the teacher (0% commission).`
            : `Booked through Maple: ${firstName} receives ${formatMoney(quote.teacherGetsUGX, 'UGX')} after Maple's ${pct}% fee. Use the teacher's own link and they keep 100%.`}
        </Text>
        <Pressable style={[styles.book, !slot && styles.disabled]} disabled={!slot} onPress={book} accessibilityRole="button">
          <Icon name="calendar" size={18} color={Brand.surface} />
          <Text style={styles.bookText}>{slot ? `Book ${day.day} ${slot}` : 'Pick a time'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  card: { gap: 14, padding: 18, borderRadius: 16, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line },
  head: { flexDirection: 'row', gap: 12 },
  headIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: Brand.blueSoft, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '700', color: Brand.ink },
  muted: { fontSize: 13, lineHeight: 19, color: Brand.muted },
  modes: { flexDirection: 'row', gap: 6 },
  mode: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Brand.line },
  modeOn: { backgroundColor: Brand.blue, borderColor: Brand.blue },
  modeText: { fontSize: 14, color: Brand.ink },
  modeTextOn: { color: Brand.surface, fontWeight: '600' },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Brand.line },
  dayOn: { backgroundColor: Brand.blue, borderColor: Brand.blue },
  dayFull: { opacity: 0.4 },
  dayText: { fontSize: 13, color: Brand.ink },
  dayDate: { fontSize: 12, color: Brand.body },
  dayTextOn: { color: Brand.surface, fontWeight: '600' },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { flexBasis: '30%', flexGrow: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Brand.line },
  slotOn: { backgroundColor: Brand.blue, borderColor: Brand.blue },
  slotText: { fontSize: 13, color: Brand.ink },
  slotTextOn: { color: Brand.surface, fontWeight: '600' },
  quote: { gap: 8, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: Brand.line },
  quoteTitle: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  commission: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4, overflow: 'hidden' },
  commissionZero: { color: Brand.green, backgroundColor: Brand.greenSoft },
  commissionStd: { color: Brand.amber, backgroundColor: Brand.amberSoft },
  price: { fontSize: 18, fontWeight: '800', color: Brand.ink },
  book: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 10, backgroundColor: Brand.blue, marginTop: 4 },
  bookText: { fontSize: 15, fontWeight: '600', color: Brand.surface },
  disabled: { opacity: 0.45 },
});
