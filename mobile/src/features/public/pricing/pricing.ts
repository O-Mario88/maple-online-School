/**
 * The public pricing page as the design draws it: the hero, the value points, the study passes (the
 * free card first, then each learner pass on sale), the "Also on Maple" cards and the questions about
 * paying. Real builds read it from GET /api/v1/site/pricing/; the sample build passes mock/pricing.ts.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';

type ApiPricing = components['schemas']['SitePricing'];

export interface PricingPoint {
  icon: IconName;
  title: string;
  detail: string;
}

export interface PricingPass {
  id: string;
  name: string;
  /** The price of a month, in the currency's smallest unit (UGX has none smaller). */
  monthly: number;
  currency: string;
  popular: boolean;
  blurb: string;
  included: readonly string[];
  excluded: readonly string[];
}

export interface PricingCard {
  icon: IconName;
  title: string;
  text: string;
  /** The Maple page the card opens, with the link's words; both or neither. */
  href: Href | null;
  link: string | null;
}

export interface PricingQuestion {
  question: string;
  answer: string;
}

export interface PricingPage {
  eyebrow: string;
  /** The title, with its last words in blue. */
  title: string;
  highlight: string;
  sub: string;
  photo: Picture | null;
  points: readonly PricingPoint[];
  passes: { title: string; sub: string };
  plans: readonly PricingPass[];
  also: readonly PricingCard[];
  questions: readonly PricingQuestion[];
}

/** The free card's id: it costs nothing and starts a free account. */
export const FREE_PLAN = 'free';

const isIcon = (name: string): name is IconName => (ICON_NAMES as readonly string[]).includes(name);
const icon = (name: string, fallback: IconName): IconName => (isIcon(name) ? name : fallback);

/** A Maple page: never a script or another site. */
const MAPLE_PATH = /^\/[a-z0-9][a-z0-9/_-]*$/;

/** The page from the API; pictures are served from base, unknown icons fall back to plain ones. */
export function pricingFromApi(api: ApiPricing, base: string): PricingPage {
  return {
    eyebrow: api.eyebrow,
    title: api.title,
    highlight: api.highlight,
    sub: api.sub,
    photo: api.photo_url ? { uri: `${base}${api.photo_url}` } : null,
    points: api.points.map((p) => ({ icon: icon(p.icon, 'check'), title: p.title, detail: p.detail })),
    passes: { title: api.passes.title, sub: api.passes.sub },
    plans: api.plans.map((p) => ({
      id: p.id,
      name: p.name,
      monthly: p.monthly_minor,
      currency: p.currency,
      popular: p.popular,
      blurb: p.blurb,
      included: p.included,
      excluded: p.excluded,
    })),
    also: api.also.map((c) => {
      const opens = c.href && c.link && MAPLE_PATH.test(c.href);
      return { icon: icon(c.icon, 'info'), title: c.title, text: c.text, href: opens ? (c.href as Href) : null, link: opens ? c.link : null };
    }),
    questions: api.questions.map((q) => ({ question: q.question, answer: q.answer })),
  };
}

/** What a pass's button says: the free card starts free, the rest choose the pass. */
export function choosePassLabel(p: Pick<PricingPass, 'id' | 'name'>): string {
  return p.id === FREE_PLAN ? 'Start Free' : `Choose ${p.name}`;
}
