import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import { type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { api } from '@/lib/api/client';
import { useAuth, useMe } from '@/lib/auth/auth-context';
import { CYCLES, type Cycle } from '@/lib/billing';
import { createAppContext } from '@/lib/dev-context';
import { schoolDay } from '@/lib/format/dates';
import { mockData } from '@/lib/mock';
import { usePortal } from '@/lib/portal-context';
import type { PayPlan } from '@/mock/access';

import { type Payer, payerFor, resourceFor } from './areas';
import { freeAllows, freeKindOf, type FreeUse, isSetPaper, noFreeUse, recordFree } from './free';
import { accessFromApi, freeUseFromApi } from './from-api';
import { guestLock } from './guest';
import { keepPricingSeen, pricingSeenThisVisit } from './pricing-seen';
import { type Access, accessOn, dayLabel, type Feature, featureOpen, type LockReason, lockReason, localToday, planOverride, type Resource, samplePlan, sampleStanding, type Tier, trialEnd, trialOverride } from './trial';

/** A locked page, why, and the plan that would open it when it needs a higher one. */
export interface Lock {
  reason: LockReason;
  needs?: Tier;
}

interface AccessValue {
  /** Browsing free without an account. */
  guest: boolean;
  payer: Payer | null;
  /** Null when nothing is gated: a mode with no plan, or a build without the sample plans (until the API serves them). */
  access: Access | null;
  /** True while the signed-in user's plan standing is still loading from /api/v1/access/. */
  pending?: boolean;
  plans: readonly PayPlan[];
  payWith: string;
  /** Pay for a plan in the design build: everything Maple's opens again for a month. */
  pay: (planId: string, cycle?: Cycle) => string;
  /** Why this page won't open, or null. */
  lockFor: (path: string, courseId?: string) => Lock | null;
  /** Whether the free plan opens this page now (every library book; 5 lessons and 10 past papers a month, 2 live classes a week). */
  freeFor: (path: string, id?: string) => boolean;
  /** Whether this page opens only because of the free allowance, so opening it uses some up. */
  usesFree: (path: string, id?: string) => boolean;
  /** Count an opened page against the free allowance. */
  recordFreeOpen: (path: string, id?: string) => void;
  /** What has been opened on the free plan this week and month; null for anyone who has no free plan. */
  freeUse: FreeUse | null;
  /** Whether a feature inside a page is open on this person's plan (step-by-step solutions, video explainers, the private tutor). */
  hasFeature: (feature: Feature) => boolean;
  /** Whether Pricing has been shown this visit since the free month ended (it is shown once by itself). */
  pricingSeen: boolean;
  markPricingSeen: () => void;
}

const AccessContext = createAppContext<AccessValue | null>('ACCESS', null);

/** The free month and plan of whoever is signed in, for the mode in use. */
export function AccessProvider({ children }: { children: ReactNode }) {
  const { portal } = usePortal();
  const { guest, joinedFromGuest } = useAuth();
  const mock = useMemo(() => mockData(), []);
  // A link (a web address, or a phone's deep link) may ask to preview a trial state; it holds until another asks otherwise.
  // ?plan=basic|pro|premium previews that plan, paid.
  const { trial, plan: planParam } = useGlobalSearchParams<{ trial?: string; plan?: string }>();
  const askedTier = planOverride(typeof planParam === 'string' ? `plan=${planParam}` : '');
  const asked = askedTier ? 'paid' : trialOverride(typeof trial === 'string' ? `trial=${trial}` : '');
  const [preview, setPreview] = useState(asked);
  const [previewTier, setPreviewTier] = useState(askedTier);
  if (asked && asked !== preview) setPreview(asked);
  if (askedTier && askedTier !== previewTier) setPreviewTier(askedTier);
  const [paid, setPaid] = useState<Partial<Record<Payer, { until: string; tier?: Tier; cycle: Cycle }>>>({});
  // A reload is still the same visit, so a real account isn't sent to Pricing again by one.
  const [pricingSeen, setPricingSeen] = useState(() => !mock && pricingSeenThisVisit());
  const markPricingSeen = useCallback(() => {
    setPricingSeen(true);
    if (!mock) keepPricingSeen();
  }, [mock]);
  const today = localToday();
  const pathname = usePathname();
  const payer = guest ? null : payerFor(portal);
  const sample = mock?.shared.access;
  const live = useLiveAccess(!mock && !guest ? payer : null);

  const access = useMemo(() => {
    // A real account stands where the API says: its free month, plan and tier.
    if (!sample) return live.data?.access ?? null;
    if (!payer) return null;
    // Signing up after browsing free starts the free month today. Otherwise the sample stands as the samples agree:
    // the sample school has paid for Maple Growth (premium), the new school being set up is in its free month.
    const standing = sampleStanding(payer, pathname);
    const plan = samplePlan(sample.trialDaysUsed[payer], today, preview ?? (joinedFromGuest ? 'active' : standing), previewTier ?? (standing === 'paid' ? 'premium' : 'pro'));
    const bought = paid[payer];
    return bought ? { ...accessOn({ ...plan, paidUntil: bought.until, tier: bought.tier }, today), cycle: bought.cycle } : accessOn(plan, today);
  }, [payer, pathname, sample, today, preview, previewTier, paid, joinedFromGuest, live.data]);

  const pay = useCallback(
    (planId: string, cycle: Cycle = 'monthly') => {
      if (!payer) return '';
      // Only the design build marks a plan paid here; a real account pays on its Billing page.
      if (!sample) return '';
      const from = access && access.daysLeft > 0 ? access.trialEnds : today;
      const until = Array.from({ length: CYCLES[cycle].months }).reduce<string>((day) => trialEnd(day), from);
      const chosen = sample.plans[payer].find((x) => x.id === planId);
      setPaid((p) => ({ ...p, [payer]: { until, tier: chosen?.tier, cycle } }));
      return `${chosen?.name ?? 'Your plan'} is paid until ${dayLabel(until)}.`;
    },
    [payer, today, sample, access],
  );

  // The free allowance is counted per week (live classes) and month (the rest); the sample starts each visit with none used.
  // A real learner's is the server's count, whatever device they opened things on.
  const [sampleUse, setSampleUse] = useState<FreeUse>(() => noFreeUse(today));
  const freeUse = mock ? sampleUse : (live.data?.freeUse ?? null);
  const freeDay = mock ? today : schoolDay(new Date());
  const freeFor = useCallback(
    (path: string, id?: string) => {
      if (!freeUse) return false;
      // The server counts a real learner's live classes as they are joined, and says there when the week's are used.
      return (!mock && freeKindOf(path) === 'live') || freeAllows(path, id, freeUse, freeDay);
    },
    [mock, freeUse, freeDay],
  );
  const { countOpen } = live;
  const recordFreeOpen = useCallback((path: string, id?: string) => (mock ? setSampleUse((u) => recordFree(path, id, u, today)) : countOpen(path, id)), [mock, today, countOpen]);
  // Visitors browsing free are on the free tier: no plan features.
  const hasFeature = useCallback((f: Feature) => !guest && featureOpen(f, access), [guest, access]);

  const lockFor = useCallback(
    (path: string, courseId?: string): Lock | null => {
      if (!access && !guest) return null;
      const item = courseId ? mock?.learner.explore.catalogue.find((c) => c.id === courseId) : undefined;
      // A real course's page is the catalogue, and a school's class: it opens, and its lessons are what a plan opens.
      const real: Resource | undefined = mock ? undefined : { source: 'maple', free: true };
      const course: Resource | undefined = item ? { source: item.teacher.startsWith('Maple') ? 'maple' : 'marketplace' } : real;
      const page = resourceFor(path, guest ? 'learner' : portal, course);
      // The free plan's allowance opens what the plan alone would not.
      const free = freeFor(path, courseId);
      const resource = page && free ? { ...page, free: true } : page;
      const reason = guest ? guestLock(path, resource) : resource && access ? lockReason(resource, access) : null;
      return reason ? { reason, needs: reason === 'upgrade' ? resource?.needs : undefined } : null;
    },
    [access, guest, mock, portal, freeFor],
  );

  const usesFree = useCallback(
    (path: string, id?: string) => {
      if ((!access && !guest) || !freeFor(path, id)) return false;
      const page = resourceFor(path, guest ? 'learner' : portal);
      if (!page) return false;
      return (guest ? guestLock(path, page) : access ? lockReason(page, access) : null) !== null;
    },
    [access, guest, portal, freeFor],
  );

  const value = useMemo<AccessValue>(
    () => ({ guest, payer, access, pending: live.pending, plans: payer && sample ? sample.plans[payer] : (live.data?.plans ?? []), payWith: sample?.payWith ?? '', pay, lockFor, freeFor, usesFree, recordFreeOpen, freeUse, hasFeature, pricingSeen, markPricingSeen }),
    [guest, payer, access, live.pending, live.data, sample, pay, lockFor, freeFor, usesFree, recordFreeOpen, freeUse, hasFeature, pricingSeen, markPricingSeen],
  );
  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess(): AccessValue {
  const value = useContext(AccessContext);
  if (!value) throw new Error('useAccess needs an AccessProvider above it.');
  return value;
}

/**
 * Counts a real lesson or paper against the free plan once it has opened: a page that names one the learner doesn't
 * have, or that fails to load, uses nothing. Give the id when the content is here, and null until then.
 */
export function useCountOpened(path: '/learn/lesson' | '/learn/paper', id: number | null) {
  const access = useContext(AccessContext);
  const item = id === null ? undefined : String(id);
  const counts = item !== undefined && (access?.usesFree(path, item) ?? false);
  const record = access?.recordFreeOpen;
  useEffect(() => {
    if (counts) record?.(path, item);
  }, [counts, path, item, record]);
}

/**
 * When the server says a lesson or paper needs a plan (the month's free ones were used on another device, or a plan
 * ended while the app was open), asks again how the learner stands, so the page gives way to Pricing.
 */
export function useRecheckPlan(refused: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (refused) void client.invalidateQueries({ queryKey: ['access', 'learner'] });
  }, [refused, client]);
}

