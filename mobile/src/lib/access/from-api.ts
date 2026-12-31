import { Maple } from '@/constants/maple';
import type { components } from '@/lib/api/schema';
import { CYCLE_OF } from '@/lib/billing';
import type { IconName } from '@/lib/icons';
import type { PayPlan } from '@/mock/access';

import type { FreeUse } from './free';
import type { Access, Tier } from './trial';

/**
 * A payer's standing and plans from the API (GET /api/v1/access/), in the shapes the strip, the
 * locks and the pricing pages already draw for the sample, so a real account sees the same pages.
 */

export type ApiAccess = components['schemas']['Access'];

/** A plan's colour is stored by palette name; anything unknown draws in Maple Blue. */
function tintOf(name: string): string {
  const value = (Maple as Readonly<Record<string, unknown>>)[name];
  return typeof value === 'string' ? value : Maple.blue;
}

/** What a learner has opened on the free plan this month. The server counts live classes itself, as they are joined. */
export function freeUseFromApi(use: components['schemas']['FreePlanUse']): FreeUse {
  return { month: use.month, week: '', lesson: use.lesson, live: [], paper: use.paper, setPapers: use.set_papers };
}

export function accessFromApi(res: ApiAccess): { access: Access; plans: PayPlan[]; freeUse?: FreeUse } {
  const access: Access = { phase: res.phase, trialEnds: res.trial_ends, daysLeft: res.days_left, ...(res.tier ? { tier: res.tier as Tier } : {}), ...(res.phase === 'paid' && res.billing ? { cycle: CYCLE_OF[res.billing] } : {}) };
  const plans = res.plans.map(
    (p): PayPlan => ({
      id: p.id,
      ...(p.tier ? { tier: p.tier as Tier } : {}),
      name: p.name,
      ...(p.short ? { short: p.short } : {}),
      monthly: p.monthly_minor,
      blurb: p.blurb,
      icon: p.icon as IconName,
      tint: tintOf(p.tint),
      features: p.features,
      ...(p.popular ? { popular: true } : {}),
    }),
  );
  return { access, plans, ...(res.free_use ? { freeUse: freeUseFromApi(res.free_use) } : {}) };
}
