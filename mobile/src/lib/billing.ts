/**
 * Learner billing rules: study-pass prices per billing cycle, mobile money numbers (MTN and Airtel Uganda) and
 * receipt text.
 */
import { formatMoney } from '@/lib/finance/fees';

export type Cycle = 'monthly' | 'term' | 'annual';

/** Months and discount (%) for each billing cycle. */
export const CYCLES: Readonly<Record<Cycle, { months: number; saving: number; label: string; unit: string }>> = {
  monthly: { months: 1, saving: 0, label: 'Monthly', unit: 'per month' },
  term: { months: 4, saving: 10, label: 'Term (4 Months)', unit: 'per term' },
  annual: { months: 12, saving: 20, label: 'Annual', unit: 'per year' },
};

export const isCycle = (value: unknown): value is Cycle => typeof value === 'string' && Object.keys(CYCLES).includes(value);

/** The API's name for each billing cycle. */
export const BILLING_OF: Readonly<Record<Cycle, 'Monthly' | 'Termly' | 'Annual'>> = { monthly: 'Monthly', term: 'Termly', annual: 'Annual' };
export const CYCLE_OF: Readonly<Record<string, Cycle>> = { Monthly: 'monthly', Termly: 'term', Annual: 'annual' };

export function planPrice(monthly: number, cycle: Cycle): { total: number; months: number; perMonth: number; saving: number } {
  const c = CYCLES[cycle];
  const total = Math.round(monthly * c.months * (1 - c.saving / 100));
  return { total, months: c.months, perMonth: Math.round(total / c.months), saving: c.saving };
}

/** A length to pay for, as the month, term and year switch shows it. */
export interface Length<K extends string> {
  key: K;
  label: string;
  /** The label where there is little room. */
  short: string;
  /** What paying for this long saves: "Save 10%". */
  saving?: string;
}

export const lengthOf = <K extends string>(key: K, cycle: Cycle, off: number): Length<K> => ({
  key,
  label: CYCLES[cycle].label,
  short: cycle === 'term' ? 'Term' : CYCLES[cycle].label,
  ...(off > 0 ? { saving: `Save ${off}%` } : {}),
});

export const CYCLE_LENGTHS: readonly Length<Cycle>[] = (['monthly', 'term', 'annual'] as const).map((c) => lengthOf(c, c, CYCLES[c].saving));

export type Network = 'mtn' | 'airtel';
const PREFIXES: Readonly<Record<Network, readonly string[]>> = { mtn: ['76', '77', '78', '79'], airtel: ['70', '74', '75'] };

/** A Ugandan mobile money number on the given network, as "+256 772 123 456", or null. */
export function validMobileMoney(raw: string, network: Network): string | null {
  const digits = raw.replace(/\D/g, '');
  const national = digits.startsWith('256') && digits.length === 12 ? digits.slice(3) : digits.startsWith('0') && digits.length === 10 ? digits.slice(1) : null;
  if (!national || !PREFIXES[network].includes(national.slice(0, 2))) return null;
  return `+256 ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
}

/** A Ugandan mobile money number on whichever network it belongs to, or null where no network Maple asks has it. */
export function mobileMoneyNumber(raw: string): { network: Network; number: string } | null {
  for (const network of ['mtn', 'airtel'] as const) {
    const number = validMobileMoney(raw, network);
    if (number) return { network, number };
  }
  return null;
}

/** "+256 772 123 456" as its owner types it: "0772 123 456". */
export const nationalNumber = (number: string) => number.replace(/^\+256 /, '0');

export interface Purchase {
  id: string;
  title: string;
  amount: number;
  /** The money it was paid in, where that isn't Uganda shillings. */
  currency?: string;
  date: string;
  method: string;
}

/** A plain-text receipt the learner can download or share. */
export function receiptText(p: Purchase, name: string): string {
  return [
    'Maple Global Online School',
    `Receipt ${p.id.toUpperCase()}`,
    `Billed to ${name}`,
    '',
    p.title,
    `Amount: ${formatMoney(p.amount, p.currency ?? 'UGX')}`,
    `Paid with ${p.method} on ${p.date}`,
    'Status: Paid',
  ].join('\n');
}
