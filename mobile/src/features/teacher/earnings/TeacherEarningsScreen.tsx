/**
 * Teacher Earnings, Escrow Ledger & Instant Mobile-Money Payouts (/teach/earnings).
 * Agency-grade 3-column dashboard:
 *  - Cohesive full-height left sidebar: Earnings & Payouts nav + Top Committed Teacher Award (3D trophy + wave)
 *  - Center column: Editorial hero photo banner with golden laurel checklist, unified white sub-tab bar,
 *    Period/Class filter bar, luminous 2×3 pastel KPI grid, Monthly Earnings Breakdown stacked chart
 *    with aligned Y-axis & gridlines + This Period at a Glance, and balanced Recent Transactions / Payout History
 *  - Right rail: Deep-royal Teaching Impact card with 3D books illustration & 3 white stat cards,
 *    Teacher Commitment Meter gradient SVG ring, 4 ornate gold-rimmed achievement crests,
 *    and spacious Payout Options + branded Saved Payout Methods
 * Backed by live Go API (/api/v1/teacher/earnings/*) with full mock preview parity.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import {
  Badge,
  Button,
  EmptyState,
  ErrorText,
  Field,
  Loading,
  Tap,
  Type,
  useContentWidth,
  useStandardPage,
} from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Switch } from '@/components/ui/switch';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { Panel } from '@/features/learner/home/DashboardKit';
import { useTeacherClassSpacesApi } from '@/features/teacher/class-spaces/class-spaces-api';
import type { IconName } from '@/lib/icons';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { toast } from '@/lib/toast';
import type { EarningsLedger } from '@/mock/teacher-earnings';

import {
  useAddTeacherPayoutMethod,
  useDeleteTeacherPayoutMethod,
  downloadTaxStatement,
  useTeacherEarningsApi,
  useWithdrawTeacherEarnings,
  useSaveEarningsSettings,
  type EarningsSettingsChange,
} from './earnings-api';
import {
  buildEarningsCsv,
  buildImpactMetrics,
  buildRevenueMix,
  type EarningsRange,
  type EarningsTransaction,
  type EarningsViewModel,
  filterTransactions,
  formatMoney,
  formatShortMillions,
  formatTxDate,
  fromApi,
  fromMock,
  parseNumericAmount,
  type PayoutProvider,
  type PayoutRecord,
  type PayoutStatus,
  PROVIDER_OPTIONS,
  providerLabel,
  RANGE_OPTIONS,
  type SavedPayoutMethod,
  sharePct,
  sourceLabel,
  type TeachingImpactMetrics,
  type TxFilter,
} from './earnings-data';
import {
  AchievementMedallion,
  CommitmentDonut,
  EarningsBarChart,
  HeroLaurelSvg,
  type KpiCardModel,
  KpiGlassCard,
  ProviderBadge,
  SidebarWaveSvg,
  SparkleBurstSvg,
} from './EarningsVisuals';

const HERO_IMG = require('@/assets/images/earnings/earnings-hero.jpg');
const TROPHY_IMG = require('@/assets/images/earnings/earnings-trophy.jpg');
const IMPACT_BOOKS_IMG = require('@/assets/images/earnings/earnings-impact-books.jpg');

type NavSection =
  | 'overview'
  | 'transactions'
  | 'methods'
  | 'history'
  | 'reports'
  | 'tax'
  | 'rewards'
  | 'settings';

type LedgerTab = 'transactions' | 'payouts';

const OVERVIEW_TX_LIMIT = 5;

const PAYOUT_STATUS_LABEL: Record<PayoutStatus, string> = {
  requested: 'Requested',
  processing: 'Processing',
  completed: 'Completed',
  rejected: 'Rejected',
};

const SIDE_NAV: readonly { id: NavSection; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'transactions', label: 'Transactions', icon: 'list' },
  { id: 'methods', label: 'Payout Methods', icon: 'wallet' },
  { id: 'history', label: 'Payout History', icon: 'clock' },
  { id: 'reports', label: 'Reports', icon: 'chart' },
  { id: 'tax', label: 'Tax & Compliance', icon: 'shield' },
  { id: 'rewards', label: 'Rewards & Badges', icon: 'trophy' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const TOP_TABS: readonly { id: NavSection; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', icon: 'chart' },
  { id: 'transactions', label: 'Transactions', icon: 'list' },
  { id: 'methods', label: 'Payouts', icon: 'wallet' },
  { id: 'reports', label: 'Reports', icon: 'notes' },
  { id: 'rewards', label: 'Rewards', icon: 'trophy' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const CLASS_FILTER_CYCLE: readonly { key: TxFilter; label: string }[] = [
  { key: 'all', label: 'All Classes' },
  { key: 'byos_class', label: 'BYOS Classes' },
  { key: 'marketplace_class', label: 'Marketplace' },
  { key: 'resource_sale', label: 'Resources' },
];

export function LiveTeacherEarningsScreen() {
  const [range, setRange] = useState<EarningsRange>('month');
  const query = useTeacherEarningsApi(range);
  const classesQuery = useTeacherClassSpacesApi();
  const withdraw = useWithdrawTeacherEarnings();
  const addMethod = useAddTeacherPayoutMethod();
  const deleteMethod = useDeleteTeacherPayoutMethod();
  const saveSettings = useSaveEarningsSettings();

  if (query.isPending && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Loading label="Loading teacher earnings and payouts" />
      </PageScroll>
    );
  }

  if (query.isError && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Panel style={styles.card}>
          <ErrorText message={query.error.message} />
          <View style={styles.retryRow}>
            <Button label="Try again" compact onPress={() => void query.refetch()} />
          </View>
        </Panel>
      </PageScroll>
    );
  }

  const vm = fromApi(query.data);
  const spaces = classesQuery.data?.spaces ?? [];
  const activeSpaces = spaces.filter((s) => s.status === 'active');
  const classesCount = activeSpaces.length;
  const learnersCount = activeSpaces.reduce((acc, s) => acc + s.students_count, 0);
  const impact = buildImpactMetrics(vm, classesCount, learnersCount);

  return (
    <EarningsBoard
      vm={vm}
      impact={impact}
      range={range}
      onChangeRange={setRange}
      busy={withdraw.isPending || addMethod.isPending || deleteMethod.isPending}
      onWithdraw={async (body) => {
        const res = await withdraw.mutateAsync(body);
        toast(`Withdrawal requested (${res.reference}) · ${formatMoney(res.amount_minor, vm.summary.currency)}. Maple pays it once approved.`);
      }}
      onAddMethod={async (body) => {
        await addMethod.mutateAsync(body);
        toast(`Saved ${body.label} payout method.`);
      }}
      onDeleteMethod={async (id) => {
        await deleteMethod.mutateAsync(id);
        toast('Removed payout method.');
      }}
      onSaveSettings={async (change) => {
        await saveSettings.mutateAsync(change);
      }}
    />
  );
}

export function SampleTeacherEarningsScreen({ e }: { e: EarningsLedger }) {
  const base = useMemo(() => fromMock(e), [e]);
  const [range, setRange] = useState<EarningsRange>('30d');
  const [methods, setMethods] = useState<SavedPayoutMethod[]>([...base.payoutMethods]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([...base.payouts]);
  const [extraWithdrawn, setExtraWithdrawn] = useState(0);
  const [settings, setSettings] = useState(base.settings);

  const vm = useMemo<EarningsViewModel>(
    () => ({
      ...base,
      range,
      summary: {
        ...base.summary,
        unlockedMinor: Math.max(0, base.summary.unlockedMinor - extraWithdrawn),
        withdrawnMinor: base.summary.withdrawnMinor + extraWithdrawn,
      },
      payoutMethods: methods,
      payouts,
      settings,
    }),
    [base, extraWithdrawn, methods, payouts, range, settings],
  );

  const impact = useMemo(() => buildImpactMetrics(vm, e.classesCount, e.learnersCount), [vm, e]);

  return (
    <EarningsBoard
      vm={vm}
      impact={impact}
      range={range}
      onChangeRange={setRange}
      busy={false}
      onWithdraw={async (body) => {
        const ref = `PAY-${Date.now().toString().slice(-5)}`;
        setExtraWithdrawn((prev) => prev + body.amount_minor);
        setPayouts((prev) => [
          {
            id: Date.now(),
            provider: body.provider,
            destination: body.destination,
            amountMinor: body.amount_minor,
            currency: vm.summary.currency,
            status: 'completed',
            reference: ref,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        toast(`Payout sent (${ref}) · ${formatMoney(body.amount_minor, vm.summary.currency)}.`);
      }}
      onAddMethod={async (body) => {
        setMethods((prev) => [
          ...(body.is_primary ? prev.map((m) => ({ ...m, isPrimary: false })) : prev),
          {
            id: Date.now(),
            provider: body.provider,
            label: body.label,
            accountDetail: body.account_detail,
            isPrimary: body.is_primary,
          },
        ]);
        toast(`Saved ${body.label} payout method.`);
      }}
      onDeleteMethod={async (id) => {
        setMethods((prev) => prev.filter((m) => m.id !== id));
        toast('Removed payout method.');
      }}
      onSaveSettings={async (change) => {
        setSettings((prev) => ({
          termTargetMinor:
            change.term_target_minor === undefined ? prev.termTargetMinor : change.term_target_minor || null,
          autoWithdraw: change.auto_withdraw ?? prev.autoWithdraw,
          payoutAlerts: change.payout_alerts ?? prev.payoutAlerts,
          escrowAlerts: change.escrow_alerts ?? prev.escrowAlerts,
        }));
      }}
    />
  );
}

interface BoardProps {
  vm: EarningsViewModel;
  impact: TeachingImpactMetrics;
  range: EarningsRange;
  onChangeRange: (r: EarningsRange) => void;
  busy: boolean;
  onWithdraw: (body: {
    amount_minor: number;
    provider: PayoutProvider;
    destination: string;
    method_id?: number;
  }) => Promise<void>;
  onAddMethod: (body: {
    provider: PayoutProvider;
    label: string;
    account_detail: string;
    is_primary: boolean;
  }) => Promise<void>;
  onDeleteMethod: (id: number) => Promise<void>;
  /** Saves the term goal or a payout preference. */
  onSaveSettings: (change: EarningsSettingsChange) => Promise<void>;
}

