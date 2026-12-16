/**
 * Subscription & Billing's data in the approved design's shape (SubscriptionViews): the page the Go API answers
 * (/api/v1/schools/{school}/subscription/) mapped onto the sample's shape in src/mock/institution-plans.ts, with what
 * only the real page knows (a cheaper plan waiting for the renewal, and whether the next payment is an invoice the
 * school can pay now).
 */
import type { components } from '@/lib/api/schema';

import type { PlanId, PlanVersion } from './plans';

type ApiPage = components['schemas']['SchoolSubscriptionPage'];

export interface SubscriptionInvoice {
  id: string;
  period: string;
  amountUGX: number;
  status: string;
  issued: string;
}

export interface SubscriptionDesign {
  school: string;
  contract: { planId: PlanId; version: string };
  status: string;
  term: { label: string; start: string; end: string };
  renewal: string;
  learners: { licensed: number; archived: number; duplicates: number; teachers: number; parents: number };
  usage: { liveSessions: number; storageGB: number; streamingGB: number };
  invoices: readonly SubscriptionInvoice[];
  /** number and payable come from the API: an issued invoice the school can pay now, or the renewal. */
  upcoming: { period: string; amountUGX: number; due: string; number?: string; payable?: boolean };
  billing: { contact: string; email: string; cycle: string; method: string; tin: string };
  /** A cheaper plan waiting for the renewal (the API's); the sample has none. */
  pending?: { planId: PlanId; at: string } | null;
}

const PLAN_IDS: readonly string[] = ['launch', 'growth', 'enterprise'] satisfies readonly PlanId[];
const isPlanId = (id: string): id is PlanId => PLAN_IDS.includes(id);

/** "Term 1 2027" as the design writes it: "Term 1, 2027". */
export const termLabel = (label: string): string => label.replace(/^(Term \d) (\d{4})$/, '$1, $2');

/** The page in the design's shape, or null for a school without one of Maple's school plans. */
export function subscriptionFromApi(p: ApiPage): { subscription: SubscriptionDesign; planVersions: PlanVersion[] } | null {
  const planId = p.contract?.plan_id;
  if (!p.contract || !planId || !isPlanId(planId)) return null;
  const planVersions: PlanVersion[] = p.plans.flatMap((v) =>
    isPlanId(v.plan_id)
      ? [
          {
            planId: v.plan_id,
            version: v.version,
            name: v.name,
            priceUGX: v.price_ugx,
            learners: v.learners,
            allowances: { liveSessions: v.allowances.live_sessions, storageGB: v.allowances.storage_gb, streamingGB: v.allowances.streaming_gb },
            effective: v.effective,
          },
        ]
      : [],
  );
  const pendingId = p.pending?.plan_id;
  return {
    planVersions,
    subscription: {
      school: p.school,
      contract: { planId, version: p.contract.version },
      status: p.status,
      term: { ...p.term, label: termLabel(p.term.label) },
      renewal: p.renewal,
      learners: p.learners,
      usage: { liveSessions: p.usage.live_sessions, storageGB: p.usage.storage_gb, streamingGB: p.usage.streaming_gb },
      invoices: p.invoices.map((i) => ({ id: i.number, period: termLabel(i.period), amountUGX: i.amount_ugx, status: i.status, issued: i.issued_on })),
      upcoming: { period: termLabel(p.upcoming.period), amountUGX: p.upcoming.amount_ugx, due: p.upcoming.due, number: p.upcoming.number, payable: p.upcoming.payable },
      billing: p.billing,
      pending: p.pending && pendingId && isPlanId(pendingId) ? { planId: pendingId, at: p.pending.at } : null,
    },
  };
}
