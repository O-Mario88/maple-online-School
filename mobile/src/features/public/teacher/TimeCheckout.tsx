/**
 * Checkout for a time booked on a teacher's page (/checkout?teacher=…&mode=…&at=…), or for a place in a tutoring
 * session the teacher added the learner to (/checkout?booking=…): the checkout design's cards
 * with the session, its time and price, and mobile money or card. Tutoring is paid directly, so no wallet balance
 * is offered (Edwin's decision of 10 Dec 2026). The session is booked once the payment is approved.
 */
import { useRef, useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, ErrorText, Field, KeyValue, Loading, Screen } from '@/components/ui';
import { newIdempotencyKey } from '@/lib/api/use-submit';
import { formatMoney } from '@/lib/finance/fees';
import { toast } from '@/lib/toast';
import { type TimeBooking, useBookTime, usePayBooking, useRescueBookings } from '@/lib/tutoring/queries';

import { useStorefront } from './storefront-api';
import type { SessionOffer, TeacherPage } from './types';

const METHODS = [
  { label: 'MTN MoMo', value: 'mtn_momo' },
  { label: 'Airtel Money', value: 'airtel_money' },
  { label: 'Card', value: 'card' },
] as const;

type Method = (typeof METHODS)[number]['value'];
type Paid = { status: string };

/** Teachers' times are shown in East Africa Time, the zone the teacher's page offers them in. */
const TEACHER_ZONE = 'Africa/Kampala';
/** Places still waiting to be paid for. */
const PAYABLE = new Set(['invited', 'payment_failed', 'awaiting_payment']);

/** The day and time the instant stands for on the teacher's page, and the teacher's own session there if it is
 * one; null when the page no longer offers it. */
function offered(t: TeacherPage, mode: string, at: string): { when: string; session?: SessionOffer } | null {
  for (const d of t.booking.days ?? []) {
    const time = Object.entries(d.startsAt ?? {}).find(([, iso]) => iso === at)?.[0];
    const open = mode === 'group' && d.groupSlots ? d.groupSlots : d.slots;
    if (time && open.includes(time)) return { when: `${d.day} ${d.date}, ${time}`, session: d.sessions?.[time] };
  }
  return null;
}

/** Pays for one session: what it is, its price and length, and mobile money or card. */
function PayPanel({
  title,
  subtitle,
  teacher,
  priceUGX,
  minutes,
  onPay,
}: {
  title: string;
  subtitle: string;
  teacher: string;
  priceUGX: number;
  minutes: number;
  onPay: (method: Method, phone: string) => Promise<Paid>;
}) {
  const [method, setMethod] = useState<Method>('mtn_momo');
  const [phone, setPhone] = useState('');
  const [paying, setPaying] = useState(false);
  const [waiting, setWaiting] = useState(false);

  const pay = async () => {
    const number = phone.replace(/\s+/g, '');
    if (method !== 'card' && !number) {
      toast('Enter your mobile money phone number.');
      return;
    }
    setPaying(true);
    try {
      const b = await onPay(method, number);
      setWaiting(b.status === 'awaiting_payment');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      {waiting ? (
        <Banner tone="good" title="Approve the payment on your phone" body={`Your session with ${teacher} is booked as soon as the payment goes through.`} />
      ) : null}
      <Card title={title} subtitle={subtitle} icon="star">
        <KeyValue
          items={[
            { label: 'Price', value: formatMoney(priceUGX, 'UGX') },
            { label: 'Length', value: `${minutes} minutes` },
            { label: 'To pay now', value: formatMoney(priceUGX, 'UGX') },
          ]}
        />
      </Card>
      <Card title="Pay with" icon="wallet">
        <ChipRow>
          {METHODS.map((x) => (
            <Chip key={x.value} label={x.label} selected={method === x.value} onPress={() => setMethod(x.value)} />
          ))}
        </ChipRow>
        {method === 'card' ? null : (
          <Field label="Phone number" placeholder="07XX XXX XXX" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        )}
        <Button label={paying ? 'Processing…' : `Pay ${formatMoney(priceUGX, 'UGX')}`} icon="lock" disabled={paying || waiting} onPress={() => void pay()} />
      </Card>
      <Banner tone="good" title="Protected payment" body="You pay through Maple's payment provider, and the session is booked once the payment is approved." />
    </>
  );
}

export function TimeCheckoutView({ t, mode, at, onPay }: { t: TeacherPage; mode: string; at: string; onPay: (b: TimeBooking) => Promise<Paid> }) {
  const m = t.booking.modes.find((x) => x.key === mode);
  const found = offered(t, mode, at);
  if (!m || !found || t.booking.tutor == null) {
    return <Banner tone="warning" title="That time isn’t open any more" body={`Go back to ${t.name}'s page and pick another time.`} />;
  }
  const tutor = t.booking.tutor;
  const offer = found.session ?? m;
  return (
    <PayPanel
      title={offer.title}
      subtitle={`${t.name} · ${found.when}`}
      teacher={t.name}
      priceUGX={offer.priceUGX}
      minutes={offer.minutes}
      onPay={(method, phone) => onPay({ tutor, mode: mode === 'group' ? 'group' : 'one', at, method, phone })}
    />
  );
}

/** A place the teacher added the learner to, as the bookings list gives it. */
export type Invite = {
  id: number;
  tutor_name: string;
  subject: string;
  starts_at: string | null;
  minutes: number;
  price_minor: number;
  status: string;
};

/** "Mon Dec 21, 4:00 PM" in East Africa Time, as the teacher's page shows its times. */
function sessionTime(iso: string): string {
  const d = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TEACHER_ZONE, ...o }).format(d);
  return `${part({ weekday: 'short' })} ${part({ month: 'short', day: 'numeric' })}, ${part({ hour: 'numeric', minute: '2-digit' })}`;
}

