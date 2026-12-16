/**
 * The schools' plans and pricing page (/schools/pricing) from GET /api/v1/site/schools/pricing/, in the
 * shape the design draws (InstitutionPricing.tsx): the sample build passes mock/institution-plans.ts, a
 * real build the plans Maple published. Prices come in minor units and are drawn in shillings per term.
 */
import type { PlanId } from '@/features/school/subscription/plans';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';

import type { PricingData } from './InstitutionPricing';

type Api = components['schemas']['SiteSchoolsPricing'];
type Cell = boolean | string;

const MINOR_PER_UGX = 100;
const PLAN_IDS: readonly PlanId[] = ['launch', 'growth', 'enterprise'];

const isPlan = (id: string): id is PlanId => (PLAN_IDS as readonly string[]).includes(id);
const isIcon = (name: string): name is IconName => (ICON_NAMES as readonly string[]).includes(name);
const icon = (name: string, fallback: IconName): IconName => (isIcon(name) ? name : fallback);

/** A plan's entry for a feature: what it gets, or yes or no. */
const cell = (c: Api['comparison'][number]['rows'][number]['cells'][number]): Cell => (c.included ? (c.text ?? true) : false);

export function schoolsPricingFromApi(api: Api, base: string): PricingData {
  // Only the plans the app knows, and each comparison row's cells for those plans, in the same order.
  const kept = api.plans.flatMap((p, i) => (isPlan(p.plan_id) ? [{ p: { ...p, plan_id: p.plan_id }, i }] : []));
  const picture = (url: string | null) => (url ? { uri: `${base}${url}` } : null);
  return {
    institutionPricing: {
      eyebrow: api.eyebrow,
      title: api.title,
      sub: api.sub,
      hero: picture(api.hero_url),
      campus: picture(api.campus_url),
      trust: api.trust.map((t) => ({ icon: icon(t.icon, 'check'), label: t.label })),
      advantage: api.advantage.map((a) => ({ icon: icon(a.icon, 'check'), title: a.title, sub: a.sub })),
      pillars: api.pillars.map((p) => ({ icon: icon(p.icon, 'check'), label: p.label })),
      oneOf: api.one_of,
      network: api.network,
      steps: api.steps.map((s) => ({ title: s.title, sub: s.sub })),
      faqs: api.faqs.map((f) => ({ q: f.q, a: f.a })),
    },
    planVersions: kept.map(({ p }) => ({
      planId: p.plan_id,
      version: p.version,
      name: p.name,
      priceUGX: p.price_minor / MINOR_PER_UGX,
      learners: p.learners,
      allowances: { liveSessions: p.live_sessions, storageGB: p.storage_gb, streamingGB: p.streaming_gb },
      effective: p.effective,
    })),
    planCards: kept.map(({ p }) => ({
      planId: p.plan_id,
      icon: icon(p.icon, 'layers'),
      tagline: p.tagline,
      ...(p.lead ? { lead: p.lead } : {}),
      features: p.features,
      cta: p.cta,
      popular: p.popular,
    })),
    comparison: api.comparison.map((g) => ({
      title: g.title,
      rows: g.rows.map((r) => [r.feature, ...kept.map(({ i }) => cell(r.cells[i]))] as const),
    })),
  };
}
