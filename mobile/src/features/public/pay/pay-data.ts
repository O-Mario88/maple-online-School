/**
 * The payment link page (/pay/<token>) draws one view: the sample's invoice on a design build, or the invoice
 * the school sent from the API (GET /api/v1/pay-links/:token/) on a real one. The real view names the learner
 * and school without the photo, guardian or year nothing stores, offers only the methods Maple collects, and
 * leaves out the WhatsApp help line Maple doesn't run. Amounts are in the currency's smallest unit, which for
 * shillings is the shilling.
 */
import type { Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

import { validUntilLabel } from '../digest/digest-data';

type Api = components['schemas']['PayLink'];
type SampleInvoice = MockData['publicPages']['invoicePage'];

/** A way to pay, as the page names it. */
export type PayMethod = 'mtn' | 'airtel' | 'mpesa' | 'card' | 'applePay' | 'googlePay' | 'qr';
/** A way to pay the API collects. */
export type ApiMethod = Api['methods'][number];

const FROM_API: Readonly<Record<ApiMethod, PayMethod>> = { mtn_momo: 'mtn', airtel_money: 'airtel', card: 'card' };
/** The API's name for a method the page offers, when the API collects it. */
export const apiMethodOf = (m: PayMethod): ApiMethod | null => (Object.keys(FROM_API) as ApiMethod[]).find((k) => FROM_API[k] === m) ?? null;

const SAMPLE_ORDER: readonly PayMethod[] = ['mtn', 'airtel', 'mpesa', 'card', 'applePay', 'googlePay', 'qr'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export interface CheckoutView {
  invoice: string;
  validUntil: string;
  currency: string;
  child: { name: string; photo: Picture | null; line: string; facts: { icon: IconName; text: string }[] };
  items: { title: string; detail: string; amount: number; icon: IconName; tint: string }[];
  /** What the invoice comes to, what has been paid or waived on it, and what is still owed. */
  total: number;
  paid: number;
  due: number;
  paidInFull: boolean;
  promises: { title: string; detail: string; icon: IconName }[];
  /** Whether to show the WhatsApp help line (the sample's only). */
  help: boolean;
  offered: { method: PayMethod; logo: Picture }[];
}

export function checkoutFromSample(inv: SampleInvoice): CheckoutView {
  const total = inv.items.reduce((sum, i) => sum + i.ugx, 0);
  return {
    invoice: inv.invoice,
    validUntil: inv.validUntil,
    currency: 'UGX',
    child: {
      name: inv.child.name,
      photo: inv.child.photo,
      line: `${inv.child.level}  •  ${inv.child.school}`,
      facts: [
        { icon: 'school', text: inv.child.school },
        { icon: 'people', text: `Parent/Guardian: ${inv.child.guardian}` },
        { icon: 'calendar', text: `Academic Year: ${inv.child.year}` },
        { icon: 'notes', text: `Invoice: ${inv.invoice}` },
      ],
    },
    items: inv.items.map((i) => ({ title: i.title, detail: i.detail, amount: i.ugx, icon: i.icon, tint: i.tint })),
    total,
    paid: 0,
    due: total,
    paidInFull: false,
    promises: inv.promises,
    help: true,
    offered: SAMPLE_ORDER.map((method) => ({ method, logo: inv.methods[method] })),
  };
}

/** "1 Dec 2026" for a calendar date. */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const REAL_PROMISES: CheckoutView['promises'] = [
  { title: 'Secure Payment', detail: 'Sent over an encrypted connection', icon: 'lock' },
  { title: 'Numbered Receipt', detail: 'Once the payment goes through', icon: 'notes' },
  { title: 'School Updated', detail: 'The payment shows on its ledger', icon: 'live' },
];

export function checkoutFromLink(api: Api, base: string): CheckoutView {
  const facts: CheckoutView['child']['facts'] = [{ icon: 'school', text: api.school }];
  if (api.term) facts.push({ icon: 'calendar', text: api.term });
  facts.push({ icon: 'notes', text: `Invoice: ${api.invoice}` });
  if (api.due_date) facts.push({ icon: 'clock', text: `Due ${dayLabel(api.due_date)}` });
  return {
    invoice: api.invoice,
    validUntil: validUntilLabel(api.expires_at),
    currency: api.currency,
    child: { name: api.learner, photo: null, line: api.school, facts },
    items: api.lines.map((l) => ({ title: l.description, detail: api.term, amount: l.amount_minor, icon: 'notes', tint: Maple.blue })),
    total: api.total_minor,
    paid: api.paid_minor + api.credited_minor,
    due: api.balance_minor,
    paidInFull: api.status === 'paid' || api.balance_minor <= 0,
    promises: REAL_PROMISES,
    help: false,
    offered: api.methods.map((m) => ({ method: FROM_API[m], logo: { uri: `${base}/api/v1/site/assets/pay/${m}.jpg` } })),
  };
}
