import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { ErrorText, Loading, Screen } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { InvitedCheckout, TimeCheckout } from '@/features/public/teacher/TimeCheckout';
import { type CheckoutChoice, CheckoutView } from '@/features/shared/pages/CheckoutView';
import { usePaySharedCheckout, useSharedCheckout } from '@/features/shared/shared-pages-api';
import { mockData } from '@/lib/mock';
import { SAMPLE_CHECKOUT } from '@/lib/navigation';
import { toast } from '@/lib/toast';

const TITLE = 'Checkout';

/** A real build: the approved checkout on the API's item, wallet and methods, paying through the API. */
function LiveCheckout() {
  const query = useSharedCheckout();
  const pay = usePaySharedCheckout();
  const [receipt, setReceipt] = useState<string | null>(null);
  const c = query.data;
  const send = ({ method, useWallet, phone }: CheckoutChoice) => {
    if (!c) return;
    if (method !== 'Card' && !phone) {
      toast('Enter your mobile money phone number.');
      return;
    }
    pay.mutate(
      { item: c.item, seller: c.seller, price_ugx: c.price_ugx, use_wallet: useWallet, payment_method: method, phone_number: phone },
      {
        onSuccess: (order) => {
          setReceipt(order.receipt_ref);
          toast(`Payment confirmed (${order.receipt_ref}).`);
        },
        onError: (err) => toast(err.message),
      },
    );
  };
  return (
    <Screen back title={TITLE} width="narrow">
      {query.isPending && !c ? <Loading label="Loading checkout" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      {c ? (
        <CheckoutView
          c={{ item: c.item, seller: c.seller, priceUGX: c.price_ugx, walletUGX: c.wallet_ugx, methods: c.methods, guarantee: c.guarantee }}
          onPay={send}
          busy={pay.isPending}
          receipt={receipt}
        />
      ) : null}
    </Screen>
  );
}

/** Inventory 17: one checkout for courses, lessons and events, with mobile money first. */
export default function CheckoutScreen() {
  const mock = useMemo(() => mockData(), []);
  const booked = useLocalSearchParams<{ teacher?: string; mode?: string; at?: string; booking?: string }>();
  if (!mock && booked.teacher && booked.mode && booked.at) return <TimeCheckout handle={booked.teacher} mode={booked.mode} at={booked.at} />;
  if (!mock && Number(booked.booking) > 0) return <InvitedCheckout booking={Number(booked.booking)} />;
  if (!mock) return <LiveCheckout />;
  return (
    <PreviewScreen back title={TITLE} width="narrow">
      {(m) => <CheckoutView c={m.shared.checkout} onPay={() => router.push(SAMPLE_CHECKOUT)} />}
    </PreviewScreen>
  );
}
