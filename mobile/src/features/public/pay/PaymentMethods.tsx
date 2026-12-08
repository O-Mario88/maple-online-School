import { Image, type Picture } from '@/components/picture';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { formatMoney } from '@/lib/finance/fees';
import { checkMobileNumber, type MobileNetwork } from '@/lib/pay-link';

import { Brand, CARD_SHADOW } from '../palette';
import { type LinkPay, METHOD_LABELS as LABELS, type PayStage } from './pay-api';
import type { CheckoutView, PayMethod } from './pay-data';
import { Receipt } from './Receipt';

const MOBILE: readonly MobileNetwork[] = ['mtn', 'airtel', 'mpesa'];
const CARDS: readonly PayMethod[] = ['card', 'applePay', 'googlePay'];
const isMobile = (m: PayMethod): m is MobileNetwork => (MOBILE as readonly string[]).includes(m);
/** How long the sample waits before its payment "comes back" approved. */
const APPROVAL_MS = 2500;

/** The sample's payment: no money moves; it "comes back" approved after APPROVAL_MS with a made-up receipt. */
export function useSamplePay({ invoice, learner, amount, currency }: { invoice: string; learner: string; amount: number; currency: string }): LinkPay {
  const [stage, setStage] = useState<PayStage>({ kind: 'choose' });
  const [method, setMethod] = useState<PayMethod>('mtn');
  useEffect(() => {
    if (stage.kind !== 'waiting') return undefined;
    const id = setTimeout(() => {
      const now = new Date();
      setStage({
        kind: 'paid',
        receipt: {
          receipt: `RCT-${invoice.slice(-6)}-${String(now.getTime()).slice(-4)}`,
          invoice,
          learner,
          method: LABELS[method],
          payer: stage.payer,
          amount,
          currency,
          paidAt: now.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
        },
      });
    }, APPROVAL_MS);
    return () => clearTimeout(id);
  }, [stage, method, invoice, learner, amount, currency]);
  return {
    stage,
    pay: (m, payer) => {
      setMethod(m);
      setStage({ kind: 'waiting', payer });
    },
    error: null,
  };
}

function Section({ icon, title, sub, children }: { icon: 'wallet' | 'grid' | 'qr'; title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={styles.sectionIcon}>
          <Icon name={icon} size={20} color={Brand.blue} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.body}>{sub}</Text>
        </View>
      </View>
      {children}
    </View>
  );
}

interface PaymentMethodsProps {
  /** The methods to offer, in order, with their logos. */
  offered: CheckoutView['offered'];
  amount: number;
  currency: string;
  /** Who takes the payment: the sample's timer, or the API. */
  payment: LinkPay;
  /** The sample's receipt carries a stand-in code; a real one doesn't. */
  sample: boolean;
}

