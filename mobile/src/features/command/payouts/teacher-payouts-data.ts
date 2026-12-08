/**
 * Maple Command's teacher payouts (GET /api/v1/command/teacher-payouts/) as the page shows them: what Maple
 * owes teachers, what waits in escrow, what teachers withdrew, and each withdrawal. Amounts are whole shillings.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { Tone } from '@/features/portal/tokens';
import { validUntilLabel } from '@/features/public/digest/digest-data';
import type { components } from '@/lib/api/schema';
import { formatMoney } from '@/lib/finance/fees';

export type PayoutsApi = components['schemas']['CommandTeacherPayouts'];
type Provider = PayoutsApi['payouts'][number]['provider'];

export interface TeacherOwedRow {
  key: string;
  name: string;
  earned: string;
  escrow: string;
  paidOut: string;
  owed: string;
  isOwed: boolean;
}

export interface PayoutRow {
  key: string;
  name: string;
  method: string;
  destination: string;
  amount: string;
  status: string;
  tone: Tone;
  reference: string;
  when: string;
}

export interface PayoutsView {
  kpis: Kpi[];
  teachers: TeacherOwedRow[];
  payouts: PayoutRow[];
}

const METHODS: Readonly<Record<Provider, string>> = { mtn: 'MTN MoMo', airtel: 'Airtel Money', mpesa: 'M-Pesa', bank: 'Bank transfer' };

export function payoutsFromApi(api: PayoutsApi): PayoutsView {
  const money = (minor: number) => formatMoney(minor, api.currency);
  const t = api.totals;
  return {
    kpis: [
      { label: 'Owed to Teachers', value: money(t.owed_minor), icon: 'wallet', tone: 'blue', caption: 'earned, not yet withdrawn' },
      { label: 'Held in Escrow', value: money(t.escrow_minor), icon: 'shield', tone: 'purple', caption: 'released when classes finish' },
      { label: 'Paid Out', value: money(t.paid_out_minor), icon: 'check', tone: 'green', caption: 'withdrawn by teachers' },
      { label: 'Teachers Owed', value: t.teachers_owed.toLocaleString('en-US'), icon: 'people', tone: 'orange', caption: 'with a balance to withdraw' },
    ],
    teachers: api.teachers.map((r) => ({
      key: String(r.teacher),
      name: r.name,
      earned: money(r.earned_minor),
      escrow: money(r.escrow_minor),
      paidOut: money(r.paid_out_minor),
      owed: money(r.owed_minor),
      isOwed: r.owed_minor > 0,
    })),
    payouts: api.payouts.map((p) => ({
      key: String(p.id),
      name: p.name,
      method: METHODS[p.provider],
      destination: p.destination,
      amount: money(p.amount_minor),
      status: p.status === 'completed' ? 'Paid' : 'Processing',
      tone: p.status === 'completed' ? 'green' : 'orange',
      reference: p.reference,
      when: validUntilLabel(p.created_at),
    })),
  };
}
