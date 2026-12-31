import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { useAccess } from '@/lib/access/access-context';
import { type PaywallState, paywallCopy } from '@/lib/access/paywall-copy';
import { pageAfterPricing } from '@/lib/access/route';
import { dayLabel, planOverride } from '@/lib/access/trial';
import { formatMoney } from '@/lib/finance/fees';
import { type Cycle, planPrice } from '@/lib/billing';
import { askForExtension } from '@/lib/access/extension';
import { mockData } from '@/lib/mock';
import { PORTAL_LABELS } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';
import { toast } from '@/lib/toast';
import type { PayPlan } from '@/mock/access';
import { Maple } from '@/constants/maple';

/** The student on both layouts, cut from the reference with soft edges. */
export const STUDENT = require('@/assets/images/paywall-student.png') as number;

/** The page's colours: the Accounting page's ground, border and two text colours, with the plans' own gold and green. */
export const C = {
  navy: Maple.navyDeep,
  ink: Maple.navy,
  body: Maple.body,
  muted: Maple.secondary,
  blue: Maple.blue,
  blueDeep: Maple.blue,
  line: Maple.border,
  canvas: Maple.canvas,
  white: Maple.surface,
  gold: Maple.warning,
  goldLine: Maple.warning,
  goldSoft: Maple.warningSoft,
  green: Maple.successText,
  soft: Maple.blueSoft,
} as const;
const TONES = { red: { bg: Maple.errorSoft, fg: Maple.errorText }, blue: { bg: Maple.blueSoft, fg: C.blue }, green: { bg: Maple.successSoft, fg: C.green } } as const;

export const ugx = (n: number) => formatMoney(n, 'UGX');
export const per = (school: boolean) => (school ? '/ learner a month' : '/ month');

