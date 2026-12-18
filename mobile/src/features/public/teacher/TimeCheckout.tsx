/**
 * Checkout for a time booked on a teacher's page (/checkout?teacher=…&mode=…&at=…): the checkout design's cards
 * with the session, its time and price, and mobile money or card. Tutoring is paid directly, so no wallet balance
 * is offered (Edwin's decision of 10 Dec 2026). The session is booked once the payment is approved.
 */
import { useRef, useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, ErrorText, Field, KeyValue, Loading, Screen } from '@/components/ui';
import { newIdempotencyKey } from '@/lib/api/use-submit';
import { formatMoney } from '@/lib/finance/fees';
import { toast } from '@/lib/toast';
import { type TimeBooking, useBookTime } from '@/lib/tutoring/queries';

import { useStorefront } from './storefront-api';
import type { TeacherPage } from './types';

const METHODS = [
  { label: 'MTN MoMo', value: 'mtn_momo' },
  { label: 'Airtel Money', value: 'airtel_money' },
  { label: 'Card', value: 'card' },
] as const;

type Method = (typeof METHODS)[number]['value'];
type Paid = { status: string };

/** The day and time the instant stands for on the teacher's page, or null when the page no longer offers it. */
function offered(t: TeacherPage, mode: string, at: string): string | null {
  for (const d of t.booking.days ?? []) {
    const time = Object.entries(d.startsAt ?? {}).find(([, iso]) => iso === at)?.[0];
    const open = mode === 'group' && d.groupSlots ? d.groupSlots : d.slots;
    if (time && open.includes(time)) return `${d.day} ${d.date}, ${time}`;
  }
  return null;
}

export function TimeCheckoutView({ t, mode, at, onPay }: { t: TeacherPage; mode: string; at: string; onPay: (b: TimeBooking) => Promise<Paid> }) {
  const [method, setMethod] = useState<Method>('mtn_momo');
  const [phone, setPhone] = useState('');
  const [paying, setPaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const m = t.booking.modes.find((x) => x.key === mode);
  const when = offered(t, mode, at);

  if (!m || !when || t.booking.tutor == null) {
    return <Banner tone="warning" title="That time isn’t open any more" body={`Go back to ${t.name}'s page and pick another time.`} />;
  }
  const tutor = t.booking.tutor;
  const pay = async () => {
    const number = phone.replace(/\s+/g, '');
    if (method !== 'card' && !number) {
      toast('Enter your mobile money phone number.');
      return;
    }
    setPaying(true);
    try {
      const b = await onPay({ tutor, mode: mode === 'group' ? 'group' : 'one', at, method, phone: number });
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
        <Banner tone="good" title="Approve the payment on your phone" body={`Your session with ${t.name} is booked as soon as the payment goes through.`} />
      ) : null}
      <Card title={m.title} subtitle={`${t.name} · ${when}`} icon="star">
        <KeyValue
          items={[
            { label: 'Price', value: formatMoney(m.priceUGX, 'UGX') },
            { label: 'Length', value: `${m.minutes} minutes` },
            { label: 'To pay now', value: formatMoney(m.priceUGX, 'UGX') },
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
        <Button label={paying ? 'Processing…' : `Pay ${formatMoney(m.priceUGX, 'UGX')}`} icon="lock" disabled={paying || waiting} onPress={() => void pay()} />
      </Card>
      <Banner tone="good" title="Protected payment" body="You pay through Maple's payment provider, and the session is booked once the payment is approved." />
    </>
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