/** Choose a method, give the details it needs, pay in one tap, and get the receipt. */
export function PaymentMethods({ offered, amount, currency, payment, sample }: PaymentMethodsProps) {
  const [method, setMethod] = useState<PayMethod>(offered[0]?.method ?? 'mtn');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { stage } = payment;

  if (stage.kind === 'paid') return <Receipt r={stage.receipt} sample={sample} />;

  const logo = new Map<PayMethod, Picture>(offered.map((o) => [o.method, o.logo]));
  const mobile = offered.filter((o) => isMobile(o.method));
  const cards = offered.filter((o) => CARDS.includes(o.method));
  const shown = error ?? payment.error;
  const choose = (m: PayMethod) => {
    setMethod(m);
    setError(null);
  };
  const pay = () => {
    if (isMobile(method)) {
      const check = checkMobileNumber(method, phone);
      if (!check.ok) {
        setError(check.message);
        return;
      }
      payment.pay(method, check.international);
      return;
    }
    payment.pay(method, LABELS[method]);
  };

  const tile = (m: PayMethod, big: boolean) => {
    const on = method === m;
    return (
      <Pressable key={m} style={[big ? styles.bigTile : styles.tile, on && styles.tileOn]} onPress={() => choose(m)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={LABELS[m]}>
        <Image decorative source={logo.get(m)} style={big ? styles.bigTileImage : styles.tileImage} contentFit={big ? 'cover' : 'contain'} />
        {big ? null : <Text style={styles.tileLabel}>{m === 'card' ? 'Debit or Credit Card' : LABELS[m]}</Text>}
        {on ? <View style={styles.tick}><Icon name="check" size={14} color={Brand.surface} /></View> : null}
      </Pressable>
    );
  };
  const qr = logo.get('qr');

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        Choose Your Payment Method
      </Text>
      <Text style={styles.body}>Select a payment option below. Your payment will be processed securely.</Text>

      {mobile.length ? (
        <Section icon="wallet" title="Mobile Money" sub="Pay instantly with your mobile money account.">
          <View style={styles.tiles}>{mobile.map((o) => tile(o.method, true))}</View>
          {isMobile(method) ? (
            <View style={styles.phoneRow}>
              <TextInput
                style={styles.phone}
                value={phone}
                onChangeText={(t) => {
                  setPhone(t);
                  setError(null);
                }}
                placeholder={method === 'mpesa' ? '0712 345 678' : method === 'airtel' ? '0701 234 567' : '0772 123 456'}
                placeholderTextColor={Brand.muted}
                keyboardType="phone-pad"
                accessibilityLabel={`${LABELS[method]} phone number`}
              />
            </View>
          ) : null}
          {shown ? <Text style={styles.error} accessibilityLiveRegion="assertive">{shown}</Text> : null}
        </Section>
      ) : null}

      {cards.length ? (
        <Section icon="grid" title={cards.length > 1 ? 'Cards & Digital Wallets' : 'Card'} sub={cards.length > 1 ? 'Pay with your card or digital wallet.' : 'Pay with a debit or credit card.'}>
          <View style={styles.tiles}>{cards.map((o) => tile(o.method, false))}</View>
        </Section>
      ) : null}

      {qr ? (
        <Section icon="qr" title="Scan to Pay (All Networks)" sub="Scan this QR code with your mobile money app.">
          <Pressable style={[styles.qrRow, method === 'qr' && styles.tileOn]} onPress={() => choose('qr')} accessibilityRole="radio" accessibilityState={{ selected: method === 'qr' }} accessibilityLabel="Scan to pay">
            <Image source={qr} style={styles.qr} contentFit="contain" accessibilityLabel="Payment QR code" />
            <View style={styles.qrSteps}>
              {['Open your mobile money app (MTN, Airtel or M-Pesa)', 'Scan the QR code', 'Confirm the amount and complete payment'].map((s, i) => (
                <View key={s} style={styles.qrStep}>
                  <Text style={styles.stepNum}>{String(i + 1)}</Text>
                  <Text style={styles.body}>{s}</Text>
                </View>
              ))}
            </View>
          </Pressable>
        </Section>
      ) : null}

      {stage.kind === 'waiting' ? (
        <View style={styles.waiting} accessibilityLiveRegion="polite">
          <Text style={styles.waitingTitle}>{isMobile(method) ? `Check your phone (${stage.payer})` : `Confirm in ${LABELS[method]}`}</Text>
          <Text style={styles.body}>{isMobile(method) ? 'Enter your mobile money PIN to approve the payment. This page updates on its own.' : 'Finish the payment in the window that opened. This page updates on its own.'}</Text>
        </View>
      ) : (
        <Pressable style={styles.pay} onPress={pay} accessibilityRole="button" accessibilityLabel={`Pay ${formatMoney(amount, currency)} with ${LABELS[method]}`}>
          <Icon name="lock" size={18} color={Brand.surface} />
          <Text style={styles.payText}>{`Pay ${formatMoney(amount, currency)}`}</Text>
        </Pressable>
      )}
      <Text style={styles.terms}>By completing this payment, you agree to our Terms of Service and Privacy Policy.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 14, padding: 22, borderRadius: 16, backgroundColor: Brand.surface, ...CARD_SHADOW },
  title: { fontSize: 24, fontWeight: '800', color: Brand.ink },
  body: { fontSize: 13, color: Brand.body, flexShrink: 1 },
  section: { gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: Brand.line },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionIcon: { width: 40, height: 40, borderRadius: 10, backgroundColor: Brand.blueSoft, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: Brand.ink },
  tiles: { flexDirection: 'row', gap: 10 },
  bigTile: { flex: 1, aspectRatio: 168 / 98, borderRadius: 10, overflow: 'hidden', borderWidth: 3, borderColor: 'transparent' },
  bigTileImage: { width: '100%', height: '100%' },
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14, borderRadius: 10, borderWidth: 1, borderColor: Brand.line },
  tileImage: { width: '70%', height: 34 },
  tileLabel: { fontSize: 12, color: Brand.body, textAlign: 'center' },
  tileOn: { borderColor: Brand.blue, borderWidth: 3 },
  tick: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: Brand.blue, alignItems: 'center', justifyContent: 'center' },
  phoneRow: { flexDirection: 'row', gap: 10 },
  phone: { flex: 1, minHeight: 46, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: Brand.line, fontSize: 16, color: Brand.ink },
  error: { fontSize: 13, color: Brand.live },
  qrRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: 'transparent' },
  qr: { width: 130, height: 130 },
  qrSteps: { flex: 1, minWidth: 200, gap: 12, padding: 12, borderRadius: 10, backgroundColor: Brand.canvas },
  qrStep: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepNum: { width: 22, height: 22, borderRadius: 11, textAlign: 'center', lineHeight: 22, fontSize: 11, fontWeight: '800', color: Brand.surface, backgroundColor: Brand.blue, overflow: 'hidden' },
  waiting: { gap: 6, padding: 16, borderRadius: 12, backgroundColor: Brand.amberSoft },
  waitingTitle: { fontSize: 15, fontWeight: '800', color: Brand.ink },
  pay: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 56, borderRadius: 12, backgroundColor: Brand.blue },
  payText: { fontSize: 18, fontWeight: '700', color: Brand.surface },
  terms: { fontSize: 12, color: Brand.muted, textAlign: 'center' },
});