/** Pays for the place in a tutoring session the teacher added the learner to (/checkout?booking=…). */
export function InvitedCheckoutView({ b, onPay }: { b: Invite | null; onPay: (p: { method: Method; phone: string }) => Promise<Paid> }) {
  if (b?.status === 'booked' || b?.status === 'done') {
    return <Banner tone="good" title="You’re booked" body={`${b.subject} with ${b.tutor_name} is in your sessions.`} />;
  }
  if (!b || !b.starts_at || !PAYABLE.has(b.status)) {
    return <Banner tone="warning" title="This invitation isn’t open any more" body="Ask your teacher to add you again." />;
  }
  return (
    <PayPanel
      title={b.subject}
      subtitle={`${b.tutor_name} · ${sessionTime(b.starts_at)}`}
      teacher={b.tutor_name}
      priceUGX={b.price_minor}
      minutes={b.minutes}
      onPay={(method, phone) => onPay({ method, phone })}
    />
  );
}

/** The real checkout of a booked time: the teacher's page from the API, booked with one key per attempt. */
export function TimeCheckout({ handle, mode, at }: { handle: string; mode: string; at: string }) {
  const state = useStorefront(handle);
  const book = useBookTime();
  const key = useRef(newIdempotencyKey());
  return (
    <Screen back title="Checkout" width="narrow">
      {state.status === 'loading' ? <Loading label="Loading checkout" /> : null}
      {state.status === 'missing' || state.status === 'failed' ? <ErrorText message="We couldn't load this teacher's page." /> : null}
      {state.status === 'ready' ? (
        <TimeCheckoutView t={state.page} mode={mode} at={at} onPay={(b) => book.mutateAsync({ ...b, key: key.current })} />
      ) : null}
    </Screen>
  );
}

/** The real checkout of a place the teacher invited the learner to: their bookings from the API, paid once. */
export function InvitedCheckout({ booking }: { booking: number }) {
  const list = useRescueBookings();
  const pay = usePayBooking();
  const b = list.data?.find((x) => x.id === booking) ?? null;
  return (
    <Screen back title="Checkout" width="narrow">
      {list.isPending ? <Loading label="Loading checkout" /> : null}
      {list.isError ? <ErrorText message={list.error.message} /> : null}
      {list.data ? <InvitedCheckoutView b={b} onPay={(p) => pay.mutateAsync({ id: booking, ...p })} /> : null}
    </Screen>
  );
}
