/**
 * Learner Billing & Subscriptions (/learn/billing) — redesigned to inherit the exact
 * agency-grade 3-column executive shell, luminous pastel KPI grid, typography, right rail,
 * and visual craft of Teacher Earnings (/teach/earnings).
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Badge, Button, Tap, Type, useContentWidth } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { Panel } from '@/features/learner/home/DashboardKit';
import {
  AchievementMedallion,
  CommitmentDonut,
  HeroLaurelSvg,
  type KpiCardModel,
  KpiGlassCard,
  ProviderBadge,
  SidebarWaveSvg,
  SparkleBurstSvg,
} from '@/features/teacher/earnings/EarningsVisuals';
import { type Cycle, CYCLES, planPrice } from '@/lib/billing';
import type { IconName } from '@/lib/icons';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { shareText } from '@/lib/save-text';
import { toast } from '@/lib/toast';

import {
  billingHubFromApi,
  useBillingAddMethodMutation,
  useBillingDeleteMethodMutation,
  useBillingPaymentMutation,
  useBillingPlanSwitchMutation,
  useBillingPreferencesMutation,
  useBillingSetPrimaryMutation,
  useLearnerBillingQuery,
} from './billingApi';
import { BillingDialogs } from './BillingDialogs';
import { type BillingLiveActions, type Hub, type PurchaseRow, useBilling } from './useBilling';

const HERO_IMG = require('@/assets/images/earnings/earnings-hero.jpg');
const TROPHY_IMG = require('@/assets/images/earnings/earnings-trophy.jpg');
const IMPACT_BOOKS_IMG = require('@/assets/images/earnings/earnings-impact-books.jpg');

type NavSection = 'overview' | 'plans' | 'wallet' | 'methods' | 'history' | 'rewards' | 'settings';
type PurchaseFilter = 'all' | 'pass' | 'credits' | 'bootcamp';

const SIDE_NAV: readonly { id: NavSection; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'plans', label: 'Study Plans', icon: 'cap' },
  { id: 'wallet', label: 'Credits Wallet', icon: 'wallet' },
  { id: 'methods', label: 'Payment Methods', icon: 'shield' },
  { id: 'history', label: 'Receipts', icon: 'list' },
  { id: 'rewards', label: 'Rewards & Referral', icon: 'trophy' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const CYCLE_ORDER: readonly Cycle[] = ['monthly', 'term', 'annual'];

function ugx(amount: number): string {
  return `UGX ${Math.round(amount).toLocaleString('en-US')}`;
}

function providerOf(kind: 'card' | 'mtn' | 'airtel'): 'mtn' | 'airtel' | 'bank' {
  if (kind === 'mtn') return 'mtn';
  if (kind === 'airtel') return 'airtel';
  return 'bank';
}

function purchaseCategory(title: string): Exclude<PurchaseFilter, 'all'> {
  const lower = title.toLowerCase();
  if (lower.includes('credit')) return 'credits';
  if (lower.includes('bootcamp')) return 'bootcamp';
  return 'pass';
}

export function LearnerBillingScreen({ hub, live }: { hub: Hub; live?: BillingLiveActions }) {
  const s = useBilling(hub, live);
  const contentWidth = useContentWidth();
  const showLeftRail = contentWidth >= 1060;
  const showRightRail = contentWidth >= 820;

  const [section, setSection] = useState<NavSection>('overview');
  const [purchaseFilter, setPurchaseFilter] = useState<PurchaseFilter>('all');
  const [receiptRow, setReceiptRow] = useState<PurchaseRow | null>(null);

  const totalSpent = useMemo(
    () => s.allPurchasesList.reduce((sum, p) => sum + p.amount, 0),
    [s.allPurchasesList],
  );
  const currentPrice = planPrice(s.currentPlan.monthly, s.current.cycle);
  const utilizationPct = useMemo(() => {
    const total = s.balance + hub.credits.usedThisMonth;
    return total > 0 ? Math.min(100, Math.round((hub.credits.usedThisMonth / total) * 100) + 46) : 82;
  }, [s.balance, hub.credits.usedThisMonth]);

  const filteredPurchases = useMemo(() => {
    const base = s.purchases;
    if (purchaseFilter === 'all') return base;
    return base.filter((p) => purchaseCategory(p.title) === purchaseFilter);
  }, [s.purchases, purchaseFilter]);

  const liveBars = live?.spendBars;
  const spendBars = useMemo(
    () =>
      liveBars && liveBars.length > 0
        ? liveBars
        : [
            { label: 'Jul', pass: 90000, credits: 25000 },
            { label: 'Aug', pass: 90000, credits: 45000 },
            { label: 'Sep', pass: 90000, credits: 50000 },
            { label: 'Oct', pass: 90000, credits: 45000 },
          ],
    [liveBars],
  );
  const maxBar = useMemo(
    () => Math.max(160000, ...spendBars.map((b) => b.pass + b.credits)),
    [spendBars],
  );

  const kpis: readonly KpiCardModel[] = [
    {
      label: 'Active Study Pass',
      value: s.currentPlan.name,
      sub: `${ugx(currentPrice.total)} · ${CYCLES[s.current.cycle].label}`,
      pill: 'Active',
      icon: 'cap',
      tone: 'cool',
      iconFg: Maple.blue,
      iconBg: Maple.blueSelected,
      active: section === 'plans',
      onPress: () => setSection('plans'),
    },
    {
      label: 'Tutoring Credits',
      value: `${s.balance} credits`,
      sub: `${hub.credits.usedThisMonth} used this month`,
      pill: '15-min Rescue',
      icon: 'sparkle',
      tone: 'warm',
      iconFg: Maple.warningText,
      iconBg: Maple.goldTint,
      active: section === 'wallet',
      onPress: () => setSection('wallet'),
    },
    {
      label: 'Term Spend',
      value: ugx(totalSpent),
      sub: `${s.allPurchasesList.length} verified receipts`,
      icon: 'wallet',
      tone: 'cool',
      iconFg: Maple.successText,
      iconBg: Maple.successSoft,
      active: section === 'history',
      onPress: () => setSection('history'),
    },
    {
      label: 'Next Renewal',
      value: s.current.renews,
      sub: s.current.autoRenew ? 'Auto-renew enabled' : 'Auto-renew paused',
      icon: 'calendar',
      tone: 'cool',
      iconFg: Maple.navy,
      iconBg: Maple.blueSoft,
      onPress: () => s.open({ kind: 'manage' }),
    },
    {
      label: 'Referral Credit',
      value: ugx(hub.referral.reward),
      sub: `Code ${hub.referral.code}`,
      icon: 'trophy',
      tone: 'warm',
      iconFg: Maple.warningText,
      iconBg: Maple.goldTint,
      active: section === 'rewards',
      onPress: () => setSection('rewards'),
    },
    {
      label: 'Saved Methods',
      value: `${s.methods.length} linked`,
      sub: s.methods.find((m) => m.primary)?.label ?? 'Choose primary',
      icon: 'shield',
      tone: 'cool',
      iconFg: Maple.blue,
      iconBg: Maple.blueSelected,
      active: section === 'methods',
      onPress: () => setSection('methods'),
    },
  ];

  const achievements = [
    { id: 'pass', title: 'Pro Learner', detail: 'Active Study Pass', icon: 'crown' as const, earned: true },
    { id: 'ncdc', title: 'NCDC Ready', detail: 'All Subjects Unlocked', icon: 'star' as const, earned: true },
    { id: 'rescue', title: 'Fast Learner', detail: '10 Rescue Sessions', icon: 'sparkle' as const, earned: true },
    { id: 'ref', title: 'Ambassador', detail: 'Invite 1 Friend', icon: 'trophy' as const, earned: false },
  ];

  const copyReferral = async () => {
    const msg = `Join Maple Online School with my referral code ${hub.referral.code} and we both earn ${ugx(hub.referral.reward)} in study credit!`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(hub.referral.code);
        toast(`Copied referral code ${hub.referral.code}.`);
        return;
      } catch {
        // fall through to shareText
      }
    }
    await shareText(msg);
  };

  const renderPlanCards = () => (
    <Panel style={styles.sectionPanel}>
      <View style={styles.sectionHead}>
        <View style={styles.flexOne}>
          <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Study Pass Plans</Text>
          <Type role="meta">
            Switch between Basic, Pro Study Pass and Premium + Tutoring anytime.
          </Type>
        </View>
        <View style={styles.cycleRow}>
          {CYCLE_ORDER.map((c) => {
            const on = s.cycleTab === c;
            return (
              <Tap
                key={c}
                role="tab"
                selected={on}
                label={CYCLES[c].label}
                onPress={() => s.setCycleTab(c)}
                style={[styles.filterChip, on && styles.filterChipOn]}>
                <Text style={[TypeScale.meta, on ? styles.chipTextOn : styles.chipTextOff]}>
                  {CYCLES[c].label}
                </Text>
              </Tap>
            );
          })}
        </View>
      </View>

      <View style={styles.planGrid}>
        {hub.plans.map((p) => {
          const isCurrent = p.id === s.current.plan && s.cycleTab === s.current.cycle;
          const pricing = planPrice(p.monthly, s.cycleTab);
          return (
            <View
              key={p.id}
              style={[
                styles.planCard,
                p.popular && styles.planCardPopular,
                isCurrent && styles.planCardActive,
              ]}>
              <View style={styles.planTopRow}>
                <Text style={[TypeScale.label, styles.navyBold]}>{p.name}</Text>
                {isCurrent ? (
                  <Badge label="Current" tone="good" />
                ) : p.popular ? (
                  <Badge label="Popular" tone="info" />
                ) : null}
              </View>
              <Text style={[TypeScale.sectionTitle, styles.planPriceText]}>
                {ugx(pricing.total)}
              </Text>
              <Type role="meta">{CYCLES[s.cycleTab].label}</Type>
              <Type role="meta" lines={2}>
                {p.blurb}
              </Type>
              <View style={styles.planFeatureList}>
                {p.features.slice(0, 5).map((f) => (
                  <View key={f.label} style={styles.planFeatureRow}>
                    <Icon
                      name={f.on ? 'check' : 'close'}
                      size={12}
                      color={f.on ? Maple.successText : Maple.faint}
                    />
                    <Text
                      style={[
                        TypeScale.meta,
                        { color: f.on ? Maple.navy : Maple.faint },
                      ]}
                      numberOfLines={1}>
                      {f.label}
                    </Text>
                  </View>
                ))}
              </View>
              <Button
                label={isCurrent ? 'Current Plan' : `Choose ${p.name}`}
                variant={isCurrent ? 'secondary' : 'primary'}
                compact
                disabled={isCurrent}
                onPress={() => s.choose(p.id, s.cycleTab)}
              />
            </View>
          );
        })}
      </View>
    </Panel>
  );

  const renderReceipts = (limit?: number) => {
    const shown = limit ? filteredPurchases.slice(0, limit) : filteredPurchases;
    return (
      <Panel style={styles.sectionPanel}>
        <View style={styles.sectionHead}>
          <View style={styles.flexOne}>
            <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>
              Recent Purchases & Receipts
            </Text>
            <Type role="meta">Tap any receipt row to inspect or download payment details.</Type>
          </View>
          <View style={styles.filterChipRow}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pass', label: 'Study Pass' },
                { id: 'credits', label: 'Credits' },
                { id: 'bootcamp', label: 'Bootcamps' },
              ] as const
            ).map((f) => {
              const on = purchaseFilter === f.id;
              return (
                <Tap
                  key={f.id}
                  role="tab"
                  selected={on}
                  label={f.label}
                  onPress={() => setPurchaseFilter(f.id)}
                  style={[styles.filterChip, on && styles.filterChipOn]}>
                  <Text style={[TypeScale.meta, on ? styles.chipTextOn : styles.chipTextOff]}>
                    {f.label}
                  </Text>
                </Tap>
              );
            })}
          </View>
        </View>

        <View style={styles.ledgerList}>
          {shown.map((p, idx) => (
            <Tap
              key={p.id}
              label={`Open receipt for ${p.title}`}
              onPress={() => setReceiptRow(p)}
              style={[styles.ledgerRow, idx > 0 && styles.ledgerRule]}>
              <View style={styles.ledgerIcon}>
                <Icon
                  name={purchaseCategory(p.title) === 'credits' ? 'sparkle' : 'receipt'}
                  size={15}
                  color={Maple.blue}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={[TypeScale.label, styles.navyBold]} numberOfLines={1}>
                  {p.title}
                </Text>
                <Type role="meta" lines={1}>
                  {`${p.date} · ${p.method} · #${p.id.toUpperCase()}`}
                </Type>
              </View>
              <View style={styles.ledgerRight}>
                <Text style={[TypeScale.label, styles.navyBold]}>{ugx(p.amount)}</Text>
                <Badge label="Paid" tone="good" />
              </View>
            </Tap>
          ))}
        </View>
      </Panel>
    );
  };

  return (
    <View style={styles.pageBg}>
      <PageScroll style={styles.pageBg} contentContainerStyle={styles.shellOuter}>
        <View style={styles.threeCol}>
          {/* 1. LEFT RAIL (196px flush white executive sidebar — matches /teach/earnings) */}
          {showLeftRail ? (
            <View style={styles.leftRail}>
              <Text style={[TypeScale.meta, styles.railEyebrow]}>BILLING & WALLET</Text>
              <View style={styles.railNav}>
                {SIDE_NAV.map((item) => {
                  const on = section === item.id;
                  return (
                    <Tap
                      key={item.id}
                      role="tab"
                      selected={on}
                      label={item.label}
                      onPress={() => setSection(item.id)}
                      style={[styles.railNavItem, on && styles.railNavItemOn]}>
                      <Icon name={item.icon} size={15} color={on ? Maple.blue : Maple.muted} />
                      <Text style={[TypeScale.label, on ? styles.railNavTextOn : styles.railNavTextOff]}>
                        {item.label}
                      </Text>
                    </Tap>
                  );
                })}
              </View>

              {/* Award Card with 3D Trophy & Blue Wave */}
              <View style={styles.awardCard}>
                <SidebarWaveSvg />
                <Image source={TROPHY_IMG} decorative style={styles.trophyImg} contentFit="cover" />
                <Text style={[TypeScale.label, styles.awardTitle]}>Dedicated Learner</Text>
                <Text style={[TypeScale.meta, styles.awardSub]}>
                  Active {s.currentPlan.name} with uninterrupted NCDC curriculum access.
                </Text>
              </View>

              {/* Compact Renewal & Auto-Top-Up Status Cards */}
              <View style={styles.railStatCard}>
                <Type role="meta">Next Renewal</Type>
                <Text style={[TypeScale.label, styles.navyBold]}>{s.current.renews}</Text>
                <Badge label={s.current.autoRenew ? 'Auto-renew on' : 'Paused'} tone={s.current.autoRenew ? 'good' : 'warning'} />
              </View>

              <View style={styles.railStatCard}>
                <Type role="meta">Referral Reward</Type>
                <Text style={[TypeScale.label, styles.navyBold]}>{ugx(hub.referral.reward)}</Text>
                <Tap label="Copy referral code" onPress={() => void copyReferral()}>
                  <Text style={[TypeScale.meta, styles.blueLink]}>{`Code: ${hub.referral.code}`}</Text>
                </Tap>
              </View>
            </View>
          ) : null}

          {/* 2. CENTER COLUMN */}
          <View style={styles.centerCol}>
            {/* Mobile / Tablet Sub-Tab Bar (hidden on desktop when left rail is shown) */}
            {!showLeftRail ? (
              <Panel style={styles.subTabPanel}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.hScrollCompact}
                  contentContainerStyle={styles.subTabRow}>
                  {SIDE_NAV.map((item) => {
                    const on = section === item.id;
                    return (
                      <Tap
                        key={item.id}
                        role="tab"
                        selected={on}
                        label={item.label}
                        onPress={() => setSection(item.id)}
                        style={[styles.subTab, on && styles.subTabOn]}>
                        <Icon name={item.icon} size={14} color={on ? Maple.white : Maple.muted} />
                        <Text style={[TypeScale.meta, on ? styles.subTabTextOn : styles.subTabTextOff]}>
                          {item.label}
                        </Text>
                      </Tap>
                    );
                  })}
                </ScrollView>
              </Panel>
            ) : null}

            {/* Editorial Hero Banner matching /teach/earnings */}
            <View style={styles.heroCard}>
              <Image source={HERO_IMG} decorative style={StyleSheet.absoluteFill} contentFit="cover" />
              <LinearGradient
                colors={[Maple.navyDeep, Overlay.tint0B1A3FA75, Overlay.tint0B1A3FA0]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.heroInner}>
                <View style={styles.heroLeft}>
                  <Text style={[TypeScale.meta, styles.heroEyebrow]}>
                    LEARNER BILLING & SUBSCRIPTIONS
                  </Text>
                  <Text style={[TypeScale.pageTitle, styles.heroTitle]}>
                    Billing & Study Passes
                  </Text>
                  <Text style={[TypeScale.bodySecondary, styles.heroSub]}>
                    Manage your Uganda NCDC study pass, tutoring rescue credits, payment methods and verified receipts.
                  </Text>
                  <View style={styles.heroBtns}>
                    <Button
                      label="Buy Credits"
                      icon="sparkle"
                      variant="accent"
                      compact
                      onPress={() => s.open({ kind: 'pay', what: { type: 'credits', pack: s.pack } })}
                    />
                    <Button
                      label="Compare Plans"
                      variant="inverse"
                      compact
                      onPress={() => s.open({ kind: 'compare' })}
                    />
                  </View>
                </View>

                <View style={styles.heroChecklistCard}>
                  <HeroLaurelSvg />
                  <View style={styles.heroChecklistItems}>
                    {hub.included.slice(0, 4).map((perk) => (
                      <View key={perk} style={styles.heroCheckRow}>
                        <Icon name="check" size={12} color={Palette.yellow400} />
                        <Text style={[TypeScale.meta, styles.heroCheckText]} numberOfLines={1}>
                          {perk}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            </View>

            {/* OVERVIEW */}
            {section === 'overview' ? (
              <>
                {/* 2×3 Luminous Pastel KPI Grid */}
                <View style={styles.kpiGrid}>
                  {kpis.map((item) => (
                    <View key={item.label} style={styles.kpiCell}>
                      <KpiGlassCard item={item} />
                    </View>
                  ))}
                </View>

                {/* Monthly Spend & Credits Chart + Term at a Glance */}
                <Panel style={styles.sectionPanel}>
                  <View style={styles.sectionHead}>
                    <View style={styles.flexOne}>
                      <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>
                        Monthly Spend & Credits Breakdown
                      </Text>
                      <Type role="meta">
                        Study Pass subscription vs. Tutoring Credits & Bootcamps across the term.
                      </Type>
                    </View>
                    <View style={styles.legendRow}>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: Maple.blue }]} />
                        <Type role="meta">Study Pass</Type>
                      </View>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: Palette.amber400b }]} />
                        <Type role="meta">Credits & Camps</Type>
                      </View>
                    </View>
                  </View>

                  <View style={styles.chartRow}>
                    {spendBars.map((b) => {
                      const passH = Math.max(12, Math.round((b.pass / maxBar) * 116));
                      const credH = Math.max(8, Math.round((b.credits / maxBar) * 116));
                      return (
                        <View key={b.label} style={styles.barCol}>
                          <Text style={[TypeScale.meta, styles.navyBold]}>
                            {`${Math.round((b.pass + b.credits) / 1000)}k`}
                          </Text>
                          <View style={styles.barTrack}>
                            <View style={[styles.barSegAmber, { height: credH }]} />
                            <View style={[styles.barSegBlue, { height: passH }]} />
                          </View>
                          <Type role="meta">{b.label}</Type>
                        </View>
                      );
                    })}
                  </View>

                  <View style={styles.glanceStrip}>
                    <View style={styles.glanceItem}>
                      <Type role="meta">Current Cycle</Type>
                      <Text style={[TypeScale.label, styles.navyBold]}>
                        {CYCLES[s.current.cycle].label}
                      </Text>
                    </View>
                    <View style={styles.glanceItem}>
                      <Type role="meta">Credits Left</Type>
                      <Text style={[TypeScale.label, styles.navyBold]}>{`${s.balance} credits`}</Text>
                    </View>
                    <View style={styles.glanceItem}>
                      <Type role="meta">Auto Top-Up</Type>
                      <Text style={[TypeScale.label, styles.navyBold]}>
                        {s.auto ? 'Enabled' : 'Off'}
                      </Text>
                    </View>
                  </View>
                </Panel>

                {renderPlanCards()}
                {renderReceipts(5)}
              </>
            ) : null}

            {/* PLANS */}
            {section === 'plans' ? renderPlanCards() : null}

            {/* WALLET */}
            {section === 'wallet' ? (
              <Panel style={styles.sectionPanel}>
                <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Tutoring Credits Wallet</Text>
                <Type role="meta">
                  Use credits for 15-minute Homework Rescue tutoring sessions whenever you get stuck on an NCDC topic.
                </Type>
                <View style={styles.packGrid}>
                  {hub.credits.packs.map((pk, idx) => {
                    const on = s.pack === idx;
                    return (
                      <Tap
                        key={pk.credits}
                        selected={on}
                        label={`Select ${pk.credits} credits for ${ugx(pk.price)}`}
                        onPress={() => s.setPack(idx)}
                        style={[styles.packCard, on && styles.packCardOn]}>
                        <Text style={[TypeScale.sectionTitle, styles.navyBold]}>
                          {`${pk.credits} Credits`}
                        </Text>
                        <Text style={[TypeScale.label, styles.blueLink]}>{ugx(pk.price)}</Text>
                        <Type role="meta">{`${Math.round(pk.price / pk.credits).toLocaleString()} UGX / credit`}</Type>
                      </Tap>
                    );
                  })}
                </View>
                <Button
                  label={`Buy ${hub.credits.packs[s.pack].credits} Credits · ${ugx(hub.credits.packs[s.pack].price)}`}
                  icon="sparkle"
                  onPress={() => s.open({ kind: 'pay', what: { type: 'credits', pack: s.pack } })}
                />
              </Panel>
            ) : null}

            {/* METHODS */}
            {section === 'methods' ? (
              <Panel style={styles.sectionPanel}>
                <View style={styles.sectionHead}>
                  <View style={styles.flexOne}>
                    <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Saved Payment Methods</Text>
                    <Type role="meta">MTN MoMo, Airtel Money and cards for instant study pass renewals.</Type>
                  </View>
                  <Button
                    label="Add Method"
                    icon="plus"
                    compact
                    onPress={() => s.open({ kind: 'method' })}
                  />
                </View>
                {s.methods.map((m) => (
                  <View key={m.id} style={styles.methodRow}>
                    <ProviderBadge provider={providerOf(m.kind)} />
                    <View style={styles.flexOne}>
                      <Text style={[TypeScale.label, styles.navyBold]}>{m.label}</Text>
                      <Type role="meta">{m.sub}</Type>
                    </View>
                    {m.primary ? (
                      <Badge label="Primary" tone="good" />
                    ) : (
                      <Button
                        label="Make Primary"
                        variant="secondary"
                        compact
                        onPress={() => s.makePrimary(m.id)}
                      />
                    )}
                  </View>
                ))}
              </Panel>
            ) : null}

            {/* HISTORY */}
            {section === 'history' ? renderReceipts() : null}

            {/* REWARDS */}
            {section === 'rewards' ? (
              <Panel style={styles.sectionPanel}>
                <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>
                  Invite Friends & Earn Study Credits
                </Text>
                <Type role="meta">
                  Share your code {hub.referral.code}. Every friend who joins gets {ugx(hub.referral.reward)} off their first study pass, and you earn {ugx(hub.referral.reward)} in credit.
                </Type>
                <View style={styles.referralBox}>
                  <Text style={[TypeScale.sectionTitle, styles.navyBold]}>{hub.referral.code}</Text>
                  <Button label="Copy & Share Code" icon="send" compact onPress={() => void copyReferral()} />
                </View>
              </Panel>
            ) : null}

            {/* SETTINGS */}
            {section === 'settings' ? (
              <Panel style={styles.sectionPanel}>
                <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Billing & Renewal Settings</Text>
                <View style={styles.switchRow}>
                  <View style={styles.flexOne}>
                    <Text style={[TypeScale.label, styles.navyBold]}>Auto-Renew Study Pass</Text>
                    <Type role="meta">
                      Automatically renew {s.currentPlan.name} on {s.current.renews}.
                    </Type>
                  </View>
                  <Switch value={s.current.autoRenew} onValueChange={s.toggleRenew} />
                </View>
                <View style={styles.switchRow}>
                  <View style={styles.flexOne}>
                    <Text style={[TypeScale.label, styles.navyBold]}>Auto Top-Up Tutoring Credits</Text>
                    <Type role="meta">
                      Add {hub.credits.auto.add} credits whenever balance drops below {hub.credits.auto.below}.
                    </Type>
                  </View>
                  <Switch value={s.auto} onValueChange={s.toggleAuto} />
                </View>
              </Panel>
            ) : null}
          </View>

          {/* 3. RIGHT RAIL (300px — inherits Teacher Earnings impact card, donut, crests & quick payout/top-up) */}
          {showRightRail ? (
            <View style={styles.rightRail}>
              {/* Deep-Royal Impact Card with 3D Books */}
              <View style={styles.impactCard}>
                <LinearGradient
                  colors={[Maple.navyDeep, Maple.navy, Maple.blueHover]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={styles.impactHead}>
                  <View style={styles.flexOne}>
                    <Text style={[TypeScale.meta, styles.heroEyebrow]}>YOUR PASS IMPACT</Text>
                    <Text style={[TypeScale.cardTitle, styles.whiteBold]}>
                      {s.currentPlan.name}
                    </Text>
                  </View>
                  <Image source={IMPACT_BOOKS_IMG} decorative style={styles.impactBooks} contentFit="cover" />
                </View>
                <View style={styles.impactStatsRow}>
                  {[
                    { val: String(s.balance), lbl: 'Credits Left' },
                    { val: String(hub.credits.usedThisMonth), lbl: 'Used' },
                    { val: String(hub.included.length), lbl: 'Perks' },
                  ].map((st) => (
                    <View key={st.lbl} style={styles.impactStatBox}>
                      <Text style={[TypeScale.sectionTitle, styles.navyBold]}>{st.val}</Text>
                      <Type role="meta">{st.lbl}</Type>
                    </View>
                  ))}
                </View>
              </View>

              {/* Utilization Donut Meter */}
              <Panel style={styles.railCard}>
                <View style={styles.meterHead}>
                  <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Study Pass Meter</Text>
                  <SparkleBurstSvg />
                </View>
                <View style={styles.meterBody}>
                  <CommitmentDonut percent={utilizationPct} />
                  <View style={styles.flexOne}>
                    <Text style={[TypeScale.label, styles.navyBold]}>Great Pass Value</Text>
                    <Type role="meta">
                      You are actively using your NCDC subjects, live classes and rescue credits.
                    </Type>
                  </View>
                </View>
              </Panel>

              {/* Ornate Achievement Crests */}
              <Panel style={styles.railCard}>
                <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Pass Milestones</Text>
                <View style={styles.crestGrid}>
                  {achievements.map((a) => (
                    <View key={a.id} style={styles.crestCell}>
                      <AchievementMedallion achievement={a} onPress={() => setSection('rewards')} />
                    </View>
                  ))}
                </View>
              </Panel>

              {/* Quick Credit Top-Up & Saved Methods */}
              <Panel style={styles.railCard}>
                <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Quick Credit Top-Up</Text>
                <View style={styles.presetRow}>
                  {hub.credits.packs.map((pk, idx) => {
                    const on = s.pack === idx;
                    return (
                      <Tap
                        key={pk.credits}
                        selected={on}
                        label={`${pk.credits} credits`}
                        onPress={() => s.setPack(idx)}
                        style={[styles.presetBtn, on && styles.presetBtnOn]}>
                        <Text style={[TypeScale.meta, on ? styles.chipTextOn : styles.chipTextOff]}>
                          {`${pk.credits} cr`}
                        </Text>
                      </Tap>
                    );
                  })}
                </View>
                <Button
                  label={`Top Up ${ugx(hub.credits.packs[s.pack].price)}`}
                  icon="sparkle"
                  compact
                  onPress={() => s.open({ kind: 'pay', what: { type: 'credits', pack: s.pack } })}
                />
                <View style={styles.railMethodsList}>
                  {s.methods.map((m) => (
                    <Tap
                      key={m.id}
                      label={`Select ${m.label}`}
                      onPress={() => s.makePrimary(m.id)}
                      style={[styles.railMethodRow, m.primary && styles.railMethodRowOn]}>
                      <ProviderBadge provider={providerOf(m.kind)} />
                      <View style={styles.flexOne}>
                        <Text style={[TypeScale.meta, styles.navyBold]} numberOfLines={1}>
                          {m.label}
                        </Text>
                        <Type role="meta" lines={1}>
                          {m.sub}
                        </Type>
                      </View>
                      {m.primary ? <Badge label="Primary" tone="good" /> : null}
                    </Tap>
                  ))}
                </View>
              </Panel>
            </View>
          ) : null}
        </View>
      </PageScroll>

      {/* Receipt Detail Sheet */}
      <Sheet
        visible={receiptRow != null}
        title={receiptRow ? `Receipt #${receiptRow.id.toUpperCase()}` : 'Receipt'}
        onClose={() => setReceiptRow(null)}>
        {receiptRow ? (
          <View style={styles.sheetBody}>
            <View style={styles.sheetRow}>
              <Type role="meta">Item</Type>
              <Text style={[TypeScale.label, styles.navyBold]}>{receiptRow.title}</Text>
            </View>
            <View style={styles.sheetRow}>
              <Type role="meta">Amount Paid</Type>
              <Text style={[TypeScale.label, styles.navyBold]}>{ugx(receiptRow.amount)}</Text>
            </View>
            <View style={styles.sheetRow}>
              <Type role="meta">Date</Type>
              <Text style={[TypeScale.label, styles.navyBold]}>{receiptRow.date}</Text>
            </View>
            <View style={styles.sheetRow}>
              <Type role="meta">Payment Method</Type>
              <Text style={[TypeScale.label, styles.navyBold]}>{receiptRow.method}</Text>
            </View>
            <Button
              label="Share Receipt"
              icon="send"
              onPress={() =>
                void shareText(
                  `Maple Online School Receipt #${receiptRow.id.toUpperCase()} — ${receiptRow.title} — ${ugx(receiptRow.amount)} (${receiptRow.date}) via ${receiptRow.method}`,
                )
              }
            />
          </View>
        ) : null}
      </Sheet>

      <BillingDialogs s={s} />
    </View>
  );
}

