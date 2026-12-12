/**
 * Maple's payments (GET /api/v1/command/transactions/) as the design's Payment Transactions Centre draws them: the
 * six tiles with the value's change on the 31 days before, the window's name, the chart in millions, six providers
 * and then Others, the payments as the design's rows at Kampala times (pictures from the API), and the insights'
 * comparisons. The API's figures already include what the platform brought forward from before the records held
 * here. Amounts are whole shillings.
 */
import type { TxnLine, TxnsBooks } from '@/features/command/finance/TransactionsViews';
import { num, ugx } from '@/features/command/finance/FinParts';
import type { Kpi } from '@/features/command/kit/CmdParts';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { components } from '@/lib/api/schema';

export type TransactionsApi = components['schemas']['CommandTransactionsPage'];
export type ApiTransaction = components['schemas']['CommandTransaction'];

const MILLION = 1_000_000;
const KAMPALA = 'Africa/Kampala';
const OTHERS = 'Others';
/** The ring has a colour for six providers and Others. */
const PROVIDERS_SHOWN = 6;
/** Provider badge colours (a plain letter badge, not the providers' marks). */
const PROVIDER_COLOR: Readonly<Record<string, string>> = {
  Stripe: Maple.blue,
  Paystack: Palette.sky600c,
  Flutterwave: Maple.warning,
  Pesapal: Maple.blue,
  'Mobile Money': Maple.warning,
  'MTN MoMo': Maple.warning,
  'Airtel Money': Maple.error,
  'Bank Transfer': Maple.secondary,
  Others: Maple.faint,
};

const pct = (n: number, of: number) => `${of ? ((n / of) * 100).toFixed(1) : '0.0'}%`;
const rate = (n: number, of: number) => (of ? (n / of) * 100 : 0);

const kampalaDay = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: KAMPALA });
const kampalaTime = (at: Date) =>
  at.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: KAMPALA });
const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** A change as the design writes it ("12.4"), with whether it rose. */
function change(now: number, before: number): { delta: string; up: boolean } {
  const d = before ? ((now - before) / before) * 100 : 0;
  return { delta: Math.abs(d).toFixed(1), up: d >= 0 };
}

export function transactionRow(t: ApiTransaction, base: string): TxnLine {
  const at = new Date(t.at);
  const manual = t.type === 'Manual Payment';
  return {
    id: t.reference,
    key: t.key,
    apiId: t.id,
    source: t.source,
    day: kampalaDay(at),
    at: kampalaTime(at),
    customer: t.customer,
    ref: manual ? 'Manual' : t.customer_ref,
    kind: t.customer_kind,
    type: t.type,
    provider: t.provider,
    amount: t.amount_ugx,
    status: t.status,
    refunded: t.refunded_ugx,
    settlement: t.settled ? 'Settled' : '—',
    currency: 'UGX',
    ...(manual ? { manual: true } : {}),
    ...(t.photo_url ? { avatar: `${base}${t.photo_url}` } : {}),
    ...(t.pending_refund
      ? { awaiting: { id: t.pending_refund.id, amount: t.pending_refund.amount_ugx, reason: t.pending_refund.reason, by: t.pending_refund.requested_by } }
      : {}),
  };
}

function providers(list: TransactionsApi['by_provider']): TxnsBooks['byProvider'] {
  const named = list.filter((p) => p.provider !== OTHERS);
  const others = list.filter((p) => p.provider === OTHERS).reduce((s, p) => s + p.value_ugx, 0) + named.slice(PROVIDERS_SHOWN).reduce((s, p) => s + p.value_ugx, 0);
  const shown = named.slice(0, PROVIDERS_SHOWN).map((p) => ({ label: p.provider, value: p.value_ugx }));
  return others ? [...shown, { label: OTHERS, value: others }] : shown;
}

function stats(f: TransactionsApi['figures']): readonly Kpi[] {
  const value = change(f.value_ugx, f.previous.value_ugx);
  return [
    { label: 'Total Transaction Value', value: ugx(f.value_ugx), ...(f.previous.value_ugx ? { delta: `${value.delta}%`, down: !value.up } : {}), caption: 'vs. previous 30 days', icon: 'wallet', tone: 'blue' },
    { label: 'Successful Payments', value: num(f.successful), caption: pct(f.successful, f.count), icon: 'check', tone: 'green', valueTone: 'green' },
    { label: 'Pending', value: num(f.pending), caption: pct(f.pending, f.count), icon: 'clock', tone: 'orange', valueTone: 'orange' },
    { label: 'Failed', value: num(f.failed), caption: pct(f.failed, f.count), icon: 'close', tone: 'red', valueTone: 'red' },
    { label: 'Refunded', value: num(f.refunded), caption: ugx(f.refunded_ugx), icon: 'undo', tone: 'red' },
    { label: 'Chargebacks', value: num(f.chargebacks), caption: ugx(f.chargeback_ugx), icon: 'sync', tone: 'purple' },
  ];
}

export function transactionsBooks(api: TransactionsApi, base: string): TxnsBooks {
  const f = api.figures;
  const success = rate(f.successful, f.count) - rate(f.previous.successful, f.previous.count);
  const mrr = change(api.mrr.mrr_ugx, api.mrr.last_month_ugx);
  const from = new Date(`${api.from}T00:00:00Z`);
  const today = new Date(`${api.as_of}T00:00:00Z`);
  const year = today.toLocaleDateString('en-US', { year: 'numeric', timeZone: 'UTC' });
  const fromYear = from.toLocaleDateString('en-US', { year: 'numeric', timeZone: 'UTC' });
  return {
    txns: api.transactions.map((t) => transactionRow(t, base)),
    txnStats: stats(f),
    txnTotals: {
      value: f.value_ugx, count: f.count, successful: f.successful, pending: f.pending, failed: f.failed, refunded: f.refunded,
      refundedValue: f.refunded_ugx, chargebacks: f.chargebacks, chargebackValue: f.chargeback_ugx,
    },
    volume: {
      labels: api.volume.map((v) => (v.label ? shortDay(v.day) : '')),
      value: api.volume.map((v) => Math.round(v.value_ugx / MILLION)),
      count: api.volume.map((v) => v.count),
    },
    byProvider: providers(api.by_provider),
    providerColor: PROVIDER_COLOR,
    window: { label: `${shortDay(api.from)}${fromYear === year ? '' : `, ${fromYear}`} – ${shortDay(api.as_of)}, ${year}`, from: api.from, today: api.as_of },
    insight: { successDelta: Math.abs(success).toFixed(1), successUp: success >= 0, mrr: api.mrr.mrr_ugx, mrrDelta: mrr.delta, mrrUp: mrr.up },
  };
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The payments as CSV. */
export function transactionsCsv(rows: readonly TxnLine[]): string {
  const lines = rows.map((t) => [t.at, t.id, t.customer, t.ref, t.type, t.provider, t.amount, t.refunded, t.status, t.settlement].map(cell).join(','));
  return ['Date & Time,Transaction ID,Customer,Reference,Type,Provider,Amount (UGX),Refunded (UGX),Status,Settlement', ...lines].join('\n');
}
