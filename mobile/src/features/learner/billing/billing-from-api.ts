/**
 * The approved Billing & Subscriptions design drawn from the API: the page's words and pictures
 * (/api/v1/site/billing/), the learner's plan (/api/v1/access/), Study Credits, saved payment methods and
 * purchases, mapped onto the shape the design already draws (useBilling's Hub).
 */
import { iconArt, type Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import type { Cycle } from '@/lib/billing';
import { dayMonthYear } from '@/lib/format/dates';
import type { ApiStudyCredits } from '@/lib/study-credits/queries';

import type { Hub, Method, PurchaseRow } from './useBilling';

export type ApiSiteBilling = components['schemas']['SiteBilling'];
export type ApiAccess = components['schemas']['Access'];
export type ApiPaymentMethod = components['schemas']['PaymentMethod'];
export type ApiPurchase = components['schemas']['Purchase'];

export interface BillingInput {
  apiBase: string;
  /** The signed-in learner's full name; the page greets them by their first. */
  learner: string;
  now: Date;
  site: ApiSiteBilling;
  access: ApiAccess;
  credits: ApiStudyCredits;
  methods: readonly ApiPaymentMethod[];
  purchases: readonly ApiPurchase[];
}

const CYCLE_OF: Readonly<Record<string, Cycle>> = { Monthly: 'monthly', Termly: 'term', Annual: 'annual' };
const STANDING: Readonly<Record<ApiAccess['phase'], Hub['current']['standing']>> = { paid: 'paid', trial: 'trial', locked: 'ended' };
/** The design draws its icons as tiles (mock/icon-art.ts), not the reference's cropped images. */
const PLAN_ICON: Readonly<Record<string, Picture>> = { basic: iconArt('book', 'slate'), pro: iconArt('bolt', 'blue'), premium: iconArt('crown', 'amber') };
const ICONS: Hub['icons'] = {
  trophy: iconArt('trophy', 'amber'),
  wallet: iconArt('wallet', 'blue'),
  bolt: iconArt('bolt', 'blue'),
  gift: iconArt('gift', 'green'),
  credits: iconArt('clock', 'teal'),
  pass: iconArt('ticket', 'blue'),
};
/** A purchase's icon by what it bought. */
const PURCHASE_ICON: Readonly<Record<ApiPurchase['kind'], Picture>> = { pass: ICONS.pass, credits: ICONS.credits, bootcamp: iconArt('flask', 'teal') };
/** An empty picture where the page has none stored. */
const NO_PICTURE: Picture = { uri: '' };
/** An API date read at midday in Kampala, so it is the same day wherever the device is. */
const kampalaDay = (iso: string) => dayMonthYear(`${iso}T12:00:00+03:00`);

export function billingFromApi(input: BillingInput): Hub {
  const { site, access, credits } = input;
  const picture = (url: string | null | undefined): Picture => (url ? { uri: url.startsWith('http') ? url : `${input.apiBase}${url}` } : NO_PICTURE);
  const plans = site.plans.map((p) => ({
    id: p.id,
    name: p.name,
    title: p.title,
    monthly: p.monthly_ugx,
    blurb: p.blurb,
    long: p.long,
    popular: p.popular,
    icon: PLAN_ICON[p.tier] ?? picture(p.icon_url),
    features: p.features,
  }));
  // A pass counts as theirs while its paid days last. The free month opens everything, so it lists the top plan's.
  const standing = STANDING[access.phase];
  const held = standing === 'trial' ? undefined : site.plans.find((p) => p.id === access.plan);
  const opens = standing === 'trial' ? site.plans.at(-1) : standing === 'paid' ? held : undefined;
  const renews = held ? (access.renews_on ?? access.paid_until ?? access.trial_ends) : access.trial_ends;
  const methods: Method[] = input.methods.map((m) => ({ id: m.id, kind: m.kind, label: m.label, sub: m.sub, logo: picture(site.logos[m.kind]), primary: m.primary }));
  const purchases: PurchaseRow[] = input.purchases.map((p) => ({
    id: p.id,
    title: p.title,
    amount: p.amount,
    currency: p.currency,
    date: kampalaDay(p.date),
    method: p.method,
    icon: PURCHASE_ICON[p.kind],
  }));
  return {
    learner: input.learner.trim().split(/\s+/)[0] ?? input.learner,
    today: dayMonthYear(input.now),
    current: {
      plan: held?.id ?? '',
      standing,
      cycle: CYCLE_OF[access.billing ?? 'Monthly'] ?? 'monthly',
      renews: kampalaDay(renews),
      autoRenew: access.auto_renew ?? false,
      next: standing === 'paid' && access.next_plan && access.next_billing ? { plan: access.next_plan, cycle: CYCLE_OF[access.next_billing] ?? 'monthly' } : null,
    },
    plans,
    included: opens?.included ?? [],
    credits: { balance: credits.balance_ugx, cap: credits.balance_cap_ugx, packs: site.packs.map((amount) => ({ amount })) },
    methods,
    purchases,
    // The referral card waits for Edwin's decision on how referrals are paid; until then it offers no reward.
    referral: { reward: 0, code: '' },
    icons: ICONS,
    logos: { card: picture(site.logos.card), mtn: picture(site.logos.mtn), airtel: picture(site.logos.airtel) },
  };
}