/** Everything both layouts need: the state, the words, the plans and what the buttons do. */
export function usePricing() {
  const a = useAccess();
  const { portal } = usePortal();
  const mock = mockData();
  const sample = mock?.shared.access;
  // ?need= says which plan a locked feature needs (an upgrade link sends people here with it).
  // ?next= is the page they asked for when their first page of a visit brought them here.
  const { need, next } = useLocalSearchParams<{ need?: string; next?: string }>();
  const needs = planOverride(typeof need === 'string' ? `plan=${need}` : '');
  const needed = needs ? a.plans.find((p) => p.tier === needs) : undefined;
  const current = a.access?.phase === 'paid' ? a.plans.find((p) => p.tier === a.access?.tier) : undefined;
  // Learners pay for a month, a term or a year; a school's and a teacher's plans are priced by the month.
  const lengths = a.payer === 'learner';
  const held = (current && a.access?.cycle) || 'monthly';
  const [picked, setCycle] = useState<Cycle | null>(null);
  const cycle = lengths ? (picked ?? held) : 'monthly';
  const priceOf = (plan: PayPlan) => {
    const long = cycle !== 'monthly' && plan.monthly > 0;
    const price = planPrice(plan.monthly, long ? cycle : 'monthly');
    return {
      amount: plan.monthly ? ugx(price.total) : 'UGX 0',
      unit: long ? (cycle === 'term' ? '/ term' : '/ year') : per(a.payer === 'school'),
      note: long ? `${ugx(price.perMonth)} a month, ${price.saving}% off` : null,
    };
  };
  const state: PaywallState =
    a.access?.phase === 'locked'
      ? { kind: 'ended' }
      : needed && needs && a.access?.phase === 'paid'
        ? { kind: 'upgrade', plan: needed.name, tier: needs }
        : a.access?.phase === 'paid'
          ? { kind: 'paid', plan: current?.name ?? 'your plan' }
          : { kind: 'trial', daysLeft: a.access?.daysLeft ?? 0, ends: dayLabel(a.access?.trialEnds ?? '') };
  // The Free plan, for learners: the card under the title on desktop, the first plan row on phones.
  const learner = portal === 'learner';
  const freePlan = learner ? sample?.freePlan : undefined;
  const onFree = learner && a.access?.phase === 'locked';
  const freeCard = freePlan
    ? { title: onFree ? 'You still have free access to:' : 'The Free plan includes:', sub: onFree ? 'Your plan now: Free · UGX 0 / month · with ads' : 'Free · UGX 0 / month · with ads', items: freePlan.items }
    : null;
  const modeBody = current ? 'Carry on with everything in your plan.' : 'Browse, explore and use free resources while you decide.';
  const popular = a.plans.find((p) => p.popular)?.id ?? a.plans[0]?.id ?? '';
  const [chosen, setChosen] = useState(needed?.id ?? popular);
  const pay = (planId: string) => {
    if (sample) return toast(`${a.pay(planId, cycle)} Everything is open again.`);
    // Nothing is paid on this page: a learner pays on Billing, a school on its own Subscription page.
    if (a.payer === 'learner') return router.push({ pathname: '/learn/billing', params: { plan: planId, cycle } });
    if (a.payer === 'school') return router.push('/admin/subscription' as Href);
    toast('Paying for a teacher plan isn’t open yet. Nothing has been charged.');
  };
  const browseFree = () => router.replace((pageAfterPricing(next) ?? (learner ? '/learn/explore' : '/')) as Href);
  const extension = async () => {
    if (sample) return toast('We’ve asked for a short extension. You’ll hear back by email within a day.');
    if (!a.payer) return;
    toast(await askForExtension(a.payer));
  };
  return {
    copy: paywallCopy(state),
    plans: a.plans,
    school: a.payer === 'school',
    chosen,
    setChosen,
    /** The plan they are on: a paid one, or Free once the free month is over. */
    currentId: (current && cycle === held ? current.id : undefined) ?? (onFree ? freePlan?.id : undefined),
    /** Whether they pay for a plan now, at whatever length. */
    onPlan: Boolean(current),
    /** Whether a length can be chosen, the one shown, and each plan's price for it. */
    lengths,
    cycle,
    setCycle,
    priceOf,
    /** Every plan to choose from on phones, Free first. */
    phonePlans: freePlan ? [freePlan, ...a.plans] : a.plans,
    pay,
    browseFree,
    extension,
    modeLabel: `Continue in ${PORTAL_LABELS[portal]} Mode`,
    freeCard,
    modeBody,
    /** The free shelf is a learner's, so it links only in Learner Mode. */
    learner,
    brings: sample?.planBrings ?? [],
    promises: sample?.promises ?? [],
    promisesPhone: sample?.promisesPhone ?? [],
    accepts: sample?.accepts ?? [],
  };
}
export type Pricing = ReturnType<typeof usePricing>;

/** The state badge above the title ("Access Paused" once the month is over). */
export function Pill({ p, size, height }: { p: Pricing; size: number; height: number }) {
  const tone = TONES[p.copy.tone];
  return (
    <View style={[s.pill, { height, paddingHorizontal: height * 0.42, gap: size * 0.5, backgroundColor: tone.bg }]}>
      <Icon name={p.copy.tone === 'red' ? 'lock' : p.copy.tone === 'green' ? 'check' : 'sparkle'} size={size * 1.15} color={tone.fg} />
      <Text style={[s.pillText, { fontSize: size, color: tone.fg }]}>{p.copy.pill}</Text>
    </View>
  );
}

/** A plan's icon on its tinted tile. */
export function PlanIcon({ plan, size }: { plan: PayPlan; size: number }) {
  return (
    <View style={[s.planIcon, { width: size, height: size, borderRadius: size * 0.24, backgroundColor: `${plan.tint}1F` }]}>
      <Icon name={plan.icon} size={size * 0.56} color={plan.tint} />
    </View>
  );
}

/** The gold "Most Popular" badge, on the darker warning gold so its white words reach 4.5:1. */
export function Popular({ size, height }: { size: number; height: number }) {
  return (
    <View style={[s.popular, { height, paddingHorizontal: height * 0.55, borderRadius: height / 2 }]}>
      <Icon name="crown" size={size * 1.1} color={C.white} />
      <Text style={[s.popularText, { fontSize: size }]}>Most Popular</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: 999 },
  pillText: { fontWeight: '600' },
  planIcon: { alignItems: 'center', justifyContent: 'center' },
  popular: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Maple.warningText },
  popularText: { fontWeight: '600', color: C.white },
});