/** Access where there may be no provider (public pages outside the app): null there. */
export function useOptionalAccess(): AccessValue | null {
  return useContext(AccessContext);
}

/** Roles that hold no school plan: a school's plan is shown to its staff. */
const NOT_STAFF: ReadonlySet<string> = new Set(['student', 'parent']);

/** A real account's standing and plans from the API (GET /api/v1/access/); null in sample builds and for non-payers. */
function useLiveAccess(payer: Payer | null) {
  const me = useMe();
  const school = payer === 'school' ? (me.data?.memberships.find((m) => m.status === 'active' && !NOT_STAFF.has(m.role))?.institution_id ?? null) : null;
  // Until the account loads, the portal is only the default (the learner's), so nothing is asked for on its behalf.
  const enabled = me.data !== undefined && payer !== null && (payer !== 'school' || school !== null);
  const client = useQueryClient();
  const res = useQuery({
    queryKey: ['access', payer, school],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/access/', { params: { query: { payer: payer as Payer, ...(school !== null ? { school } : {}) } } });
      if (error || !data) throw new Error('Could not load your plan.');
      return accessFromApi(data);
    },
  });
  // Each lesson or paper is sent once: the page draws again while the answer is on its way.
  const sent = useRef(new Set<string>());
  const use = res.data?.freeUse;
  const countOpen = useCallback(
    (path: string, id?: string) => {
      const kind = freeKindOf(path);
      if (!use || !id || (kind !== 'lesson' && kind !== 'paper') || isSetPaper(kind, id, use) || use[kind].includes(id) || sent.current.has(`${kind} ${id}`)) return;
      sent.current.add(`${kind} ${id}`);
      void api
        .POST('/api/v1/access/free-opens/', { body: { kind, item: id } })
        .then(({ data }) => {
          if (!data) throw new Error('not counted');
          client.setQueriesData<ReturnType<typeof accessFromApi>>({ queryKey: ['access', 'learner'] }, (was) => was && { ...was, freeUse: freeUseFromApi(data) });
        })
        // The month's were used on another device, or the answer was lost: ask again how they stand.
        .catch(() => void client.invalidateQueries({ queryKey: ['access', 'learner'] }));
    },
    [use, client],
  );
  return { countOpen, data: res.data ?? null, pending: payer !== null && (me.isPending || (enabled && res.isPending)) };
}