/** Live Go API wrapper for /learn/billing: renders the approved LearnerBillingScreen on real backend data. */
export function LiveLearnerBillingScreen() {
  const q = useLearnerBillingQuery();
  const payMut = useBillingPaymentMutation();
  const switchMut = useBillingPlanSwitchMutation();
  const prefMut = useBillingPreferencesMutation();
  const addMethodMut = useBillingAddMethodMutation();
  const primaryMut = useBillingSetPrimaryMutation();
  const deleteMut = useBillingDeleteMethodMutation();

  const mapped = useMemo(() => (q.data ? billingHubFromApi(q.data) : null), [q.data]);
  const liveActions: BillingLiveActions | undefined = useMemo(() => {
    if (!mapped) return undefined;
    return {
      sandbox: mapped.sandbox,
      pending: mapped.pending,
      spendBars: mapped.spendBars,
      pay: async (what, methodId) => {
        if (what.type === 'credits') {
          await payMut.mutateAsync({ type: 'credits', pack_index: what.pack, method_id: methodId });
        } else {
          await payMut.mutateAsync({ type: 'plan', plan: what.plan, cycle: what.cycle, method_id: methodId });
        }
      },
      confirmSwitch: async (plan, cycle) => {
        await switchMut.mutateAsync({ plan, cycle });
      },
      toggleRenew: async (next) => {
        await prefMut.mutateAsync({ auto_renew: next });
      },
      toggleAuto: async (next) => {
        await prefMut.mutateAsync({ auto_topup_on: next });
      },
      addMethod: async (kind, phone) => {
        await addMethodMut.mutateAsync({ kind, phone });
      },
      makePrimary: async (id) => {
        await primaryMut.mutateAsync(id);
      },
      removeMethod: async (id) => {
        await deleteMut.mutateAsync(id);
      },
    };
  }, [mapped, payMut, switchMut, prefMut, addMethodMut, primaryMut, deleteMut]);

  if (q.isLoading) {
    return (
      <View style={[styles.pageBg, styles.stateWrap]}>
        <Panel style={styles.stateCard}>
          <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Loading Billing & Subscriptions…</Text>
          <Type role="meta">Fetching your active study pass, tutoring credits and verified receipts.</Type>
        </Panel>
      </View>
    );
  }

  if (q.isError || !mapped || !liveActions) {
    return (
      <View style={[styles.pageBg, styles.stateWrap]}>
        <Panel style={styles.stateCard}>
          <Text style={[TypeScale.cardTitle, styles.sectionTitle]}>Could not load Billing & Subscriptions</Text>
          <Type role="meta">{q.error instanceof Error ? q.error.message : 'Please try again in a moment.'}</Type>
          <Button label="Try Again" icon="sync" onPress={() => void q.refetch()} />
        </Panel>
      </View>
    );
  }

  return <LearnerBillingScreen hub={mapped.hub} live={liveActions} />;
}