function EarningsBoard({
  vm,
  impact,
  range,
  onChangeRange,
  busy,
  onWithdraw,
  onAddMethod,
  onDeleteMethod,
  onSaveSettings,
}: BoardProps) {
  const page = useStandardPage();
  const contentWidth = useContentWidth();
  const showLeftRail = contentWidth >= 1220;
  const showRightRail = contentWidth >= 940;
  const rightRailW = contentWidth >= 1340 ? 304 : 284;
  const kpiCols = contentWidth >= 1120 ? 3 : contentWidth >= 680 ? 2 : 1;
  const splitMid = contentWidth >= 1020;
  const showHeroChecklist = contentWidth >= 680;

  const curr = vm.summary.currency;
  const primaryMethod = useMemo(
    () => vm.payoutMethods.find((m) => m.isPrimary) ?? vm.payoutMethods[0] ?? null,
    [vm.payoutMethods],
  );

  const [section, setSection] = useState<NavSection>('overview');
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>('transactions');
  const [txFilter, setTxFilter] = useState<TxFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  // Instant Payout form
  const [selectedMethodId, setSelectedMethodId] = useState<number | undefined>(primaryMethod?.id);
  const activeMethod = useMemo(
    () => vm.payoutMethods.find((m) => m.id === selectedMethodId) ?? primaryMethod,
    [primaryMethod, selectedMethodId, vm.payoutMethods],
  );
  const [amountText, setAmountText] = useState(
    vm.summary.unlockedMinor > 0 ? vm.summary.unlockedMinor.toLocaleString('en-US') : '500,000',
  );
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  // Settings preferences
  const [autoPayout, setAutoPayout] = useState(vm.settings.autoWithdraw);
  const [payoutEmailAlerts, setPayoutEmailAlerts] = useState(vm.settings.payoutAlerts);
  const [escrowAlerts, setEscrowAlerts] = useState(vm.settings.escrowAlerts);
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [goalText, setGoalText] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);
  const [goalBusy, setGoalBusy] = useState(false);

  /** Shows a preference switch's new place at once, and puts it back if saving fails. */
  const savePreference = (
    set: (on: boolean) => void,
    key: 'auto_withdraw' | 'payout_alerts' | 'escrow_alerts',
    on: boolean,
  ) => {
    set(on);
    onSaveSettings({ [key]: on }).catch((err: unknown) => {
      set(!on);
      toast(err instanceof Error ? err.message : 'Could not save your earnings settings.');
    });
  };

  const openGoalSheet = () => {
    setGoalText(vm.settings.termTargetMinor ? vm.settings.termTargetMinor.toLocaleString('en-US') : '');
    setGoalError(null);
    setGoalSheetOpen(true);
  };

  const saveGoal = async (amount: number) => {
    setGoalBusy(true);
    setGoalError(null);
    try {
      await onSaveSettings({ term_target_minor: amount });
      setGoalSheetOpen(false);
      toast(amount > 0 ? `Term goal set to ${formatMoney(amount, curr)}.` : 'Term goal cleared.');
    } catch (err) {
      setGoalError(err instanceof Error ? err.message : 'Could not save your term goal.');
    } finally {
      setGoalBusy(false);
    }
  };

  // Modals / Sheets & Interactive Popovers
  const [methodSheetOpen, setMethodSheetOpen] = useState(false);
  const [mProvider, setMProvider] = useState<PayoutProvider>('mtn');
  const [mLabel, setMLabel] = useState('MTN MoMo');
  const [mDetail, setMDetail] = useState('');
  const [mPrimary, setMPrimary] = useState(false);
  const [mError, setMError] = useState<string | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'range' | 'filter' | null>(null);
  const [selectedTx, setSelectedTx] = useState<EarningsTransaction | null>(null);
  const [showCommitInfo, setShowCommitInfo] = useState(false);

  const filteredTx = useMemo(
    () => filterTransactions(vm.transactions, txFilter, query),
    [query, txFilter, vm.transactions],
  );

  const activeBar = useMemo(() => {
    if (selectedMonthKey) {
      const exact = vm.monthlyBars.find((b) => b.monthKey === selectedMonthKey);
      if (exact) return exact;
    }
    return vm.monthlyBars[vm.monthlyBars.length - 1] ?? null;
  }, [selectedMonthKey, vm.monthlyBars]);

  const byosShare = sharePct(vm.summary.byosMinor, vm.summary.totalMinor);
  const marketShare = sharePct(vm.summary.marketplaceMinor + vm.summary.resourcesMinor, vm.summary.totalMinor);
  const mix = useMemo(() => buildRevenueMix(vm), [vm]);
  const strongCommitment = impact.commitmentPct !== null && impact.commitmentPct >= 75;

  const kpiCards = useMemo<readonly KpiCardModel[]>(
    () => [
      {
        label: 'Total Earnings',
        value: formatMoney(vm.summary.totalMinor, curr),
        pill: `↑ ${vm.summary.growthPct >= 0 ? '+' : ''}${vm.summary.growthPct}% from last period`,
        showInfo: true,
        active: txFilter === 'all' && ledgerTab === 'transactions',
        icon: 'layers',
        tone: 'cool',
        iconFg: Maple.blue,
        iconBg: Maple.surface,
        onPress: () => {
          setLedgerTab('transactions');
          setTxFilter('all');
        },
      },
      {
        label: 'BYOS Classes',
        value: formatMoney(vm.summary.byosMinor, curr),
        sub: `${byosShare}% of total earnings`,
        showInfo: true,
        active: txFilter === 'byos_class',
        icon: 'cap',
        tone: 'cool',
        iconFg: Maple.blue,
        iconBg: Maple.surface,
        onPress: () => {
          setLedgerTab('transactions');
          setTxFilter('byos_class');
        },
      },
      {
        label: 'Marketplace & Resources',
        value: formatMoney(vm.summary.marketplaceMinor + vm.summary.resourcesMinor, curr),
        sub: `${marketShare}% of total earnings`,
        showInfo: true,
        active: txFilter === 'marketplace_class',
        icon: 'wallet',
        tone: 'cool',
        iconFg: Palette.sky600d,
        iconBg: Maple.surface,
        onPress: () => {
          setLedgerTab('transactions');
          setTxFilter('marketplace_class');
        },
      },
      {
        label: 'Pending in Escrow',
        value: formatMoney(vm.summary.escrowMinor, curr),
        sub: `${vm.summary.escrowCount} ${vm.summary.escrowCount === 1 ? 'class' : 'classes'} · Released on completion`,
        active: txFilter === 'in_escrow',
        icon: 'lock',
        tone: 'warm',
        iconFg: Maple.warningText,
        iconBg: Maple.surface,
        onPress: () => {
          setLedgerTab('transactions');
          setTxFilter('in_escrow');
        },
      },
      {
        label: 'Available for Payout',
        value: formatMoney(vm.summary.unlockedMinor, curr),
        sub: 'Instant Mobile Money & Bank payouts',
        icon: 'check',
        tone: 'cool',
        iconFg: Maple.blue,
        iconBg: Maple.surface,
        onPress: () => {
          setAmountText(vm.summary.unlockedMinor.toLocaleString('en-US'));
          setWithdrawError(null);
        },
      },
      {
        label: 'Lifetime Earnings',
        value: formatMoney(vm.summary.lifetimeMinor, curr),
        sub: `Total paid out: ${formatMoney(vm.summary.withdrawnMinor, curr)}`,
        active: ledgerTab === 'payouts',
        icon: 'trophy',
        tone: 'warm',
        iconFg: Maple.gold,
        iconBg: Maple.surface,
        onPress: () => setLedgerTab('payouts'),
      },
    ],
    [byosShare, curr, ledgerTab, marketShare, txFilter, vm.summary],
  );

  const kpiRows = useMemo(() => {
    const rows: KpiCardModel[][] = [];
    for (let i = 0; i < kpiCards.length; i += kpiCols) {
      rows.push(kpiCards.slice(i, i + kpiCols));
    }
    return rows;
  }, [kpiCards, kpiCols]);

  const activeClassFilterLabel =
    CLASS_FILTER_CYCLE.find((c) => c.key === txFilter)?.label ?? 'All Classes';

  const applyWithdrawPreset = (pct: number) => {
    const val = Math.round((vm.summary.unlockedMinor * pct) / 100);
    setAmountText(val.toLocaleString('en-US'));
    setWithdrawError(null);
  };

  const openSection = (next: NavSection) => {
    setSection(next);
    if (next === 'history') setLedgerTab('payouts');
    if (next === 'transactions') setLedgerTab('transactions');
  };

  /** The year's tax statement from Maple's ledger, as a PDF. */
  const handleStatement = async () => {
    const year = new Date().getFullYear();
    const error = await downloadTaxStatement(year);
    toast(error ?? `Downloaded your ${year} tax statement (PDF).`);
  };

  const handleExportCsv = async () => {
    const csv = buildEarningsCsv(filteredTx);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maple-earnings-report-${range}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('Exported earnings report CSV.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(csv);
      toast('Copied earnings report CSV.');
      return;
    }
    toast(`Prepared CSV export (${filteredTx.length} rows).`);
  };

  const handleWithdraw = async () => {
    setWithdrawError(null);
    const amount = parseNumericAmount(amountText);
    if (amount <= 0) {
      setWithdrawError('Enter a withdrawal amount greater than zero.');
      return;
    }
    if (amount > vm.summary.unlockedMinor) {
      setWithdrawError(`Exceeds available balance (${formatMoney(vm.summary.unlockedMinor, curr)}).`);
      return;
    }
    if (!activeMethod) {
      setWithdrawError('Add a payout method first.');
      return;
    }
    try {
      await onWithdraw({
        amount_minor: amount,
        provider: activeMethod.provider,
        destination: activeMethod.accountDetail,
        method_id: activeMethod.id,
      });
      const remaining = Math.max(0, vm.summary.unlockedMinor - amount);
      setAmountText(remaining > 0 ? remaining.toLocaleString('en-US') : '0');
    } catch (e) {
      setWithdrawError(e instanceof Error ? e.message : 'Could not complete withdrawal.');
    }
  };

  const handleSaveMethod = async () => {
    setMError(null);
    if (!mLabel.trim() || !mDetail.trim()) {
      setMError('Enter both a label and phone number or bank account.');
      return;
    }
    try {
      await onAddMethod({
        provider: mProvider,
        label: mLabel.trim(),
        account_detail: mDetail.trim(),
        is_primary: mPrimary,
      });
      setMDetail('');
      setMethodSheetOpen(false);
    } catch (e) {
      setMError(e instanceof Error ? e.message : 'Could not save payout method.');
    }
  };

  const renderLedgerPanel = (compactPreview: boolean) => {
    const visibleRows = compactPreview ? filteredTx.slice(0, OVERVIEW_TX_LIMIT) : filteredTx;
    const hasMore = compactPreview && filteredTx.length > OVERVIEW_TX_LIMIT;

    return (
      <Panel style={[styles.card, showRightRail && styles.cardFill]}>
        <View style={styles.ledgerTopBar}>
          <View style={styles.ledgerTabRow} accessibilityRole="tablist">
            <Tap
              role="tab"
              selected={ledgerTab === 'transactions'}
              label={`Recent Transactions (${vm.transactions.length})`}
              onPress={() => setLedgerTab('transactions')}
              style={[styles.ledgerTab, ledgerTab === 'transactions' && styles.ledgerTabOn]}>
              <Text
                style={[
                  TypeScale.label,
                  styles.ledgerTabText,
                  ledgerTab === 'transactions' && styles.ledgerTabTextOn,
                ]}>
                Recent Transactions ({vm.transactions.length})
              </Text>
            </Tap>
            <Tap
              role="tab"
              selected={ledgerTab === 'payouts'}
              label={`Payout History (${vm.payouts.length})`}
              onPress={() => setLedgerTab('payouts')}
              style={[styles.ledgerTab, ledgerTab === 'payouts' && styles.ledgerTabOn]}>
              <Text
                style={[
                  TypeScale.label,
                  styles.ledgerTabText,
                  ledgerTab === 'payouts' && styles.ledgerTabTextOn,
                ]}>
                Payout History ({vm.payouts.length})
              </Text>
            </Tap>
          </View>

          {ledgerTab === 'transactions' ? (
            <View style={styles.searchBox}>
              <Icon name="search" size={14} color={Maple.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search transactions..."
                placeholderTextColor={Maple.muted}
                accessibilityLabel="Search transactions"
                style={styles.searchInput}
              />
              {query ? (
                <Tap label="Clear search" onPress={() => setQuery('')}>
                  <Icon name="close" size={12} color={Maple.muted} />
                </Tap>
              ) : null}
            </View>
          ) : null}
        </View>

        {ledgerTab === 'transactions' ? (
          <>
            <View style={styles.filterPillsRow} accessibilityRole="tablist">
              {(
                [
                  { key: 'all', label: 'All' },
                  { key: 'byos_class', label: 'BYOS Classes' },
                  { key: 'marketplace_class', label: 'Marketplace' },
                  { key: 'resource_sale', label: 'Resources' },
                  { key: 'in_escrow', label: `In Escrow (${vm.summary.escrowCount})` },
                ] as const
              ).map((f) => {
                const on = txFilter === f.key;
                return (
                  <Tap
                    key={f.key}
                    role="tab"
                    selected={on}
                    label={f.label}
                    onPress={() => setTxFilter(f.key)}
                    style={[styles.filterChip, on && styles.filterChipOn]}>
                    <Text style={[TypeScale.meta, on ? styles.chipTextOn : styles.chipTextOff]}>
                      {f.label}
                    </Text>
                  </Tap>
                );
              })}
            </View>

            {visibleRows.length === 0 ? (
              <EmptyState
                icon="wallet"
                title="No transactions match"
                body="Switch the period or clear your filter to view all earnings transactions."
              />
            ) : (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.noGrowScroll}
                  contentContainerStyle={styles.tableScrollContent}>
                  <View style={styles.tableWrap}>
                    <View style={styles.tableHead}>
                      <Text style={[TypeScale.meta, styles.thText, styles.colDate]}>Date</Text>
                      <Text style={[TypeScale.meta, styles.thText, styles.colSource]}>Source</Text>
                      <Text style={[TypeScale.meta, styles.thText, styles.colDesc]}>Description</Text>
                      <Text style={[TypeScale.meta, styles.thText, styles.colLearners]}>Learners</Text>
                      <Text style={[TypeScale.meta, styles.thText, styles.colAmount]}>Amount</Text>
                      <Text style={[TypeScale.meta, styles.thText, styles.colStatus]}>Status</Text>
                    </View>
                    {visibleRows.map((tx, idx) => (
                      <Tap
                        key={tx.id}
                        label={`View receipt for ${tx.description}`}
                        onPress={() => setSelectedTx(tx)}
                        style={[
                          styles.tableRow,
                          idx === visibleRows.length - 1 && styles.tableRowLast,
                        ]}>
                        <Text style={[TypeScale.meta, styles.tdMuted, styles.colDate]} numberOfLines={1}>
                          {formatTxDate(tx.earnedAt)}
                        </Text>
                        <View style={styles.colSource}>
                          <View
                            style={[
                              styles.sourcePill,
                              tx.sourceType === 'byos_class'
                                ? styles.sourcePillByos
                                : tx.sourceType === 'marketplace_class'
                                  ? styles.sourcePillMarket
                                  : styles.sourcePillRes,
                            ]}>
                            <Text
                              style={[
                                TypeScale.meta,
                                styles.sourcePillText,
                                {
                                  color:
                                    tx.sourceType === 'byos_class'
                                      ? Maple.blue
                                      : tx.sourceType === 'marketplace_class'
                                        ? Palette.sky700
                                        : Maple.navy,
                                },
                              ]}>
                              {sourceLabel(tx.sourceType)}
                            </Text>
                          </View>
                        </View>
                        <Text style={[TypeScale.label, styles.tdTitle, styles.colDesc]} numberOfLines={1}>
                          {tx.description}
                        </Text>
                        <Text style={[TypeScale.meta, styles.tdCenter, styles.colLearners]}>
                          {tx.studentCount > 0 ? String(tx.studentCount) : '—'}
                        </Text>
                        <Text style={[TypeScale.label, styles.tdAmount, styles.colAmount]}>
                          {formatMoney(tx.amountMinor, tx.currency)}
                        </Text>
                        <View style={styles.colStatus}>
                          <Badge
                            label={tx.status === 'in_escrow' ? 'In Escrow' : 'Completed'}
                            tone={tx.status === 'in_escrow' ? 'warning' : 'good'}
                          />
                        </View>
                      </Tap>
                    ))}
                  </View>
                </ScrollView>

                {hasMore ? (
                  <View style={styles.ledgerFooter}>
                    <Type role="meta">
                      Showing {visibleRows.length} of {filteredTx.length} transactions
                    </Type>
                    <Tap
                      label={`View all ${filteredTx.length} transactions`}
                      onPress={() => openSection('transactions')}
                      style={styles.footerLink}>
                      <Text style={[TypeScale.meta, styles.footerLinkText]}>
                        View all {filteredTx.length} transactions
                      </Text>
                      <Icon name="arrowRight" size={13} color={Maple.blue} />
                    </Tap>
                  </View>
                ) : null}
              </>
            )}
          </>
        ) : vm.payouts.length === 0 ? (
          <EmptyState
            icon="send"
            title="No payouts yet"
            body="Withdraw your available balance using Payout Options on the right."
          />
        ) : (
          <View style={styles.payoutHistoryList}>
            {vm.payouts.map((p) => (
              <View key={p.id} style={styles.payoutHistoryRow}>
                <ProviderBadge provider={p.provider} />
                <View style={styles.flexOne}>
                  <Type role="label">
                    {providerLabel(p.provider)} · {p.destination}
                  </Type>
                  <Type role="meta">
                    {formatTxDate(p.createdAt)} · Ref {p.reference}
                  </Type>
                </View>
                <View style={styles.payoutHistoryRight}>
                  <Text style={[TypeScale.label, styles.tdAmount]}>
                    {formatMoney(p.amountMinor, p.currency)}
                  </Text>
                  <Badge
                    label={PAYOUT_STATUS_LABEL[p.status]}
                    tone={p.status === 'completed' ? 'good' : 'warning'}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </Panel>
    );
  };

  return (
    <PageScroll style={styles.scroll} contentContainerStyle={[styles.container, page.box]}>
      <View style={[styles.shellRow, showRightRail && styles.shellRowWide]}>
        {/* 1. COHESIVE LEFT SIDEBAR RAIL */}
        {showLeftRail ? (
          <View style={styles.leftRailCol}>
            <View style={styles.leftRailCard}>
              {/* Top Navigation */}
              <View style={styles.leftNavSection}>
                <View style={styles.leftNavHeader}>
                  <Icon name="wallet" size={17} color={Maple.blue} />
                  <Text style={[TypeScale.label, styles.leftNavHeaderTitle]} numberOfLines={1}>
                    Earnings & Payouts
                  </Text>
                </View>
                <View style={styles.leftNavDivider} />
                <View style={styles.leftNavList} accessibilityRole="tablist">
                  {SIDE_NAV.map((item) => {
                    const on = section === item.id;
                    return (
                      <Tap
                        key={item.id}
                        role="tab"
                        selected={on}
                        label={item.label}
                        onPress={() => openSection(item.id)}
                        style={[styles.leftNavItem, on && styles.leftNavItemOn]}>
                        <Icon name={item.icon} size={15} color={on ? Maple.white : Maple.secondary} />
                        <Text
                          style={[
                            TypeScale.label,
                            on ? styles.leftNavTextOn : styles.leftNavTextOff,
                          ]}
                          numberOfLines={1}>
                          {item.label}
                        </Text>
                      </Tap>
                    );
                  })}
                </View>
              </View>

              {/* Bottom Award Showcase (anchored cleanly inside the same sidebar!) */}
              <View style={styles.awardSection}>
                <SidebarWaveSvg />
                <View style={styles.awardDivider} />
                <View style={styles.awardBody}>
                  <Image
                    source={TROPHY_IMG}
                    decorative
                    contentFit="contain"
                    style={styles.awardTrophyImg}
                  />
                  <View style={styles.awardTitleWrap}>
                    <Text style={[TypeScale.cardTitle, styles.awardTitleNavy]}>Top Committed</Text>
                    <Text style={[TypeScale.cardTitle, styles.awardTitleBlue]}>Teacher Award</Text>
                  </View>
                  <Text style={[TypeScale.meta, styles.awardCopy]}>
                    Be among the top performing and most committed teachers this term.
                  </Text>
                  <View style={styles.awardBtnWrap}>
                    <Button
                      label="View Leaderboard"
                      icon="arrowRight"
                      compact
                      onPress={() => setLeaderboardOpen(true)}
                    />
                  </View>
                </View>
              </View>
            </View>

            {/* Left Rail Card 2: Upcoming Escrow Releases */}
            <Panel style={styles.leftSubCard}>
              <View style={styles.sectionHead}>
                <View style={styles.cardHeaderRow}>
                  <Icon name="lock" size={15} color={Maple.warningText} />
                  <Text style={[TypeScale.label, styles.railCardTitle]}>Escrow Releases</Text>
                </View>
                <Badge label={String(vm.summary.escrowCount)} tone="warning" />
              </View>

              {mix.escrowItems.length === 0 ? (
                <Text style={[TypeScale.meta, styles.railCardMuted]}>
                  All clear — 100% of your class earnings are unlocked for payout.
                </Text>
              ) : (
                <View style={styles.escrowList}>
                  {mix.escrowItems.map((item, idx) => {
                    const progressPct = idx === 0 ? 78 : idx === 1 ? 62 : 48;
                    return (
                      <Tap
                        key={item.id}
                        label={`Inspect escrow item ${item.description}`}
                        onPress={() => setSelectedTx(item)}
                        style={styles.escrowItem}>
                        <Text style={[TypeScale.meta, styles.escrowTitle]} numberOfLines={1}>
                          {item.description}
                        </Text>
                        <View style={styles.escrowMetaRow}>
                          <Text style={[TypeScale.meta, styles.escrowAmt]}>
                            {formatMoney(item.amountMinor, item.currency)}
                          </Text>
                          <Text style={[TypeScale.meta, styles.railCardMuted]}>{progressPct}%</Text>
                        </View>
                        <View style={styles.escrowTrack}>
                          <View style={[styles.escrowFill, { width: `${progressPct}%` }]} />
                        </View>
                      </Tap>
                    );
                  })}
                </View>
              )}

              <Tap
                label="Filter transactions in escrow"
                onPress={() => {
                  setLedgerTab('transactions');
                  setTxFilter('in_escrow');
                  setSection('transactions');
                }}
                style={styles.railFooterLink}>
                <Text style={[TypeScale.meta, styles.linkBlue]}>Inspect escrow</Text>
                <Icon name="arrowRight" size={12} color={Maple.blue} />
              </Tap>
            </Panel>

            {/* Left Rail Card 3: Fee & Tax Summary (fills remaining height flush!) */}
            <Panel style={[styles.leftSubCard, styles.cardFill]}>
              <View style={styles.cardHeaderRow}>
                <Icon name="shield" size={15} color={Maple.blue} />
                <Text style={[TypeScale.label, styles.railCardTitle]}>Fee & Tax Summary</Text>
              </View>

              <View style={styles.feeStatusBanner}>
                <Icon name="check" size={12} color={Maple.successText} />
                <Text style={[TypeScale.meta, styles.feeGood]}>0% BYOS Fee Active</Text>
              </View>

              <View style={styles.feeList}>
                <View style={styles.feeRow}>
                  <Text style={[TypeScale.meta, styles.railCardMuted]}>BYOS Fee</Text>
                  <Text style={[TypeScale.meta, styles.feeGood]}>0% Free</Text>
                </View>
                <View style={styles.feeRow}>
                  <Text style={[TypeScale.meta, styles.railCardMuted]}>Marketplace</Text>
                  <Text style={[TypeScale.meta, styles.feeVal]}>85% Yours</Text>
                </View>
                <View style={styles.feeRow}>
                  <Text style={[TypeScale.meta, styles.railCardMuted]}>YTD Total</Text>
                  <Text style={[TypeScale.meta, styles.feeVal]}>
                    {curr} {formatShortMillions(vm.summary.lifetimeMinor)}
                  </Text>
                </View>
                <View style={styles.feeRow}>
                  <Text style={[TypeScale.meta, styles.railCardMuted]}>Paid Out</Text>
                  <Text style={[TypeScale.meta, styles.feeVal]}>
                    {curr} {formatShortMillions(vm.summary.withdrawnMinor)}
                  </Text>
                </View>
              </View>

              <View style={styles.feeFooter}>
                <Button
                  label="Tax PDF"
                  icon="download"
                  variant="secondary"
                  compact
                  onPress={() => void handleStatement()}
                />
              </View>
            </Panel>
          </View>
        ) : null}

        {/* 2. CENTER MAIN WORKSPACE */}
        <View style={styles.centerCol}>
          {/* Editorial Hero Banner */}
          <View style={styles.heroWrap}>
            <LinearGradient
              colors={[Palette.blue950d, Palette.blue900d, Palette.blue950f]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <Image
              source={HERO_IMG}
              decorative
              contentFit="cover"
              style={styles.heroPhoto}
            />
            {/* Smooth horizontal scrim keeping the center teacher vibrant while protecting text */}
            <LinearGradient
              colors={[
                Palette.blue950d,
                Palette.blue950d,
                Overlay.tint0A0E18A0,
                Overlay.tint0A0E18A0,
                Palette.blue950d,
              ]}
              locations={[0, 0.28, 0.44, 0.76, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />

            <View style={styles.heroLeft}>
              <View style={styles.heroTitleLine} {...PAGE_TITLE}>
                <Text style={[page.title, styles.heroTitleWhite]}>Earnings & </Text>
                <Text style={[page.title, styles.heroTitleGold]}>Payouts</Text>
              </View>
              <Text style={[TypeScale.bodySecondary, styles.heroSub]}>
                Track your earnings, manage payouts, grow your income and earn recognition for your teaching excellence.
              </Text>
            </View>

            {showHeroChecklist ? (
              <View style={styles.heroRightCluster}>
                <View style={styles.heroChecklist}>
                  {(['Teach', 'Inspire', 'Earn', 'Be Recognized'] as const).map((pillar) => (
                    <View key={pillar} style={styles.heroCheckRow}>
                      <View style={styles.heroCheckDot}>
                        <Icon name="check" size={10} color={Palette.yellow400} />
                      </View>
                      <Text style={[TypeScale.meta, styles.heroCheckLabel]}>{pillar}</Text>
                    </View>
                  ))}
                </View>
                <HeroLaurelSvg />
              </View>
            ) : null}
          </View>

          {/* Horizontal Sub-Tab Bar (only shown on compact viewports where the left sidebar hides) */}
          {!showLeftRail ? (
            <View style={styles.topTabBar}>
              <ScrollView
                accessibilityRole="tablist"
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.noGrowScroll}
                contentContainerStyle={styles.topTabScroll}>
                {TOP_TABS.map((t) => {
                  const on = section === t.id || (t.id === 'methods' && section === 'history');
                  return (
                    <Tap
                      key={t.id}
                      role="tab"
                      selected={on}
                      label={t.label}
                      onPress={() => openSection(t.id)}
                      style={[styles.topTabItem, on && styles.topTabItemOn]}>
                      <Icon name={t.icon} size={14} color={on ? Maple.white : Maple.secondary} />
                      <Text style={[TypeScale.label, on ? styles.topTabTextOn : styles.topTabTextOff]}>
                        {t.label}
                      </Text>
                    </Tap>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Period & Filter Action Toolbar with Crisp Floating Dropdown Pickers */}
          <View style={styles.toolbarRow}>
            <View style={styles.toolbarLeft}>
              <Text style={[TypeScale.meta, styles.toolbarCaption]}>Period</Text>

              <View style={styles.dropdownWrap}>
                <Tap
                  label={`Select period: ${vm.summary.periodLabel}`}
                  selected={openMenu === 'range'}
                  onPress={() => setOpenMenu((m) => (m === 'range' ? null : 'range'))}
                  style={[styles.dropdownPill, openMenu === 'range' && styles.dropdownPillOn]}>
                  <Icon name="calendar" size={14} color={Maple.blue} />
                  <Text style={[TypeScale.meta, styles.dropdownText]}>{vm.summary.periodLabel}</Text>
                  <Icon name="chevronDown" size={12} color={Maple.muted} />
                </Tap>

                {openMenu === 'range' ? (
                  <View style={styles.dropdownMenu}>
                    {RANGE_OPTIONS.map((opt) => {
                      const active = range === opt.key;
                      return (
                        <Tap
                          key={opt.key}
                          label={opt.label}
                          selected={active}
                          onPress={() => {
                            onChangeRange(opt.key);
                            setOpenMenu(null);
                          }}
                          style={[styles.dropdownOption, active && styles.dropdownOptionOn]}>
                          <Text style={[TypeScale.meta, active ? styles.dropdownOptTextOn : styles.dropdownOptText]}>
                            {opt.label}
                          </Text>
                          {active ? <Icon name="check" size={13} color={Maple.blue} /> : null}
                        </Tap>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              <View style={styles.dropdownWrap}>
                <Tap
                  label={`Filter classes: ${activeClassFilterLabel}`}
                  selected={openMenu === 'filter'}
                  onPress={() => setOpenMenu((m) => (m === 'filter' ? null : 'filter'))}
                  style={[styles.dropdownPill, openMenu === 'filter' && styles.dropdownPillOn]}>
                  <Icon name="cap" size={14} color={Maple.blue} />
                  <Text style={[TypeScale.meta, styles.dropdownText]}>{activeClassFilterLabel}</Text>
                  <Icon name="chevronDown" size={12} color={Maple.muted} />
                </Tap>

                {openMenu === 'filter' ? (
                  <View style={styles.dropdownMenu}>
                    {CLASS_FILTER_CYCLE.map((opt) => {
                      const active = txFilter === opt.key;
                      return (
                        <Tap
                          key={opt.key}
                          label={opt.label}
                          selected={active}
                          onPress={() => {
                            setTxFilter(opt.key);
                            setLedgerTab('transactions');
                            setOpenMenu(null);
                          }}
                          style={[styles.dropdownOption, active && styles.dropdownOptionOn]}>
                          <Text style={[TypeScale.meta, active ? styles.dropdownOptTextOn : styles.dropdownOptText]}>
                            {opt.label}
                          </Text>
                          {active ? <Icon name="check" size={13} color={Maple.blue} /> : null}
                        </Tap>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </View>

            <Button
              label="Export Report"
              icon="download"
              variant="secondary"
              compact
              onPress={() => void handleExportCsv()}
            />
          </View>

          {/* OVERVIEW / REPORTS MAIN CONTENT */}
          {section === 'overview' || section === 'reports' ? (
            <>
              {/* Luminous 2×3 Pastel KPI Card Grid */}
              <View style={styles.kpiStack}>
                {kpiRows.map((row, rIdx) => (
                  <View key={rIdx} style={[styles.kpiRow, kpiCols > 1 && styles.kpiRowHorizontal]}>
                    {row.map((item) => (
                      <KpiGlassCard key={item.label} item={item} />
                    ))}
                  </View>
                ))}
              </View>

              {/* Middle Split: Monthly Earnings Breakdown + This Period at a Glance */}
              <View style={[styles.midSplit, splitMid && styles.midSplitWide]}>
                <Panel style={[styles.card, styles.chartPanel]}>
                  <EarningsBarChart
                    bars={vm.monthlyBars}
                    activeBar={activeBar}
                    currency={curr}
                    onSelectMonth={setSelectedMonthKey}
                  />
                </Panel>

                <Panel style={[styles.card, splitMid && styles.glancePanelWide]}>
                  <View style={styles.cardHeaderRow}>
                    <Icon name="calendar" size={16} color={Maple.blue} />
                    <Type role="cardTitle">This Period at a Glance</Type>
                  </View>

                  <View style={styles.glanceList}>
                    <View style={styles.glanceRow}>
                      <View style={styles.glanceIconBadge}>
                        <Icon name="book" size={13} color={Maple.blue} />
                      </View>
                      <Text style={[TypeScale.meta, styles.glanceLabel]}>Classes Taught</Text>
                      <Text style={[TypeScale.label, styles.glanceVal]}>{impact.classesTaught}</Text>
                    </View>
                    <View style={styles.glanceRow}>
                      <View style={styles.glanceIconBadge}>
                        <Icon name="people" size={13} color={Maple.blue} />
                      </View>
                      <Text style={[TypeScale.meta, styles.glanceLabel]}>Learners Reached</Text>
                      <Text style={[TypeScale.label, styles.glanceVal]}>{impact.learnersReached}</Text>
                    </View>
                    <View style={styles.glanceRow}>
                      <View style={styles.glanceIconBadge}>
                        <Icon name="layers" size={13} color={Maple.blue} />
                      </View>
                      <Text style={[TypeScale.meta, styles.glanceLabel]}>Resources Sold</Text>
                      <Text style={[TypeScale.label, styles.glanceVal]}>{impact.resourcesSold}</Text>
                    </View>

                    <View style={styles.glanceSpotlight}>
                      <View style={styles.glanceSpotHead}>
                        <Icon name="chart" size={13} color={Maple.successText} />
                        <Text style={[TypeScale.meta, styles.glanceSpotLabel]}>Avg. Earnings / Class</Text>
                      </View>
                      <Text style={[TypeScale.sectionTitle, styles.glanceSpotVal]}>
                        {formatMoney(impact.avgEarningsPerClass, curr)}
                      </Text>
                    </View>
                  </View>
                </Panel>
              </View>

              {/* Compact 5-Row Overview Ledger (keeps all 3 columns visually balanced!) */}
              {renderLedgerPanel(true)}
            </>
          ) : null}

          {/* FULL TRANSACTIONS / PAYOUT HISTORY */}
          {section === 'transactions' || section === 'history' ? renderLedgerPanel(false) : null}

          {/* PAYOUT METHODS MANAGER */}
          {section === 'methods' ? (
            <Panel style={[styles.card, showRightRail && styles.cardFill]}>
              <View style={styles.sectionHead}>
                <View style={styles.flexOne}>
                  <Type role="cardTitle">Saved Payout Methods</Type>
                  <Type role="meta">
                    Manage your Mobile Money numbers and bank accounts for instant 0%-fee payouts.
                  </Type>
                </View>
                <Button
                  label="Add Method"
                  icon="plus"
                  compact
                  onPress={() => {
                    setMError(null);
                    setMethodSheetOpen(true);
                  }}
                />
              </View>
              <View style={styles.methodGrid}>
                {vm.payoutMethods.map((m) => (
                  <View key={m.id} style={styles.methodDetailCard}>
                    <ProviderBadge provider={m.provider} />
                    <View style={styles.flexOne}>
                      <View style={styles.methodTitleLine}>
                        <Type role="label">{m.label}</Type>
                        {m.isPrimary ? <Badge label="Primary" tone="good" /> : null}
                      </View>
                      <Type role="meta">{m.accountDetail}</Type>
                    </View>
                    <Button
                      label="Use"
                      variant="secondary"
                      compact
                      onPress={() => {
                        setSelectedMethodId(m.id);
                        toast(`Selected ${m.label} for your next withdrawal.`);
                      }}
                    />
                    <Tap
                      label={`Remove ${m.label}`}
                      onPress={() => void onDeleteMethod(m.id)}
                      style={styles.removeBtn}>
                      <Icon name="close" size={14} color={Maple.muted} />
                    </Tap>
                  </View>
                ))}
              </View>
            </Panel>
          ) : null}

          {/* TAX & COMPLIANCE */}
          {section === 'tax' ? (
            <Panel style={[styles.card, showRightRail && styles.cardFill]}>
              <Type role="cardTitle">Tax & Compliance Statements</Type>
              <Type role="meta">
                Download summarized earnings statements for annual tax filing. Maple charges 0% platform fees on BYOS classes.
              </Type>
              <View style={styles.taxRow}>
                <View style={styles.flexOne}>
                  <Type role="label">Term 3 2026 Earnings Statement</Type>
                  <Type role="meta">
                    Total recorded: {formatMoney(vm.summary.lifetimeMinor, curr)} · Paid out: {formatMoney(vm.summary.withdrawnMinor, curr)}
                  </Type>
                </View>
                <Button label="Download PDF" icon="download" compact onPress={() => void handleStatement()} />
              </View>
            </Panel>
          ) : null}

          {/* REWARDS & BADGES */}
          {section === 'rewards' ? (
            <Panel style={[styles.card, showRightRail && styles.cardFill]}>
              <View style={styles.sectionHead}>
                <View style={styles.flexOne}>
                  <Type role="cardTitle">Rewards & Teaching Badges</Type>
                  <Type role="meta">
                    Recognition earned for teaching consistency, attendance, and learner impact.
                  </Type>
                </View>
                <Button
                  label="Leaderboard"
                  icon="trophy"
                  variant="secondary"
                  compact
                  onPress={() => setLeaderboardOpen(true)}
                />
              </View>
              <View style={styles.rewardsList}>
                {impact.achievements.map((ach) => (
                  <View key={ach.id} style={styles.rewardCard}>
                    <View style={styles.rewardBadgeIcon}>
                      <Icon name={ach.icon} size={18} color={Palette.yellow400} />
                    </View>
                    <View style={styles.flexOne}>
                      <Type role="label">{ach.title}</Type>
                      <Type role="meta">{ach.detail}</Type>
                    </View>
                    <Badge label={ach.earned ? 'Earned' : 'In progress'} tone={ach.earned ? 'good' : 'neutral'} />
                  </View>
                ))}
              </View>
            </Panel>
          ) : null}

          {/* SETTINGS */}
          {section === 'settings' ? (
            <Panel style={[styles.card, showRightRail && styles.cardFill]}>
              <Type role="cardTitle">Payout Preferences & Alerts</Type>
              <View style={styles.settingRow}>
                <View style={styles.flexOne}>
                  <Type role="label">Auto-Withdraw Every Friday</Type>
                  <Type role="meta">
                    Automatically transfer unlocked balances to your primary Mobile Money account.
                  </Type>
                </View>
                <Switch
                  value={autoPayout}
                  onValueChange={(on) => savePreference(setAutoPayout, 'auto_withdraw', on)}
                  trackColor={{ true: Maple.blue, false: Maple.border }}
                  accessibilityLabel="Auto-withdraw every Friday"
                />
              </View>
              <View style={styles.settingRow}>
                <View style={styles.flexOne}>
                  <Type role="label">Payout Confirmation Alerts</Type>
                  <Type role="meta">Receive instant receipts whenever a withdrawal completes.</Type>
                </View>
                <Switch
                  value={payoutEmailAlerts}
                  onValueChange={(on) => savePreference(setPayoutEmailAlerts, 'payout_alerts', on)}
                  trackColor={{ true: Maple.blue, false: Maple.border }}
                  accessibilityLabel="Payout confirmation alerts"
                />
              </View>
              <View style={[styles.settingRow, styles.tableRowLast]}>
                <View style={styles.flexOne}>
                  <Type role="label">Escrow Release Notifications</Type>
                  <Type role="meta">Get notified when completed classes unlock funds into Available Balance.</Type>
                </View>
                <Switch
                  value={escrowAlerts}
                  onValueChange={(on) => savePreference(setEscrowAlerts, 'escrow_alerts', on)}
                  trackColor={{ true: Maple.blue, false: Maple.border }}
                  accessibilityLabel="Escrow release notifications"
                />
              </View>
            </Panel>
          ) : null}
        </View>

        {/* 3. RIGHT RAIL */}
        <View style={[styles.rightRail, showRightRail && { width: rightRailW }]}>
          {/* Card 1: Your Teaching Impact (Deep Royal Gradient + 3D Books + 3 White Stat Cards) */}
          <View style={styles.impactCard}>
            <LinearGradient
              colors={[Palette.blue950d, Palette.blue900d, Maple.blue]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.impactHeaderRow}>
              <View style={styles.impactCopy}>
                <View style={styles.impactTitleLine}>
                  <Text style={[TypeScale.cardTitle, styles.impactWhite]}>Your Teaching </Text>
                  <Text style={[TypeScale.cardTitle, styles.impactGold]}>Impact</Text>
                </View>
                <Text style={[TypeScale.meta, styles.impactSub]}>
                  More than earnings — you are changing lives through education.
                </Text>
              </View>
              <Image
                source={IMPACT_BOOKS_IMG}
                decorative
                contentFit="cover"
                style={styles.impactBooksImg}
              />
            </View>

            <View style={styles.impactMiniGrid}>
              <View style={styles.impactMiniCard}>
                <View style={styles.impactIconChip}>
                  <Icon name="book" size={14} color={Maple.blue} />
                </View>
                <Text style={[TypeScale.sectionTitle, styles.impactStatNum]}>
                  {impact.classesTaught}
                </Text>
                <Text style={[TypeScale.meta, styles.impactStatLabel]}>Classes</Text>
              </View>
              <View style={styles.impactMiniCard}>
                <View style={styles.impactIconChip}>
                  <Icon name="people" size={14} color={Maple.blue} />
                </View>
                <Text style={[TypeScale.sectionTitle, styles.impactStatNum]}>
                  {impact.learnersReached}
                </Text>
                <Text style={[TypeScale.meta, styles.impactStatLabel]}>Learners</Text>
              </View>
              <View style={styles.impactMiniCard}>
                <View style={styles.impactIconChip}>
                  <Icon name="layers" size={14} color={Maple.blue} />
                </View>
                <Text style={[TypeScale.sectionTitle, styles.impactStatNum]}>
                  {impact.resourcesSold}
                </Text>
                <Text style={[TypeScale.meta, styles.impactStatLabel]}>Resources</Text>
              </View>
            </View>
          </View>

          {/* Card 2: Teacher Commitment Meter */}
          <Panel style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Icon name="shield" size={16} color={Maple.blue} />
              <Type role="cardTitle" style={styles.flexOne}>
                Teacher Commitment Meter
              </Type>
              <Tap
                label="How commitment score is calculated"
                onPress={() => setShowCommitInfo((v) => !v)}
                style={styles.infoIconTap}>
                <Icon name="info" size={14} color={showCommitInfo ? Maple.blue : Maple.muted} />
              </Tap>
            </View>

            <View style={styles.meterBody}>
              <CommitmentDonut percent={impact.commitmentPct ?? 0} />
              <View style={styles.meterCopy}>
                <View style={styles.meterHeadingRow}>
                  <Text style={[TypeScale.label, styles.meterHeading]}>Teaching Commitment</Text>
                  <SparkleBurstSvg />
                </View>
                <View style={[styles.excellentPill, !strongCommitment && styles.attentionPill]}>
                  <Icon
                    name={strongCommitment ? 'check' : 'info'}
                    size={11}
                    color={strongCommitment ? Maple.successText : Maple.warningText}
                  />
                  <Text style={[TypeScale.meta, styles.excellentText, !strongCommitment && styles.attentionText]}>
                    {impact.band}
                  </Text>
                </View>
                <Text style={[TypeScale.meta, styles.meterSub]}>{impact.standing}</Text>
              </View>
            </View>

            {showCommitInfo ? (
              <View style={styles.commitInfoBox}>
                <Text style={[TypeScale.meta, styles.commitInfoText]}>{impact.commitInfo}</Text>
              </View>
            ) : null}
          </Panel>

          {/* Card 3: Your Achievements */}
          <Panel style={styles.card}>
            <View style={styles.sectionHead}>
              <View style={styles.cardHeaderRow}>
                <Icon name="trophy" size={16} color={Maple.blue} />
                <Type role="cardTitle">Your Achievements</Type>
              </View>
              <Tap label="View all achievements" onPress={() => setSection('rewards')}>
                <Text style={[TypeScale.meta, styles.linkBlue]}>View All →</Text>
              </Tap>
            </View>

            <View style={styles.medallionsRow}>
              {impact.achievements.map((ach) => (
                <AchievementMedallion
                  key={ach.id}
                  achievement={ach}
                  onPress={() => setSection('rewards')}
                />
              ))}
            </View>
          </Panel>

          {/* Card 4: Payout Options + Saved Payout Methods */}
          <Panel style={styles.card}>
            <View style={styles.sectionHead}>
              <View style={styles.cardHeaderRow}>
                <Icon name="wallet" size={16} color={Maple.blue} />
                <Type role="cardTitle">Payout Options</Type>
              </View>
              <Badge label="0% Fee" tone="good" />
            </View>

            <View style={styles.withdrawBox}>
              <View style={styles.withdrawLabelRow}>
                <Text style={[TypeScale.meta, styles.withdrawLabel]}>Amount to Withdraw</Text>
                <Tap
                  hint="Fills in your whole available balance"
                  onPress={() => {
                    setAmountText(vm.summary.unlockedMinor.toLocaleString('en-US'));
                    setWithdrawError(null);
                  }}>
                  <Text style={[TypeScale.meta, styles.linkBlue]}>
                    Max: {formatMoney(vm.summary.unlockedMinor, curr)}
                  </Text>
                </Tap>
              </View>

              <View style={styles.withdrawInputWrap}>
                <View style={styles.currencyTag}>
                  <Text style={[TypeScale.meta, styles.currencyTagText]}>{curr}</Text>
                </View>
                <TextInput
                  value={amountText}
                  onChangeText={setAmountText}
                  keyboardType="numeric"
                  placeholder="500,000"
                  placeholderTextColor={Maple.muted}
                  accessibilityLabel="Amount to withdraw"
                  style={styles.withdrawInput}
                />
              </View>

              <View style={styles.presetRow}>
                {([25, 50, 75, 100] as const).map((pct) => (
                  <Tap
                    key={pct}
                    label={`Withdraw ${pct}% of available balance`}
                    onPress={() => applyWithdrawPreset(pct)}
                    style={styles.presetChip}>
                    <Text style={[TypeScale.meta, styles.presetChipText]}>{pct}%</Text>
                  </Tap>
                ))}
              </View>

              <ErrorText message={withdrawError} />

              <Button
                label="Withdraw Now"
                icon="send"
                busy={busy}
                disabled={vm.summary.unlockedMinor <= 0}
                onPress={() => void handleWithdraw()}
              />

              {activeMethod ? (
                <Text style={[TypeScale.meta, styles.withdrawDestNote]} numberOfLines={1}>
                  To {activeMethod.label} ({activeMethod.accountDetail}) · Instant · 0% fee
                </Text>
              ) : null}
            </View>

            <View style={styles.savedHead}>
              <Text style={[TypeScale.label, styles.savedTitle]}>Saved Payout Methods</Text>
              <Tap
                label="Add payout method"
                onPress={() => {
                  setMError(null);
                  setMethodSheetOpen(true);
                }}>
                <Text style={[TypeScale.meta, styles.linkBlue]}>+ Add Method</Text>
              </Tap>
            </View>

            <View style={styles.savedList}>
              {vm.payoutMethods.map((m) => {
                const selected = activeMethod?.id === m.id;
                return (
                  <Tap
                    key={m.id}
                    label={`Select ${m.label} ${m.accountDetail}`}
                    selected={selected}
                    onPress={() => {
                      setSelectedMethodId(m.id);
                      setWithdrawError(null);
                    }}
                    style={[styles.savedRow, selected && styles.savedRowOn]}>
                    <ProviderBadge provider={m.provider} />
                    <View style={styles.flexOne}>
                      <View style={styles.savedTitleRow}>
                        <Text style={[TypeScale.label, styles.savedRowTitle]} numberOfLines={1}>
                          {m.label}
                        </Text>
                        {m.isPrimary ? <Badge label="Primary" tone="good" /> : null}
                      </View>
                      <Text style={[TypeScale.meta, styles.savedRowSub]} numberOfLines={1}>
                        {m.accountDetail}
                      </Text>
                    </View>
                    <View style={[styles.radioDot, selected && styles.radioDotOn]}>
                      {selected ? <Icon name="check" size={10} color={Maple.white} /> : null}
                    </View>
                  </Tap>
                );
              })}
            </View>
          </Panel>

          {/* Card 5: Term Earnings Goal & Revenue Mix (fills remaining height flush!) */}
          <Panel style={[styles.card, showRightRail && styles.cardFill]}>
            <View style={styles.sectionHead}>
              <View style={styles.cardHeaderRow}>
                <Icon name="chart" size={16} color={Maple.blue} />
                <Type role="cardTitle">Term Earnings Goal</Type>
              </View>
              <View style={styles.goalHeadRight}>
                <Tap label={mix.termTargetMinor ? 'Edit term goal' : 'Set a goal'} onPress={openGoalSheet}>
                  <Text style={[TypeScale.meta, styles.linkBlue]}>{mix.termTargetMinor ? 'Edit' : 'Set a goal'}</Text>
                </Tap>
                {mix.termTargetMinor ? (
                  <Badge label={`${mix.goalProgressPct}%`} tone="info" />
                ) : (
                  <Badge label="No goal yet" tone="neutral" />
                )}
              </View>
            </View>

            <View style={styles.goalBlock}>
              <View style={styles.goalTrack}>
                <View style={[styles.goalFill, { width: `${mix.goalProgressPct}%` }]} />
              </View>
              <View style={styles.goalMetaRow}>
                <Text style={[TypeScale.meta, styles.goalStrong]}>
                  {formatMoney(vm.summary.totalMinor, curr)}
                </Text>
                <Text style={[TypeScale.meta, styles.railCardMuted]}>
                  {mix.termTargetMinor ? `of ${formatMoney(mix.termTargetMinor, curr)} target` : 'No term goal set'}
                </Text>
              </View>
            </View>

            {/* Revenue Source Mix Bar */}
            <View style={styles.mixBlock}>
              <Text style={[TypeScale.meta, styles.mixHeading]}>Revenue Mix</Text>
              <View style={styles.mixBar}>
                {mix.byosPct > 0 ? (
                  <View style={[styles.mixSegByos, { flex: mix.byosPct }]} />
                ) : null}
                {mix.marketplacePct > 0 ? (
                  <View style={[styles.mixSegMarket, { flex: mix.marketplacePct }]} />
                ) : null}
                {mix.resourcesPct > 0 ? (
                  <View style={[styles.mixSegRes, { flex: mix.resourcesPct }]} />
                ) : null}
              </View>
              <View style={styles.mixLegendRow}>
                <View style={styles.mixLegendItem}>
                  <View style={[styles.mixDot, { backgroundColor: Maple.blue }]} />
                  <Text style={[TypeScale.meta, styles.railCardMuted]}>BYOS {mix.byosPct}%</Text>
                </View>
                <View style={styles.mixLegendItem}>
                  <View style={[styles.mixDot, { backgroundColor: Palette.sky500 }]} />
                  <Text style={[TypeScale.meta, styles.railCardMuted]}>Market {mix.marketplacePct}%</Text>
                </View>
                <View style={styles.mixLegendItem}>
                  <View style={[styles.mixDot, { backgroundColor: Maple.gold }]} />
                  <Text style={[TypeScale.meta, styles.railCardMuted]}>Res {mix.resourcesPct}%</Text>
                </View>
              </View>
            </View>

            {/* Latest Payout Receipt Strip */}
            <View style={styles.lastPayoutBox}>
              <View style={styles.flexOne}>
                <Text style={[TypeScale.meta, styles.railCardMuted]}>Latest Payout</Text>
                {mix.lastPayout ? (
                  <Text style={[TypeScale.meta, styles.lastPayoutVal]} numberOfLines={1}>
                    {formatMoney(mix.lastPayout.amountMinor, mix.lastPayout.currency)} · {providerLabel(mix.lastPayout.provider)}
                  </Text>
                ) : (
                  <Text style={[TypeScale.meta, styles.lastPayoutVal]}>No payouts sent yet</Text>
                )}
              </View>
              <Tap label="Open payout history" onPress={() => openSection('history')}>
                <Text style={[TypeScale.meta, styles.linkBlue]}>History →</Text>
              </Tap>
            </View>
          </Panel>
        </View>
      </View>

      {/* Sheet 1: Add Payout Method */}
      <Sheet visible={methodSheetOpen} onClose={() => setMethodSheetOpen(false)} title="Add Payout Method">
        <View style={styles.sheetBody}>
          <View style={styles.subBlock}>
            <Type role="label">Provider</Type>
            <View style={styles.providerGrid}>
              {PROVIDER_OPTIONS.map((opt) => {
                const on = mProvider === opt.key;
                return (
                  <Tap
                    key={opt.key}
                    label={opt.label}
                    selected={on}
                    onPress={() => {
                      setMProvider(opt.key);
                      setMLabel(opt.label);
                    }}
                    style={[styles.providerChip, on && styles.providerChipOn]}>
                    <Text style={[TypeScale.meta, on ? styles.providerChipTextOn : styles.providerChipTextOff]}>
                      {opt.label}
                    </Text>
                  </Tap>
                );
              })}
            </View>
          </View>
          <Field label="Label" value={mLabel} onChangeText={setMLabel} placeholder="e.g. MTN MoMo" />
          <Field
            label={mProvider === 'bank' ? 'Bank & Account Number' : 'Mobile Money Number'}
            value={mDetail}
            onChangeText={setMDetail}
            placeholder={PROVIDER_OPTIONS.find((p) => p.key === mProvider)?.placeholder}
          />
          <View style={styles.settingRow}>
            <Type role="label">Set as Primary</Type>
            <Switch
              value={mPrimary}
              onValueChange={setMPrimary}
              trackColor={{ true: Maple.blue, false: Maple.border }}
              accessibilityLabel="Set as primary payout method"
            />
          </View>
          <ErrorText message={mError} />
          <Button label="Save Payout Method" icon="check" busy={busy} onPress={() => void handleSaveMethod()} />
        </View>
      </Sheet>

      {/* Sheet 2: Top Committed Teachers Leaderboard */}
      <Sheet
        visible={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        title={impact.boardTitle}>
        <View style={styles.sheetBody}>
          <Type role="meta">{impact.boardNote}</Type>
          {impact.leaderboard.map((row) => (
            <View key={row.rank} style={[styles.leaderRow, row.isMe && styles.leaderRowMe]}>
              <View style={[styles.rankCircle, row.rank === 1 && styles.rankCircleGold]}>
                <Text style={[TypeScale.label, styles.rankText]}>#{row.rank}</Text>
              </View>
              <View style={styles.flexOne}>
                <Type role="label">
                  {row.name}
                  {row.isMe ? ' (You)' : ''}
                </Type>
                <Type role="meta">
                  {row.subject ? `${row.subject} · ` : ''}
                  {row.classesCount} {row.classesCount === 1 ? 'class' : 'classes'}
                </Type>
              </View>
              <Badge
                label={row.commitmentPct === null ? 'No score yet' : `${row.commitmentPct}%`}
                tone={row.commitmentPct === null ? 'neutral' : row.isMe ? 'info' : 'good'}
              />
            </View>
          ))}
        </View>
      </Sheet>
      {/* Sheet 2b: Term Earnings Goal */}
      <Sheet visible={goalSheetOpen} onClose={() => setGoalSheetOpen(false)} title="Term Earnings Goal">
        <View style={styles.sheetBody}>
          <Type role="meta">Set what you aim to earn this term. The goal card measures your earnings against it.</Type>
          <Field
            label={`Goal (${curr})`}
            value={goalText}
            onChangeText={(t) => {
              const n = parseNumericAmount(t);
              setGoalText(n ? n.toLocaleString('en-US') : '');
              setGoalError(null);
            }}
            placeholder="e.g. 8,000,000"
            keyboardType="number-pad"
          />
          <ErrorText message={goalError} />
          <Button
            label="Save Goal"
            icon="check"
            busy={goalBusy}
            onPress={() => {
              const amount = parseNumericAmount(goalText);
              if (amount <= 0) {
                setGoalError('Enter a goal above zero.');
                return;
              }
              void saveGoal(amount);
            }}
          />
          {vm.settings.termTargetMinor ? (
            <Button label="Clear Goal" variant="secondary" busy={goalBusy} onPress={() => void saveGoal(0)} />
          ) : null}
        </View>
      </Sheet>

      {/* Sheet 3: Transaction Receipt Inspector */}
      <Sheet
        visible={selectedTx !== null}
        onClose={() => setSelectedTx(null)}
        title="Transaction Receipt">
        {selectedTx ? (
          <View style={styles.sheetBody}>
            <View style={styles.receiptBanner}>
              <Text style={[TypeScale.meta, styles.railCardMuted]}>
                {sourceLabel(selectedTx.sourceType)} · {formatTxDate(selectedTx.earnedAt)}
              </Text>
              <Text style={[TypeScale.pageTitle, styles.receiptAmount]}>
                {formatMoney(selectedTx.amountMinor, selectedTx.currency)}
              </Text>
              <Badge
                label={selectedTx.status === 'in_escrow' ? 'Held in Escrow' : 'Completed & Unlocked'}
                tone={selectedTx.status === 'in_escrow' ? 'warning' : 'good'}
              />
            </View>

            <View style={styles.receiptMetaList}>
              <View style={styles.feeRow}>
                <Text style={[TypeScale.meta, styles.railCardMuted]}>Description</Text>
                <Text style={[TypeScale.meta, styles.feeVal]}>{selectedTx.description}</Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={[TypeScale.meta, styles.railCardMuted]}>Learners Enrolled</Text>
                <Text style={[TypeScale.meta, styles.feeVal]}>
                  {selectedTx.studentCount > 0 ? `${selectedTx.studentCount} learners` : 'Digital resource'}
                </Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={[TypeScale.meta, styles.railCardMuted]}>Platform Fee</Text>
                <Text style={[TypeScale.meta, styles.feeGood]}>
                  {selectedTx.sourceType === 'byos_class' ? '0% (BYOS Free)' : '15% Marketplace'}
                </Text>
              </View>
              <View style={styles.feeRow}>
                <Text style={[TypeScale.meta, styles.railCardMuted]}>Release Status</Text>
                <Text style={[TypeScale.meta, styles.feeVal]}>
                  {selectedTx.status === 'in_escrow'
                    ? 'Releases on class completion'
                    : 'Available for instant withdrawal'}
                </Text>
              </View>
            </View>

            <Button
              label="Done"
              variant="secondary"
              onPress={() => setSelectedTx(null)}
            />
          </View>
        ) : null}
      </Sheet>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Maple.canvas },
  container: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: Space.md,
  },
  flexOne: { flex: 1, minWidth: 0 },
  retryRow: { marginTop: Space.sm, alignSelf: 'flex-start' },
  linkBlue: { color: Maple.blue, fontWeight: '600' },

  /* Shared Elevated White Card */
  card: {
    padding: Space.md,
    gap: Space.sm,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 1,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  sectionHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },

  /* 3-Column Master Shell */
  cardFill: { flex: 1 },
  shellRow: { gap: Space.md },
  shellRowWide: { flexDirection: 'row', alignItems: 'stretch' },

  /* 1. Cohesive Left Sidebar Rail */
  leftRailCol: { width: 196, gap: Space.sm },
  leftRailCard: {
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    overflow: 'hidden',
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 1,
  },
  leftSubCard: {
    padding: Space.sm,
    gap: Space.xs,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 1,
  },
  railCardTitle: { color: Maple.navy, fontWeight: '700' },
  railCardMuted: { color: Maple.secondary },
  railFooterLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  escrowList: { gap: Space.xs },
  escrowItem: {
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.warningSoft,
    borderWidth: 1,
    borderColor: Palette.amber300,
    gap: 2,
  },
  escrowTitle: { color: Maple.navy, fontWeight: '600' },
  escrowMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xxs },
  escrowAmt: { color: Maple.warningText, fontWeight: '700', fontVariant: ['tabular-nums'] },
  escrowTrack: {
    height: 4,
    borderRadius: Radii.pill,
    backgroundColor: Palette.amber200b,
    overflow: 'hidden',
    marginTop: 2,
  },
  escrowFill: {
    height: '100%',
    borderRadius: Radii.pill,
    backgroundColor: Maple.warning,
  },

  feeStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    backgroundColor: Maple.successSoft,
  },
  feeList: { gap: Space.xs },
  feeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 3,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
  },
  feeGood: { color: Maple.successText, fontWeight: '700' },
  feeVal: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'] },
  feeFooter: { marginTop: 'auto', paddingTop: Space.xs },
  leftNavSection: { padding: Space.sm, gap: Space.xs },
  leftNavHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xs,
  },
  leftNavHeaderTitle: { color: Maple.navy, fontWeight: '700', flex: 1 },
  leftNavDivider: { height: 1, backgroundColor: Maple.border, marginBottom: Space.xxs },
  leftNavList: { gap: Space.xxs },
  leftNavItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.controlLarge,
  },
  leftNavItemOn: { backgroundColor: Maple.blue },
  leftNavTextOn: { color: Maple.white, fontWeight: '600', flex: 1 },
  leftNavTextOff: { color: Maple.navy, fontWeight: '500', flex: 1 },

  awardSection: {
    position: 'relative',
    paddingTop: Space.xs,
    paddingBottom: Space.lg,
    paddingHorizontal: Space.sm,
    overflow: 'hidden',
  },
  awardDivider: {
    height: 1,
    backgroundColor: Maple.border,
    marginBottom: Space.md,
  },
  awardBody: { alignItems: 'center', gap: Space.xs },
  awardTrophyImg: { width: 84, height: 84 },
  awardTitleWrap: { alignItems: 'center' },
  awardTitleNavy: { color: Maple.navy, fontWeight: '700', textAlign: 'center' },
  awardTitleBlue: { color: Maple.blue, fontWeight: '700', textAlign: 'center' },
  awardCopy: { color: Maple.secondary, textAlign: 'center' },
  awardBtnWrap: { width: '100%', paddingTop: Space.xs },

  /* 2. Center Column */
  centerCol: { flex: 1, minWidth: 0, gap: Space.sm },

  /* Editorial Hero Banner */
  heroWrap: {
    minHeight: 152,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
    paddingHorizontal: Space.xl,
    paddingVertical: Space.lg,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.onBlueLine,
    overflow: 'hidden',
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 3,
  },
  heroPhoto: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  heroLeft: { maxWidth: '48%', gap: Space.xs, zIndex: 1 },
  heroTitleLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' },
  heroTitleWhite: { color: Maple.white, fontWeight: '800' },
  heroTitleGold: { color: Palette.yellow400, fontWeight: '700', fontStyle: 'italic' },
  heroSub: { color: Maple.onBlueMuted },
  heroRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    zIndex: 1,
  },
  heroChecklist: { gap: Space.xs },
  heroCheckRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  heroCheckDot: {
    width: 18,
    height: 18,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Palette.yellow400,
    backgroundColor: Overlay.tint081028A45,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCheckLabel: { color: Maple.white, fontWeight: '600' },

  /* Unified White Horizontal Sub-Tab Bar */
  topTabBar: {
    backgroundColor: Maple.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    padding: Space.xxs,
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  topTabScroll: { flexGrow: 1, gap: Space.xxs, alignItems: 'center', justifyContent: 'space-between' },
  topTabItem: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.controlLarge,
  },
  topTabItemOn: { backgroundColor: Maple.blue },
  topTabTextOn: { color: Maple.white, fontWeight: '600' },
  topTabTextOff: { color: Maple.navy, fontWeight: '500' },

  /* Toolbar */
  toolbarRow: {
    zIndex: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  toolbarLeft: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  toolbarCaption: { color: Maple.secondary, fontWeight: '600' },
  dropdownWrap: { position: 'relative', zIndex: 30 },
  dropdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  dropdownPillOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  dropdownText: { color: Maple.navy, fontWeight: '600' },
  dropdownMenu: {
    position: 'absolute',
    top: 38,
    left: 0,
    minWidth: 186,
    padding: Space.xxs,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 6,
    zIndex: 40,
    gap: 2,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
  },
  dropdownOptionOn: { backgroundColor: Maple.blueSoft },
  dropdownOptText: { color: Maple.navy, fontWeight: '500' },
  dropdownOptTextOn: { color: Maple.blue, fontWeight: '700' },

  /* 2×3 KPI Stack */
  kpiStack: { gap: Space.sm },
  kpiRow: { gap: Space.sm },
  kpiRowHorizontal: { flexDirection: 'row', alignItems: 'stretch' },

  /* Middle Split */
  midSplit: { gap: Space.sm },
  midSplitWide: { flexDirection: 'row', alignItems: 'stretch' },
  chartPanel: { flex: 1.6, minWidth: 0 },
  glancePanelWide: { width: 244 },

  glanceList: { flex: 1, gap: Space.xs, justifyContent: 'space-between' },
  glanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xxs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
  },
  glanceIconBadge: {
    width: 26,
    height: 26,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glanceLabel: { flex: 1, color: Maple.secondary },
  glanceVal: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'] },
  glanceSpotlight: {
    marginTop: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: 2,
  },
  glanceSpotHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  glanceSpotLabel: { color: Maple.secondary, fontWeight: '600' },
  glanceSpotVal: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'] },

  /* Bottom Ledger Panel */
  ledgerTopBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  ledgerTabRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  ledgerTab: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.canvas,
  },
  ledgerTabOn: { backgroundColor: Maple.blue },
  ledgerTabText: { color: Maple.navy, fontWeight: '600' },
  ledgerTabTextOn: { color: Maple.white },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minWidth: 190,
    maxWidth: 240,
    height: 34,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    alignSelf: 'stretch',
    paddingVertical: 0,
  },
  noGrowScroll: { flexGrow: 0, flexShrink: 0 },
  filterPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Space.xs,
  },
  filterChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xxs,
    borderRadius: Radii.pill,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  filterChipOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  chipTextOn: { color: Maple.white, fontWeight: '600' },
  chipTextOff: { color: Maple.body, fontWeight: '500' },

  tableScrollContent: { flexGrow: 1 },
  tableWrap: { flex: 1, minWidth: 620 },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  thText: { color: Maple.secondary, fontWeight: '600' },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Space.sm,
    paddingVertical: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  tableRowLast: { borderBottomWidth: 0 },
  tdMuted: { color: Maple.secondary },
  tdTitle: { color: Maple.navy, fontWeight: '600' },
  tdCenter: { color: Maple.body, textAlign: 'center', fontVariant: ['tabular-nums'] },
  tdAmount: { color: Maple.navy, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] },

  colDate: { width: 92, paddingRight: Space.xs },
  colSource: { width: 102, paddingRight: Space.xs, alignItems: 'flex-start' },
  colDesc: { flex: 2, minWidth: 155, paddingRight: Space.xs },
  colLearners: { width: 62, textAlign: 'center' },
  colAmount: { width: 112, paddingRight: Space.sm, textAlign: 'right' },
  colStatus: { width: 90, alignItems: 'flex-end' },

  sourcePill: {
    paddingHorizontal: Space.xs,
    paddingVertical: 2,
    borderRadius: Radii.control,
  },
  sourcePillByos: { backgroundColor: Maple.blueSelected },
  sourcePillMarket: { backgroundColor: Maple.blueSoft },
  sourcePillRes: { backgroundColor: Maple.goldTint },
  sourcePillText: { fontWeight: '600' },

  ledgerFooter: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  footerLink: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  footerLinkText: { color: Maple.blue, fontWeight: '600' },

  payoutHistoryList: { gap: Space.xs },
  payoutHistoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  payoutHistoryRight: { alignItems: 'flex-end', gap: 2 },

  /* Secondary Section Panels */
  methodGrid: { gap: Space.xs },
  methodDetailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  methodTitleLine: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  removeBtn: { padding: Space.xxs },
  taxRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  rewardsList: { gap: Space.xs },
  rewardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  rewardBadgeIcon: {
    width: 40,
    height: 40,
    borderRadius: Radii.pill,
    backgroundColor: Palette.blue950d,
    borderWidth: 2,
    borderColor: Palette.yellow400,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    paddingVertical: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },

  /* 3. Right Rail */
  rightRail: { gap: Space.sm },

  impactCard: {
    padding: Space.md,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.onBlueLine,
    gap: Space.sm,
    overflow: 'hidden',
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 3,
  },
  impactHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  impactCopy: { flex: 1, minWidth: 0, gap: Space.xxs },
  impactTitleLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' },
  impactWhite: { color: Maple.white, fontWeight: '700' },
  impactGold: { color: Palette.yellow400, fontWeight: '700', fontStyle: 'italic' },
  impactSub: { color: Maple.onBlueMuted },
  impactBooksImg: {
    width: 68,
    height: 68,
    borderRadius: Radii.controlLarge,
  },
  impactMiniGrid: { flexDirection: 'row', gap: Space.xs },
  impactMiniCard: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 2,
    paddingVertical: Space.sm,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.surface,
  },
  impactStatNum: { color: Maple.navy, fontWeight: '800', fontVariant: ['tabular-nums'] },
  impactStatLabel: { color: Maple.secondary, fontWeight: '500' },
  impactIconChip: {
    width: 28,
    height: 28,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Commitment Meter */
  infoIconTap: { padding: Space.xxs },
  meterBody: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  meterCopy: { flex: 1, minWidth: 0, gap: Space.xxs },
  meterHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  meterHeading: { color: Maple.navy, fontWeight: '700' },
  commitInfoBox: {
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  commitInfoText: { color: Maple.body },
  excellentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Space.xxs,
    paddingHorizontal: Space.xs,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    backgroundColor: Maple.successSoft,
  },
  excellentText: { color: Maple.successText, fontWeight: '700' },
  attentionPill: { backgroundColor: Maple.warningSoft },
  goalHeadRight: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  attentionText: { color: Maple.warningText },
  meterSub: { color: Maple.secondary },

  /* Achievements */
  medallionsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },

  /* Payout Options */
  withdrawBox: { gap: Space.xs },
  withdrawLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  withdrawLabel: { color: Maple.secondary, fontWeight: '600' },
  withdrawInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    height: 42,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.borderStrong,
    backgroundColor: Maple.canvas,
  },
  currencyTag: {
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
  },
  currencyTagText: { color: Maple.blue, fontWeight: '700' },
  withdrawInput: {
    flex: 1,
    minWidth: 0,
    color: Maple.navy,
    fontSize: TypeScale.cardTitle.fontSize,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    alignSelf: 'stretch',
    paddingVertical: 0,
  },
  presetRow: { flexDirection: 'row', gap: Space.xs },
  presetChip: {
    flex: 1,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    alignItems: 'center',
  },
  presetChipText: { color: Maple.navy, fontWeight: '600', fontVariant: ['tabular-nums'] },
  withdrawDestNote: { color: Maple.secondary, textAlign: 'center' },

  savedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  savedTitle: { color: Maple.navy, fontWeight: '700' },
  savedList: { gap: Space.xs },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.xs,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
  },
  savedRowOn: { backgroundColor: Maple.blueSoft, borderColor: Maple.blue },
  savedTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  savedRowTitle: { color: Maple.navy, fontWeight: '600', flexShrink: 1 },
  savedRowSub: { color: Maple.secondary },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Maple.borderStrong,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDotOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },

  /* Term Goal & Revenue Mix Card */
  goalBlock: { gap: Space.xs },
  goalTrack: {
    height: 8,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
    overflow: 'hidden',
  },
  goalFill: {
    height: '100%',
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
  },
  goalMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  goalStrong: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'] },

  mixBlock: { gap: Space.xs },
  mixHeading: { color: Maple.secondary, fontWeight: '600' },
  mixBar: {
    flexDirection: 'row',
    height: 8,
    borderRadius: Radii.pill,
    overflow: 'hidden',
    gap: 2,
    backgroundColor: Maple.canvas,
  },
  mixSegByos: { height: '100%', backgroundColor: Maple.blue },
  mixSegMarket: { height: '100%', backgroundColor: Palette.sky500 },
  mixSegRes: { height: '100%', backgroundColor: Maple.gold },
  mixLegendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xxs },
  mixLegendItem: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  mixDot: { width: 7, height: 7, borderRadius: Radii.pill },

  lastPayoutBox: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  lastPayoutVal: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'] },

  /* Sheets */
  sheetBody: { gap: Space.sm },
  subBlock: { gap: Space.xs },
  providerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  providerChip: {
    flexGrow: 1,
    minWidth: '45%',
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.canvas,
    alignItems: 'center',
  },
  providerChipOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blue },
  providerChipTextOn: { color: Maple.blue, fontWeight: '600' },
  providerChipTextOff: { color: Maple.navy, fontWeight: '500' },

  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.canvas,
  },
  leaderRowMe: {
    backgroundColor: Maple.blueSelected,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  rankCircle: {
    width: 34,
    height: 34,
    borderRadius: Radii.pill,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankCircleGold: { backgroundColor: Maple.goldSoft },
  rankText: { color: Maple.navy, fontWeight: '700' },

  receiptBanner: {
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  receiptAmount: { color: Maple.navy, fontWeight: '800', fontVariant: ['tabular-nums'] },
  receiptMetaList: { gap: Space.xs },
});
