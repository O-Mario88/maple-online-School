import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, ErrorText, Field, KeyValue, Loading, Screen } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { InvitedCheckout, TimeCheckout } from '@/features/public/teacher/TimeCheckout';
import { usePaySharedCheckout, useSharedCheckout } from '@/features/shared/shared-pages-api';
import { formatMoney } from '@/lib/finance/fees';
import { mockData } from '@/lib/mock';
import { SAMPLE_CHECKOUT } from '@/lib/navigation';
import { toast } from '@/lib/toast';

function LiveCheckout() {
  const query = useSharedCheckout();
  const pay = usePaySharedCheckout();
  const [method, setMethod] = useState('MTN MoMo');
  const [useWallet, setUseWallet] = useState(true);
  const [phone, setPhone] = useState('');
  const [receipt, setReceipt] = useState<string | null>(null);

  const c = query.data;
  const fromWallet = c && useWallet ? Math.min(c.wallet_ugx, c.price_ugx) : 0;
  const due = c ? Math.max(0, c.price_ugx - fromWallet) : 0;

  return (
    <Screen back title="Checkout" width="narrow">
      {query.isPending && !c ? <Loading label="Loading checkout" /> : null}
      {query.isError ? <ErrorText message={query.error.message} /> : null}
      {receipt ? (
        <Banner
          tone="good"
          title="Payment confirmed"
          body={`Receipt ${receipt} recorded via ${method}.`}
        />
      ) : null}
      {c ? (
        <>
          <Card title={c.item} subtitle={c.seller} icon="star">
            <KeyValue
              items={[
                { label: 'Price', value: formatMoney(c.price_ugx, 'UGX') },
                { label: 'From your wallet', value: fromWallet ? `− ${formatMoney(fromWallet, 'UGX')}` : '—' },
                { label: 'To pay now', value: formatMoney(due, 'UGX') },
              ]}
            />
            <Chip
              label={`Use wallet balance (${formatMoney(c.wallet_ugx, 'UGX')})`}
              selected={useWallet}
              onPress={() => setUseWallet((w) => !w)}
            />
          </Card>
          <Card title="Pay with" icon="wallet">
            <ChipRow>
              {c.methods
                .filter((x) => x !== 'Maple wallet')
                .map((x) => (
                  <Chip key={x} label={x} selected={method === x} onPress={() => setMethod(x)} />
                ))}
            </ChipRow>
            {method === 'Card' ? null : (
              <Field
                label="Phone number"
                placeholder="07XX XXX XXX"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />
            )}
            <Button
              label={pay.isPending ? 'Processing…' : `Pay ${formatMoney(due, 'UGX')}`}
              icon="lock"
              disabled={pay.isPending}
              onPress={() => {
                if (method !== 'Card' && !phone.trim()) {
                  toast('Enter your mobile money phone number.');
                  return;
                }
                pay.mutate(
                  {
                    item: c.item,
                    seller: c.seller,
                    price_ugx: c.price_ugx,
                    use_wallet: useWallet,
                    payment_method: method,
                    phone_number: phone.trim(),
                  },
                  {
                    onSuccess: (order) => {
                      setReceipt(order.receipt_ref);
                      toast(`Payment confirmed (${order.receipt_ref}).`);
                    },
                    onError: (err) => toast(err.message),
                  },
                );
              }}
            />
          </Card>
          <Banner tone="good" title="Protected payment" body={c.guarantee} />
        </>
      ) : null}
    </Screen>
  );
}

/** Inventory 17: one checkout for courses, lessons and events, with mobile money first. */
export default function CheckoutScreen() {
  const [method, setMethod] = useState('MTN MoMo');
  const [useWallet, setUseWallet] = useState(true);
  const mock = useMemo(() => mockData(), []);
  const booked = useLocalSearchParams<{ teacher?: string; mode?: string; at?: string; booking?: string }>();
  if (!mock && booked.teacher && booked.mode && booked.at) return <TimeCheckout handle={booked.teacher} mode={booked.mode} at={booked.at} />;
  if (!mock && Number(booked.booking) > 0) return <InvitedCheckout booking={Number(booked.booking)} />;
  if (!mock) return <LiveCheckout />;
  return (
    <PreviewScreen back title="Checkout" width="narrow">
      {(m) => {
        const c = m.shared.checkout;
        const fromWallet = useWallet ? Math.min(c.walletUGX, c.priceUGX) : 0;
        const due = c.priceUGX - fromWallet;
        return (
          <>
            <Card title={c.item} subtitle={c.seller} icon="star">
              <KeyValue
                items={[
                  { label: 'Price', value: formatMoney(c.priceUGX, 'UGX') },
                  { label: 'From your wallet', value: fromWallet ? `− ${formatMoney(fromWallet, 'UGX')}` : '—' },
                  { label: 'To pay now', value: formatMoney(due, 'UGX') },
                ]}
              />
              <Chip label={`Use wallet balance (${formatMoney(c.walletUGX, 'UGX')})`} selected={useWallet} onPress={() => setUseWallet((w) => !w)} />
            </Card>
            <Card title="Pay with" icon="wallet">
              <ChipRow>
                {c.methods
                  .filter((x) => x !== 'Maple wallet')
                  .map((x) => (
                    <Chip key={x} label={x} selected={method === x} onPress={() => setMethod(x)} />
                  ))}
              </ChipRow>
              {method === 'Card' ? null : <Field label="Phone number" placeholder="07XX XXX XXX" keyboardType="phone-pad" />}
              <Button label={`Pay ${formatMoney(due, 'UGX')}`} icon="lock" onPress={() => router.push(SAMPLE_CHECKOUT)} />
            </Card>
            <Banner tone="good" title="Protected payment" body={c.guarantee} />
          </>
        );
      }}
    </PreviewScreen>
  );
}
