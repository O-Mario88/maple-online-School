import { useState } from 'react';

import { Banner, Button, Card, Chip, ChipRow, Field, KeyValue, PageColumns } from '@/components/ui';
import { formatMoney } from '@/lib/finance/fees';

/** What the checkout sells and how it can be paid: the sample's in a design build, the API's in a real one. */
export interface CheckoutFacts {
  item: string;
  seller: string;
  priceUGX: number;
  walletUGX: number;
  methods: readonly string[];
  guarantee: string;
}

export interface CheckoutChoice {
  method: string;
  useWallet: boolean;
  phone: string;
}

interface CheckoutViewProps {
  c: CheckoutFacts;
  onPay: (choice: CheckoutChoice) => void;
  busy?: boolean;
  /** The receipt of the payment just made, shown above the checkout. */
  receipt?: string | null;
}

/** Inventory 17, the approved design: one checkout for courses, lessons and events, with mobile money first. */
export function CheckoutView({ c, onPay, busy = false, receipt = null }: CheckoutViewProps) {
  const [method, setMethod] = useState('MTN MoMo');
  const [useWallet, setUseWallet] = useState(true);
  const [phone, setPhone] = useState('');
  const fromWallet = useWallet ? Math.min(c.walletUGX, c.priceUGX) : 0;
  const due = Math.max(0, c.priceUGX - fromWallet);
  // The Accounting page's two columns: paying on the left, the order and its guarantee in the rail. On a phone
  // they stack as before: the order, how to pay, then the guarantee.
  const order = (
    <>
      {receipt ? <Banner tone="good" title="Payment confirmed" body={`Receipt ${receipt} recorded via ${method}.`} /> : null}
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
    </>
  );
  return (
    <PageColumns railTop={order} rail={<Banner tone="good" title="Protected payment" body={c.guarantee} />}>
      <Card title="Pay with" icon="wallet">
        <ChipRow>
          {c.methods
            .filter((x) => x !== 'Maple wallet')
            .map((x) => (
              <Chip key={x} label={x} selected={method === x} onPress={() => setMethod(x)} />
            ))}
        </ChipRow>
        {method === 'Card' ? null : <Field label="Phone number" placeholder="07XX XXX XXX" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />}
        <Button label={busy ? 'Processing…' : `Pay ${formatMoney(due, 'UGX')}`} icon="lock" disabled={busy} onPress={() => onPay({ method, useWallet, phone: phone.trim() })} />
      </Card>
    </PageColumns>
  );
}
