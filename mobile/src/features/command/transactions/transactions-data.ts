/**
 * Maple Command's payment transactions (GET /api/v1/command/transactions/) as the page shows them: what was
 * collected, how many payments are in each state, and each fee payment across every school. Amounts are whole shillings.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { Tone } from '@/features/portal/tokens';
import { validUntilLabel } from '@/features/public/digest/digest-data';
import type { components } from '@/lib/api/schema';
import { formatMoney } from '@/lib/finance/fees';

export type TransactionsApi = components['schemas']['CommandTransactions'];
type Txn = TransactionsApi['transactions'][number];

export interface TransactionRow {
  key: string;
  school: string;
  invoice: string;
  method: string;
  provider: string;
  amount: string;
  status: string;
  tone: Tone;
  /** The receipt number, or empty until the payment succeeds. */
  receipt: string;
  /** Why a payment failed, or empty. */
  note: string;
  when: string;
}

export interface TransactionsView {
  kpis: Kpi[];
  rows: TransactionRow[];
}

const METHODS: Readonly<Record<Txn['method'], string>> = {
  mtn_momo: 'MTN MoMo',
  airtel_money: 'Airtel Money',
  card: 'Card',
  cash: 'Cash',
  bank: 'Bank transfer',
};

const STATUSES: Readonly<Record<Txn['status'], { label: string; tone: Tone }>> = {
  successful: { label: 'Paid', tone: 'green' },
  pending: { label: 'Waiting on the payer', tone: 'orange' },
  failed: { label: 'Failed', tone: 'red' },
  reversed: { label: 'Reversed', tone: 'purple' },
};

/** The sandbox never moves money, so its payments are marked as tests; a school's own records have no provider. */
function providerLabel(provider: string): string {
  if (provider === 'sandbox') return 'Sandbox (test)';
  return provider || 'Recorded by the school';
}

export function transactionsFromApi(api: TransactionsApi): TransactionsView {
  const t = api.totals;
  const count = (n: number) => n.toLocaleString('en-US');
  return {
    kpis: [
      { label: 'Collected', value: formatMoney(t.collected_minor, api.currency), icon: 'wallet', tone: 'green', caption: 'in successful fee payments' },
      { label: 'Successful', value: count(t.successful), icon: 'check', tone: 'blue', caption: 'payments with a receipt' },
      { label: 'Waiting on the Payer', value: count(t.pending), icon: 'clock', tone: 'orange', caption: 'not yet approved' },
      { label: 'Failed or Reversed', value: count(t.failed + t.reversed), icon: 'alert', tone: 'red', caption: 'no money kept' },
    ],
    rows: api.transactions.map((p) => ({
      key: String(p.id),
      school: p.school,
      invoice: p.invoice || 'No invoice',
      method: METHODS[p.method],
      provider: providerLabel(p.provider),
      amount: formatMoney(p.amount_minor, p.currency),
      status: STATUSES[p.status].label,
      tone: STATUSES[p.status].tone,
      receipt: p.receipt ?? '',
      note: p.failure_reason,
      when: validUntilLabel(p.created_at),
    })),
  };
}
