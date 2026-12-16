import { useState } from 'react';

import type { IconName } from '@/lib/icons';
import { toast } from '@/lib/toast';
import { todayISO } from '@/lib/today';

import type { AdminMe } from '../kit/AdminKit';
import { capacityAlert, changePreview, contractPrice, type PlanId, type PlanVersion, usagePct } from './plans';
import type { SubscriptionDesign } from './subscription-data';

/** What the page draws: the sample in the design build, the school's page from the Go API in real builds. */
export interface Admin {
  me: AdminMe;
  subscription: SubscriptionDesign;
  planVersions: readonly PlanVersion[];
}

type Billing = SubscriptionDesign['billing'];

/** Real builds: what the page's controls do against the Go API. Each answers what to tell the person. */
export interface SubscriptionLive {
  saveBilling: (billing: Billing) => Promise<string>;
  /** Changes plan and answers the message, or why it was refused. */
  change: (planId: PlanId) => Promise<string>;
  download: (invoice: string) => void;
  payUpcoming: () => void;
  addSeats: () => void;
}
export const TABS = ['Overview', 'Plans & Upgrades', 'Learner Capacity', 'Usage & Allowances', 'Invoices & Payments', 'Billing Settings'] as const;
export type Tab = (typeof TABS)[number];
export const TAB_ICONS: readonly IconName[] = ['clock', 'layers', 'people', 'pulse', 'receipt', 'settings'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Dec 10, 2026" from YYYY-MM-DD. */
export const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
export const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;

/** The school's subscription page: its plan, capacity, usage, the plan-change preview and billing settings. */
export function useSubscription(a: Admin, live?: SubscriptionLive) {
  const sub = a.subscription;
  const versions = a.planVersions;
  const [tab, setTab] = useState<Tab>('Overview');
  const [samplePlan, setPlanId] = useState<PlanId>(sub.contract.planId);
  const [samplePending, setPending] = useState<{ planId: PlanId; at: string } | null>(null);
  // Real builds draw the contract and any waiting change from the API, which answers again after each change.
  const planId = live ? sub.contract.planId : samplePlan;
  const pending = live ? (sub.pending ?? null) : samplePending;
  const [target, setTarget] = useState<PlanId | null>(null);
  const [billing, setBilling] = useState(sub.billing);
  const byId = (id: PlanId): PlanVersion => versions.find((v) => v.planId === id && v.version === sub.contract.version) ?? versions[0];
  const current = byId(planId);
  const learners = sub.learners.licensed;
  const term = { start: sub.term.start, end: sub.term.end, today: todayISO() };
  const usage = [
    { key: 'live', label: 'Live Classes', icon: 'screen' as IconName, used: sub.usage.liveSessions, allowance: current.allowances.liveSessions, unit: 'sessions' },
    { key: 'storage', label: 'Storage (Videos & Files)', icon: 'database' as IconName, used: sub.usage.storageGB, allowance: current.allowances.storageGB, unit: 'GB' },
    { key: 'stream', label: 'Video Streaming', icon: 'play' as IconName, used: sub.usage.streamingGB, allowance: current.allowances.streamingGB, unit: 'GB' },
  ].map((u) => ({ ...u, pct: usagePct(u.used, u.allowance) }));
  const sorted = [...versions].filter((v) => v.version === sub.contract.version).sort((x, y) => x.priceUGX - y.priceUGX);
  const next = sorted.find((v) => v.priceUGX > current.priceUGX);
  const targetPlan = target ? byId(target) : null;

  return {
    sub,
    versions: sorted,
    tab,
    setTab,
    current,
    priceUGX: contractPrice({ planId, version: sub.contract.version }, versions),
    learners,
    learnerPct: usagePct(learners, current.learners),
    alert: capacityAlert(learners, current.learners),
    usage,
    pending,
    billing,
    setBilling: (patch: Partial<typeof billing>) => setBilling((b) => ({ ...b, ...patch })),
    saveBilling: () => (live ? void live.saveBilling(billing).then(toast) : toast('Billing settings saved.')),
    /** Opens the change preview for a plan. */
    preview: (id: PlanId) => setTarget(id),
    /** Upgrade Plan: the next plan up, or the plan list when already on the top plan. */
    upgrade: () => (next ? setTarget(next.planId) : setTab('Plans & Upgrades')),
    target: targetPlan,
    change: targetPlan ? changePreview(current, targetPlan, term, { learners, storageGB: sub.usage.storageGB }) : null,
    closeChange: () => setTarget(null),
    confirmChange: () => {
      if (!targetPlan) return;
      const p = changePreview(current, targetPlan, term, { learners, storageGB: sub.usage.storageGB });
      if (live) {
        void live.change(targetPlan.planId).then(toast);
        setTarget(null);
        return;
      }
      if (p.kind === 'upgrade') {
        setPlanId(targetPlan.planId);
        setPending(null);
        toast(`Upgraded to ${targetPlan.name}. ${ugx(p.chargeNowUGX)} for the rest of this term goes on your next invoice.`);
      } else {
        setPending({ planId: targetPlan.planId, at: sub.renewal });
        toast(`${targetPlan.name} starts at renewal on ${longDate(sub.renewal)}. Nothing changes before then.`);
      }
      setTarget(null);
    },
    download: (id: string) => (live ? live.download(id) : toast(`${id} downloaded.`)),
    payUpcoming: live?.payUpcoming ?? (() => toast(`Pay ${ugx(sub.upcoming.amountUGX)} by bank transfer or Mobile Money; the reference is on the invoice.`)),
    addSeats: live?.addSeats ?? (() => toast('Extra seats are priced in your contract with Maple. A quote request has been sent to your account manager.')),
  };
}

export type SubState = ReturnType<typeof useSubscription>;