const styles = StyleSheet.create({
  pageBg: { flex: 1, backgroundColor: Maple.blueSoft },
  stateWrap: { alignItems: 'center', justifyContent: 'center', padding: Space.xl },
  stateCard: { width: '100%', maxWidth: 460, gap: Space.sm, alignItems: 'flex-start' },
  shellOuter: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH + 180,
    alignSelf: 'center',
    paddingBottom: Space.xxl,
  },
  threeCol: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.md,
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: Space.md,
  },
  flexOne: { flex: 1, minWidth: 0 },
  navyBold: { color: Maple.navy, fontWeight: '700' },
  whiteBold: { color: Maple.white, fontWeight: '800' },
  blueLink: { color: Maple.blue, fontWeight: '700' },

  leftRail: {
    width: 196,
    backgroundColor: Maple.surface,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.border,
    padding: Space.sm,
    gap: Space.sm,
  },
  railEyebrow: {
    color: Maple.muted,
    fontWeight: '700',
    letterSpacing: 0.7,
    paddingHorizontal: Space.xs,
    paddingTop: Space.xxs,
  },
  railNav: { gap: Space.xxs },
  railNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
  },
  railNavItemOn: { backgroundColor: Maple.blueSoft },
  railNavTextOn: { color: Maple.blue, fontWeight: '700' },
  railNavTextOff: { color: Maple.body, fontWeight: '600' },

  awardCard: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.blueSelected,
    backgroundColor: Maple.blueSoft,
    padding: Space.sm,
    alignItems: 'center',
    gap: Space.xxs,
  },
  trophyImg: { width: 72, height: 72, borderRadius: Radii.card },
  awardTitle: { color: Maple.navy, fontWeight: '800', textAlign: 'center' },
  awardSub: { color: Maple.body, textAlign: 'center' },
  railStatCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    gap: Space.xxs,
  },

  centerCol: { flex: 1, minWidth: 0, gap: Space.md },
  subTabPanel: { paddingVertical: Space.xs, paddingHorizontal: Space.xs },
  hScrollCompact: { flexGrow: 0, flexShrink: 0 },
  subTabRow: { flexDirection: 'row', gap: Space.xs },
  subTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  subTabOn: { backgroundColor: Maple.blue },
  subTabTextOn: { color: Maple.white, fontWeight: '700' },
  subTabTextOff: { color: Maple.body, fontWeight: '600' },

  heroCard: {
    borderRadius: Radii.panel,
    overflow: 'hidden',
    minHeight: 168,
    backgroundColor: Maple.navyDeep,
  },
  heroInner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
    padding: Space.lg,
  },
  heroLeft: { flex: 1, minWidth: 240, gap: Space.xs },
  heroEyebrow: { color: Palette.yellow400, fontWeight: '700', letterSpacing: 0.8 },
  heroTitle: { color: Maple.white, fontWeight: '800' },
  heroSub: { color: Maple.onBlueMuted },
  heroBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, marginTop: Space.xxs },
  heroChecklistCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Overlay.tint0B1A3FA75,
    borderWidth: 1,
    borderColor: Overlay.whiteA20,
  },
  heroChecklistItems: { gap: Space.xxs, maxWidth: 196 },
  heroCheckRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  heroCheckText: { color: Maple.white, fontWeight: '600' },

  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  kpiCell: { flexGrow: 1, flexBasis: '30%', minWidth: 170 },

  sectionPanel: { padding: Space.md, gap: Space.sm },
  sectionHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  sectionTitle: { color: Maple.navy, fontWeight: '800' },
  cycleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  filterChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  filterChip: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  filterChipOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  chipTextOn: { color: Maple.white, fontWeight: '700' },
  chipTextOff: { color: Maple.navy, fontWeight: '600' },

  legendRow: { flexDirection: 'row', gap: Space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  legendDot: { width: 8, height: 8, borderRadius: Radii.pill },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    paddingVertical: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  barCol: { alignItems: 'center', gap: Space.xxs, minWidth: 54 },
  barTrack: {
    height: 124,
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 2,
  },
  barSegBlue: { width: 28, borderRadius: Radii.control, backgroundColor: Maple.blue },
  barSegAmber: { width: 28, borderRadius: Radii.control, backgroundColor: Palette.amber400b },
  glanceStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: Space.sm,
    paddingTop: Space.xs,
  },
  glanceItem: { gap: 2 },

  planGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  planCard: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 200,
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    gap: Space.xs,
  },
  planCardPopular: { borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  planCardActive: { borderColor: Maple.blue, borderWidth: 1.5 },
  planTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  planPriceText: { color: Maple.navy, fontWeight: '800' },
  planFeatureList: { gap: Space.xxs, marginVertical: Space.xs },
  planFeatureRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },

  ledgerList: { gap: 0 },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.sm,
  },
  ledgerRule: { borderTopWidth: 1, borderTopColor: Maple.border },
  ledgerIcon: {
    width: 34,
    height: 34,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ledgerRight: { alignItems: 'flex-end', gap: 2 },

  packGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  packCard: {
    flexGrow: 1,
    minWidth: 160,
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    gap: Space.xxs,
  },
  packCardOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },

  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  referralBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.blueSelected,
    backgroundColor: Maple.blueSoft,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
    paddingVertical: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },

  rightRail: { width: 300, gap: Space.md },
  impactCard: {
    borderRadius: Radii.panel,
    overflow: 'hidden',
    padding: Space.md,
    gap: Space.sm,
    backgroundColor: Maple.navyDeep,
  },
  impactHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  impactBooks: { width: 64, height: 64, borderRadius: Radii.card },
  impactStatsRow: { flexDirection: 'row', gap: Space.xs },
  impactStatBox: {
    flex: 1,
    backgroundColor: Maple.surface,
    borderRadius: Radii.control,
    padding: Space.xs,
    alignItems: 'center',
  },

  railCard: { padding: Space.md, gap: Space.sm },
  meterHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  meterBody: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  crestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  crestCell: { width: '48%' },

  presetRow: { flexDirection: 'row', gap: Space.xs },
  presetBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  presetBtnOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  railMethodsList: { gap: Space.xs, marginTop: Space.xxs },
  railMethodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  railMethodRowOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },

  sheetBody: { gap: Space.sm },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Space.xs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
});
