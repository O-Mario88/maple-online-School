/**
 * School admin › Subscription & Billing in real builds: the design's own page (SubscriptionDesk on a desk,
 * SubscriptionPhone on a phone, each in the school-admin frame) on the school's Maple plan from the Go API. Save
 * billing settings keeps the details, a plan change goes through the API (an upgrade now, a cheaper plan at renewal),
 * Request extra seats asks Maple's account manager, an invoice downloads as a PDF, and How to pay opens the payment
 * page for an invoice that is due. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import type { PlanId } from '@/features/school/subscription/plans';
import { SEND_FAILED, useSchoolSubscription, useSubscriptionActions } from '@/features/school/subscription/subscription-api';
import { subscriptionFromApi } from '@/features/school/subscription/subscription-data';
import { SubscriptionDesk, SubscriptionPhone } from '@/features/school/subscription/SubscriptionViews';
import { longDate, type SubscriptionLive, ugx } from '@/features/school/subscription/useSubscription';
import { useMe } from '@/lib/auth/auth-context';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';
import { admissionsSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';

const TITLE = 'Subscription & Billing';
const SEARCH = 'Search plans, invoices or billing...';

function Subscription({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const page = useSchoolSubscription(school.id);
  const act = useSubscriptionActions(school.id);
  const design = useMemo(() => (page.data ? subscriptionFromApi(page.data) : null), [page.data]);
  const person = me.data ? adminMe(me.data, school.id, unread.data ?? 0) : { name: '', role: '', initial: '', notifications: 0 };

  const live = useMemo<SubscriptionLive | null>(() => {
    if (!design) return null;
    const sub = design.subscription;
    const nameOf = (id: PlanId) => design.planVersions.find((v) => v.planId === id)?.name ?? id;
    return {
      saveBilling: async (b) => {
        // The API checks the cycle; the design offers Termly and Annual.
        const r = await act.saveBilling({ ...b, cycle: b.cycle as 'Termly' | 'Annual' });
        return r.error ?? 'Billing settings saved.';
      },
      change: async (planId) => {
        const r = await act.change(planId);
        if (!r.data) return r.error ?? SEND_FAILED;
        const name = nameOf(planId);
        switch (r.data.kind) {
          case 'upgrade':
            return `Upgraded to ${name}. ${ugx(r.data.charge_now_ugx)} for the rest of this term goes on your next invoice.`;
          case 'downgrade':
            return `${name} starts at renewal on ${longDate(sub.renewal)}. Nothing changes before then.`;
          case 'kept':
            return `You stay on ${name}; the change at renewal is cancelled.`;
          default:
            return `${name} chosen.`;
        }
      },
      download: (number) => {
        void act.pdf(number).then(async (r) => {
          if (!r.data) {
            toast(r.error ?? SEND_FAILED);
            return;
          }
          const problem = await saveFile(`${number}.pdf`, r.data, 'application/pdf');
          toast(problem ?? `${number} downloaded.`);
        });
      },
      payUpcoming: () => {
        const u = sub.upcoming;
        if (!u.payable || !u.number) {
          toast(`${ugx(u.amountUGX)} for ${u.period} is invoiced before ${longDate(u.due)}. Pay by bank transfer or Mobile Money; the reference is on the invoice.`);
          return;
        }
        void act.link(u.number).then((r) => {
          if (!r.data) {
            toast(r.error ?? SEND_FAILED);
            return;
          }
          router.push(r.data.path as Href);
        });
      },
      addSeats: () => {
        void act.seats().then((r) => toast(r.data?.detail ?? r.error ?? SEND_FAILED));
      },
    };
  }, [design, act]);

  if (design && live) {
    const a = { me: person, ...design };
    return wide ? <SubscriptionDesk a={a} live={live} /> : <SubscriptionPhone a={a} live={live} />;
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load your subscription." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : page.data ? (
    <EmptyState icon="receipt" title="No Maple plan yet" body="Your school is on a trial. Talk to Maple to choose a school plan." />
  ) : (
    <Loading label="Loading your subscription" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active={TITLE}>
      <PageHead title={TITLE} subtitle="Manage your plan, learner capacity, usage, invoices and payments." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Your plan, usage, invoices and payments." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: Subscription & Billing for the school the person leads or registers at. */
export function LiveSchoolSubscription() {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="building" title="For school leaders and registrars" body="Your school's leaders and registrar see its Maple plan and invoices." />
      </Screen>
    );
  }
  return school ? <Subscription key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
