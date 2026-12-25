import { useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { type ReactNode, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState } from '@/components/ui';
import { Brand, PUBLIC_WIDE } from '@/features/public/palette';
import { CheckoutHeader, CheckoutSummary, LinkFacts, Promises } from '@/features/public/pay/CheckoutSummary';
import { type LinkPay, type PayLinkData, useLinkPay, usePayLink } from '@/features/public/pay/pay-api';
import { type CheckoutView, checkoutFromLink, checkoutFromSample } from '@/features/public/pay/pay-data';
import { PaymentMethods, useSamplePay } from '@/features/public/pay/PaymentMethods';
import { LightOnly } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import { mockData } from '@/lib/mock';
import { readPayToken } from '@/lib/pay-link';
import type { MockData } from '@/mock';

const MAX_WIDTH = 1180;
const SUMMARY = 480;

function Private({ wide, help, children }: { wide: boolean; help: boolean; children: ReactNode }) {
  return (
    <LightOnly>
      {/* A private payment link: never indexed by search engines. */}
      <Head>
        <title>Secure Payment | Maple</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <CheckoutHeader wide={wide} help={help} />
        {children}
      </SafeAreaView>
    </LightOnly>
  );
}

/** The page: who and what the payment is for beside the ways to pay, or that the invoice owes nothing. */
function Checkout({ view, payment, sample }: { view: CheckoutView; payment: LinkPay; sample: boolean }) {
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const pay = view.paidInFull ? (
    <EmptyState icon="check" title="This invoice is paid" body="There is nothing left to pay on it. The school has the payments on its ledger." />
  ) : (
    <PaymentMethods offered={view.offered} amount={view.due} currency={view.currency} payment={payment} sample={sample} />
  );
  return (
    <Private wide={wide} help={view.help}>
      <PageScroll style={styles.flex} contentContainerStyle={styles.page}>
        <View style={[styles.inner, wide && styles.innerWide]}>
          <View style={[styles.summary, wide && styles.summaryWide]}>
            <CheckoutSummary inv={view} />
            {wide ? <LinkFacts validUntil={view.validUntil} /> : null}
            {wide ? <Promises inv={view} /> : null}
          </View>
          <View style={[styles.flex, styles.methods]}>
            {pay}
            {wide ? null : <LinkFacts validUntil={view.validUntil} />}
          </View>
        </View>
      </PageScroll>
    </Private>
  );
}

/** A page that says why the link can't be paid, in the payment page's frame. */
function Closed({ icon, title, body, action }: { icon: 'lock' | 'search' | 'alert'; title: string; body: string; action?: ReactNode }) {
  const { width } = useWindowDimensions();
  return (
    <Private wide={width >= PUBLIC_WIDE} help={false}>
      <EmptyState icon={icon} title={title} body={body} action={action} />
    </Private>
  );
}

const EXPIRED = { title: 'This payment link has expired', body: 'Ask the school for a new link, or pay from the parent app.' };
const INVALID = { title: "This payment link isn't valid", body: 'Please open the link exactly as it arrived in WhatsApp, SMS or email.' };

/** The sample's invoice, paid on the sample's timer; its link is the sample's signed token. */
function SamplePayLink({ inv, openedAt }: { inv: MockData['publicPages']['invoicePage']; openedAt: number }) {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const link = useMemo(() => readPayToken(token, openedAt), [token, openedAt]);
  const view = useMemo(() => checkoutFromSample(inv), [inv]);
  const payment = useSamplePay({ invoice: inv.invoice, learner: inv.child.name, amount: view.due, currency: view.currency });
  if (!link.ok) return <Closed icon="lock" {...(link.reason === 'expired' ? EXPIRED : INVALID)} />;
  if (link.invoice !== inv.invoice) return <Closed icon="search" title="We couldn't find this invoice" body="It may already be paid. Check with the school." />;
  return <Checkout view={view} payment={payment} sample />;
}

/** The invoice the school sent, from the API, paid through it. */
function LivePayReady({ token, link }: { token: string; link: PayLinkData }) {
  const view = useMemo(() => checkoutFromLink(link, API_URL), [link]);
  const payment = useLinkPay(token, link);
  return <Checkout view={view} payment={payment} sample={false} />;
}

function LivePayLink() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const state = usePayLink(token);
  if (state.status === 'loading') return <Closed icon="lock" title="Opening the payment link" body="Loading the invoice…" />;
  if (state.status === 'invalid') return <Closed icon="lock" {...INVALID} />;
  if (state.status === 'expired') return <Closed icon="lock" {...EXPIRED} />;
  if (state.status === 'cancelled') return <Closed icon="search" title="The school cancelled this invoice" body="There is nothing to pay on it. Ask the school if you're unsure." />;
  if (state.status === 'failed')
    return <Closed icon="alert" title="The invoice didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={state.retry} />} />;
  return <LivePayReady token={token ?? ''} link={state.link} />;
}

/**
 * Inventory 12: a no-sign-in payment page from an invoice link the school sent. A design build draws the sample
 * (every method, paid on a timer); a real build draws the invoice from the API and pays it there in sandbox:
 * MTN MoMo, Airtel Money or a card, then the receipt the ledger numbers.
 */
export default function PayInvoiceScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <SamplePayLink inv={mock.publicPages.invoicePage} openedAt={mock.publicPages.SAMPLE_LINKS_OPENED_AT} /> : <LivePayLink />;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.canvas },
  flex: { flex: 1 },
  page: { paddingBottom: 32 },
  inner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: 20, padding: 16 },
  innerWide: { flexDirection: 'row', alignItems: 'flex-start', padding: 24 },
  summary: { gap: 16 },
  summaryWide: { width: SUMMARY },
  methods: { gap: 16, minWidth: 0 },
});
