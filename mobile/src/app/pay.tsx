import { useState } from 'react';

import { Button, Card, Chip, ChipRow, EmptyState, Field, KeyValue, Screen, Table } from '@/components/ui';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { formatMoney } from '@/lib/finance/fees';
import { router } from 'expo-router';
import { SAMPLE_CHECKOUT } from '@/lib/navigation';

const METHODS = ['MTN MoMo', 'Airtel Money', 'Card'] as const;
type Method = (typeof METHODS)[number];

/**
 * A real build without a link: an invoice opens only from the private link its school sent (/pay/<token>),
 * so this says how that link arrives and offers the signed-in fees page instead of a sample family's invoice.
 */
function PayWithoutLink() {
  return (
    <PublicFrame>
      <Screen title="Pay school fees" subtitle="Secure payment link" width="narrow">
        <EmptyState
          icon="lock"
          title="Open the payment link the school sent"
          body="A school sends each family a private link to pay an invoice, by WhatsApp, SMS or email. Open that link, or sign in to pay from your fees page."
          action={<Button label="Sign in to pay fees" onPress={() => router.push('/sign-in')} />}
        />
      </Screen>
    </PublicFrame>
  );
}

/** Inventory 12: a fee payment link a parent can open and pay without an account. */
export default function PayLinkScreen() {
  if (!mockData()) return <PayWithoutLink />;
  return <SamplePayLink />;
}

function SamplePayLink() {
  const [method, setMethod] = useState<Method>('MTN MoMo');
  return (
    <PreviewScreen publicNav title="Pay school fees" subtitle="Secure payment link">
      {(m) => {
        const p = m.publicPages.payLink;
        const total = p.items.reduce((s, i) => s + i.ugx, 0);
        const due = total - p.paidUGX;
        return (
          <>
            <Card title={p.school} subtitle={`${p.learner} · ${p.invoice}`} icon="school">
              <Table
                rows={p.items}
                rowKey={(i) => i.name}
                columns={[
                  { key: 'name', label: 'Item', flex: 2, render: (i) => i.name },
                  { key: 'ugx', label: 'Amount', align: 'right', render: (i) => formatMoney(i.ugx, 'UGX') },
                ]}
              />
              <KeyValue
                items={[
                  { label: 'Already paid', value: formatMoney(p.paidUGX, 'UGX') },
                  { label: 'Due now', value: formatMoney(due, 'UGX') },
                ]}
              />
            </Card>
            <Card title="Pay with" icon="wallet">
              <ChipRow>
                {METHODS.map((x) => (
                  <Chip key={x} label={x} selected={method === x} onPress={() => setMethod(x)} />
                ))}
              </ChipRow>
              {method === 'Card' ? null : <Field label="Phone number" placeholder="07XX XXX XXX" keyboardType="phone-pad" />}
              <Button label={`Pay ${formatMoney(due, 'UGX')}`} icon="lock" onPress={() => router.push(SAMPLE_CHECKOUT)} />
            </Card>
          </>
        );
      }}
    </PreviewScreen>
  );
}
