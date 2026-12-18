/**
 * The payment link page (/pay/<token>) draws one view: the sample's invoice on a design build, or the invoice
 * the school sent from the API (GET /api/v1/pay-links/:token/) on a real one. Both name the learner as the design
 * does (photo, level, school, guardian, academic year), leaving out what nothing stores. The real view offers only
 * the methods Maple collects and leaves out the WhatsApp help line Maple doesn't run. Amounts are in the currency's
 * smallest unit, which for shillings is the shilling.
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

/** A fee's icon in the design: a book for tuition and school fees, a note for the rest. */
export const feeIcon = (title: string): IconName => (/tuition|school fees/i.test(title) ? 'book' : 'notes');

/** The child's facts in the design's order, leaving out those nothing stores. */
function childFacts(school: string, guardian: string, year: string, invoice: string): CheckoutView['child']['facts'] {
  const facts: CheckoutView['child']['facts'] = [{ icon: 'school', text: school }];
  if (guardian) facts.push({ icon: 'people', text: `Parent/Guardian: ${guardian}` });
  if (year) facts.push({ icon: 'calendar', text: `Academic Year: ${year}` });
  facts.push({ icon: 'notes', text: `Invoice: ${invoice}` });
  return facts;
}

const childLine = (level: string, school: string) => [level, school].filter(Boolean).join('  •  ');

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
      line: childLine(inv.child.level, inv.child.school),
      facts: childFacts(inv.child.school, inv.child.guardian, inv.child.year, inv.invoice),
    },
    items: inv.items.map((i) => ({ title: i.title, detail: i.detail, amount: i.ugx, icon: i.icon, tint: i.tint })),
    total,
    paid: inv.paidUGX,
    due: total - inv.paidUGX,
    paidInFull: total <= inv.paidUGX,
    promises: inv.promises,
    help: true,
    offered: SAMPLE_ORDER.map((method) => ({ method, logo: inv.methods[method] })),
  };
}

/** The design's promises that hold for Maple; its WhatsApp help line is the sample's only. */
const REAL_PROMISES: CheckoutView['promises'] = [
  { title: 'Secure & Encrypted', detail: '256-bit security', icon: 'lock' },
  { title: 'Instant Receipt', detail: 'Download after payment', icon: 'notes' },
  { title: 'Real-time Update', detail: 'Notifies the school', icon: 'live' },
];

export function checkoutFromLink(api: Api, base: string): CheckoutView {
  return {
    invoice: api.invoice,
    validUntil: validUntilLabel(api.expires_at),
    currency: api.currency,
    child: {
      name: api.learner,
      photo: api.learner_photo ? { uri: `${base}${api.learner_photo}` } : null,
      line: childLine(api.level, api.school),
      facts: childFacts(api.school, api.guardian, api.academic_year, api.invoice),
    },
    items: api.lines.map((l) => ({ title: l.description, detail: api.term, amount: l.amount_minor, icon: feeIcon(l.description), tint: Maple.blue })),
    total: api.total_minor,
    paid: api.paid_minor + api.credited_minor,
    due: api.balance_minor,
    paidInFull: api.status === 'paid' || api.balance_minor <= 0,
    promises: REAL_PROMISES,
    help: false,
    offered: api.methods.map((m) => ({ method: FROM_API[m], logo: { uri: `${base}/api/v1/site/assets/pay/${m}.jpg` } })),
  };
}
