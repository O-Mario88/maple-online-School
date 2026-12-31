import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { pageContentWidth } from '@/lib/layout';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorText, useContentWidth, useShell, usePageTitle } from '@/components/ui';
import { AccountSide, CurrentPlan, PaymentMethods, PhoneOverview, Plans, Purchases, Wallet } from '@/features/learner/billing/BillingCards';
import { BillingDialogs } from '@/features/learner/billing/BillingDialogs';
import { type BillingOps, type BillingState, type Hub, type PhoneTab, useBilling } from '@/features/learner/billing/useBilling';
import { useLiveBilling } from '@/features/learner/billing/useLiveBilling';
import { RefScale } from '@/features/public/home/RefScale';

import { isCycle } from '@/lib/billing';
import { mockData } from '@/lib/mock';
import { Maple, Space } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay } from '@/constants/palette';

/** The billing reference's desktop panel (x 16–1170 of 1536), laid out in its pixels. */
const BILLING_REF_WIDTH = 1154;
/** The reference's own side margins; trimmed so the page lines up with the top bar. */
const BILLING_TRIM = { left: 12, right: 14 } as const;
const NAVY = Maple.navy;
const BODY = Maple.body;

function Desktop({ s }: { s: BillingState }) {
  const titleType = usePageTitle();
  return (
    <View style={styles.canvas}>
      <View style={styles.left}>
        <AccountSide s={s} />
      </View>
      <View style={styles.main}>
        <Text style={[styles.title, titleType]} {...PAGE_TITLE}>
          Billing & Subscriptions
        </Text>
        <Text style={styles.sub}>Manage your study passes, Study Credits, payment methods and purchase history.</Text>
        <View style={styles.row}>
          <View style={styles.colA}>
            <CurrentPlan s={s} />
          </View>
          <View style={styles.flex}>
            <Wallet s={s} />
          </View>
        </View>
        <View style={styles.row}>
          <View style={styles.colA}>
            <Plans s={s} />
          </View>
          <View style={[styles.flex, styles.gap]}>
            <PaymentMethods s={s} />
            <Purchases s={s} />
          </View>
        </View>
      </View>
    </View>
  );
}

const TABS: readonly { key: PhoneTab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'wallet', label: 'Wallet' },
  { key: 'history', label: 'History' },
];

function Phone({ s }: { s: BillingState }) {
  const titleType = usePageTitle();
  return (
    <View style={styles.phoneRoot}>
      <PageScroll contentContainerStyle={styles.phone}>
        <Text style={[styles.titleP, titleType]} {...PAGE_TITLE}>
          Billing & Subscriptions
        </Text>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((t) => {
            const on = s.phoneTab === t.key;
            return (
              <Pressable key={t.key} style={[styles.tab, on && styles.tabOn]} onPress={() => s.setPhoneTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {s.phoneTab === 'overview' ? (
          <>
            <PhoneOverview s={s} />
            <PaymentMethods s={s} primaryOnly />
            <Purchases s={s} limit={4} />
          </>
        ) : s.phoneTab === 'wallet' ? (
          <>
            <Wallet s={s} compact />
            <PaymentMethods s={s} />
            <Plans s={s} phone />
          </>
        ) : (
          <Purchases s={s} />
        )}
      </PageScroll>
    </View>
  );
}

function BillingView({ hub, ops }: { hub: Hub; ops?: BillingOps }) {
  // The Plans page sends the plan chosen there, and its payment opens here.
  const { plan, cycle } = useLocalSearchParams<{ plan?: string; cycle?: string }>();
  const s = useBilling(hub, ops, ops ? plan : undefined, isCycle(cycle) ? cycle : undefined);
  const { wide } = useShell();
  const width = useContentWidth();
  return (
    <View style={styles.flex}>
      {wide ? (
        <PageScroll style={styles.deskBg} contentContainerStyle={styles.deskWrap}>
          <RefScale width={pageContentWidth(width)} trim={BILLING_TRIM} refWidth={BILLING_REF_WIDTH}>
            <Desktop s={s} />
          </RefScale>
        </PageScroll>
      ) : (
        <Phone s={s} />
      )}
      {s.toastText ? (
        <View style={styles.toast} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{s.toastText}</Text>
        </View>
      ) : null}
      <BillingDialogs s={s} />
    </View>
  );
}

/** Billing & Subscriptions: study passes, Study Credits, payment methods and receipts. */
export default function BillingScreen() {
  const mock = useMemo(() => mockData(), []);
  // Real builds draw the design from the learner's records on the API; design builds keep the reference's sample.
  if (!mock) return <LiveBilling />;
  return <BillingView hub={mock.learner.billingHub} />;
}

function LiveBilling() {
  const live = useLiveBilling();
  if (live.hub) return <BillingView hub={live.hub} ops={live.ops} />;
  return (
    <View style={styles.status}>
      {live.pending ? <ActivityIndicator color={Maple.blue} size="large" accessibilityLabel="Loading your billing" /> : <ErrorText message={live.error?.message ?? 'Could not load your billing.'} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  status: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space.lg },
  gap: { gap: 12 },
  deskBg: { backgroundColor: Maple.canvas },
  deskWrap: { alignItems: 'center', paddingVertical: 16 },
  canvas: { width: BILLING_REF_WIDTH, flexDirection: 'row', borderRadius: 12, backgroundColor: Maple.canvas, overflow: 'hidden' },
  left: { width: 206, backgroundColor: Maple.blueSoft },
  main: { flex: 1, gap: 14, padding: 14, paddingLeft: 14 },
  title: { marginTop: 10, fontSize: 29, fontWeight: '800', color: NAVY, letterSpacing: -0.6 },
  sub: { marginTop: -8, fontSize: 14, color: BODY },
  row: { flexDirection: 'row', gap: 10 },
  colA: { width: 566 },
  phoneRoot: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 12, padding: Space.md, paddingBottom: 110 },
  titleP: { fontSize: 22, fontWeight: '800', color: NAVY, letterSpacing: -0.4 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Maple.border },
  tab: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2.5, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Maple.blue },
  tabText: { fontSize: 13, color: NAVY },
  tabTextOn: { fontWeight: '600', color: Maple.blue },
  toast: { position: 'absolute', left: 16, right: 16, bottom: 96, alignItems: 'center' },
  toastText: { maxWidth: 520, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Overlay.tint0B1424A92, fontSize: 13, color: Maple.surface, textAlign: 'center', overflow: 'hidden' },
});
