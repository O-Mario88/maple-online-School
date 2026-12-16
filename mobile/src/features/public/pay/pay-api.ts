/**
 * A payment link from the API, for a real build of /pay/<token>: the invoice the school sent
 * (GET /api/v1/pay-links/:token/) or one Maple sent itself (GET /api/v1/maple-pay/:token/), paying it
 * (POST …/checkout/) and watching the payment until the provider confirms it (GET …/payments/:id/).
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';

import { apiMethodOf, type PayMethod } from './pay-data';
import type { ReceiptData } from './Receipt';

export type PayLinkData = components['schemas']['PayLink'];
type Payment = components['schemas']['PayLinkPayment'];

export type PayLinkState =
  | { status: 'loading' }
  | { status: 'invalid' }
  | { status: 'expired' }
  | { status: 'cancelled' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; link: PayLinkData };

/** Where a payment is: choosing, waiting for the payer to approve it, paid with its receipt, or refused. */
export type PayStage = { kind: 'choose' } | { kind: 'waiting'; payer: string } | { kind: 'paid'; receipt: ReceiptData };

export interface LinkPay {
  stage: PayStage;
  /** Pays the balance with the method; payer is the mobile money number (+256…), or the method's name for a card. */
  pay: (method: PayMethod, payer: string) => void;
  error: string | null;
}

const NOT_FOUND = 404;
const GONE = 410;
/** How often the page asks whether the provider has confirmed the payment. */
const WATCH_MS = 3_000;
export const METHOD_LABELS: Readonly<Record<PayMethod, string>> = { mtn: 'MTN MoMo', airtel: 'Airtel Money', mpesa: 'M-Pesa', card: 'Card', applePay: 'Apple Pay', googlePay: 'Google Pay', qr: 'Scan to Pay' };

/** A real link's token: 32 random bytes, base64url without padding; "m" first for one of Maple's own invoices. */
export const isPayToken = (token: string | undefined): token is string => typeof token === 'string' && /^m?[A-Za-z0-9_-]{43}$/.test(token);

/** One of Maple's own invoices, rather than a school's. */
const isMapleLink = (token: string) => token.length === 44;

const readLink = (token: string) => {
  const at = { params: { path: { token } } };
  return isMapleLink(token) ? api.GET('/api/v1/maple-pay/{token}/', at) : api.GET('/api/v1/pay-links/{token}/', at);
};

interface Checkout {
  amount_minor: number;
  method: 'mtn_momo' | 'airtel_money' | 'card';
  phone?: string;
}

const startPayment = (token: string, key: string, body: Checkout) => {
  const at = { params: { path: { token }, header: { 'Idempotency-Key': key } }, body };
  return isMapleLink(token) ? api.POST('/api/v1/maple-pay/{token}/checkout/', at) : api.POST('/api/v1/pay-links/{token}/checkout/', at);
};

const readPayment = (token: string, payment: number) => {
  const at = { params: { path: { token, payment } } };
  return isMapleLink(token) ? api.GET('/api/v1/maple-pay/{token}/payments/{payment}/', at) : api.GET('/api/v1/pay-links/{token}/payments/{payment}/', at);
};

type Read = { kind: 'link'; link: PayLinkData } | { kind: 'invalid' } | { kind: 'expired' } | { kind: 'cancelled' };

export function usePayLink(token: string | undefined): PayLinkState {
  const valid = isPayToken(token);
  const query = useQuery({
    enabled: valid,
    queryKey: ['pay-links', token],
    queryFn: async (): Promise<Read> => {
      const { data, error, response } = await readLink(token ?? '');
      if (response.status === NOT_FOUND) return { kind: 'invalid' };
      if (response.status === GONE) return { kind: (error as { code?: string } | undefined)?.code === 'cancelled' ? 'cancelled' : 'expired' };
      if (error || !data) throw new Error('Could not open the payment link.');
      return { kind: 'link', link: data };
    },
    // A private link: read it fresh, never from a cache another visit left.
    gcTime: 0,
    retry: 1,
  });
  if (!valid) return { status: 'invalid' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (!query.data) return { status: 'loading' };
  if (query.data.kind !== 'link') return { status: query.data.kind };
  return { status: 'ready', link: query.data.link };
}

/** "8 Dec 2026, 21:10" in the payer's own clock. */
const paidAtLabel = (at: string) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function receiptOf(p: Payment, link: PayLinkData, payer: string, method: PayMethod): ReceiptData {
  return {
    receipt: p.receipt_number ?? '',
    invoice: link.invoice,
    learner: link.learner,
    method: METHOD_LABELS[method],
    payer,
    amount: p.amount_minor,
    currency: p.currency,
    paidAt: paidAtLabel(p.completed_at ?? p.created_at),
  };
}

/** Paying a link's balance once per press, then watching the payment until the provider confirms or refuses it. */
export function useLinkPay(token: string, link: PayLinkData): LinkPay {
  const [started, setStarted] = useState<{ id: number; payer: string; method: PayMethod } | null>(null);
  const submit = useSubmit(async ({ method, phone }: { method: PayMethod; phone: string }, key: string) => {
    const apiMethod = apiMethodOf(method);
    if (!apiMethod) throw new Error('This payment method isn’t available.');
    const { data, error } = await startPayment(token, key, { amount_minor: link.balance_minor, method: apiMethod, ...(phone ? { phone } : {}) });
    if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'The payment didn’t start. Please try again.');
    return data;
  });
  const watch = useQuery({
    enabled: started !== null,
    queryKey: ['pay-links', token, 'payments', started?.id],
    queryFn: async () => {
      const { data, error } = await readPayment(token, started?.id ?? 0);
      if (error || !data) throw new Error('Could not check the payment.');
      return data;
    },
    refetchInterval: (q) => (q.state.data && q.state.data.status !== 'pending' ? false : WATCH_MS),
    gcTime: 0,
  });

  const pay = (method: PayMethod, payer: string) => {
    void submit.submit({ method, phone: method === 'card' ? '' : payer }).then((r) => {
      if (r.status === 'done') setStarted({ id: r.value.id, payer, method });
    });
  };

  const payment = watch.data;
  if (started && payment?.status === 'successful') return { stage: { kind: 'paid', receipt: receiptOf(payment, link, started.payer, started.method) }, pay, error: null };
  if (started && payment?.status === 'failed') {
    return { stage: { kind: 'choose' }, pay: (m, p) => { setStarted(null); pay(m, p); }, error: payment.failure_reason || 'The payment didn’t go through. Please try again.' };
  }
  if (started) return { stage: { kind: 'waiting', payer: started.payer }, pay, error: null };
  return { stage: { kind: 'choose' }, pay, error: submit.error?.message ?? null };
}
