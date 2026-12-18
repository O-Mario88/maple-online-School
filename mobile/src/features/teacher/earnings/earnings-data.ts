/**
 * Pure domain types, formatters, CSV exporter, and filters for
 * Teacher Earnings, Escrow Ledger & Instant Mobile-Money Payouts (/teach/earnings).
 */
import type { EarningsLedger } from '@/mock/teacher-earnings';

/** 'month' is the newest month with earnings, which the page opens at. */
export type EarningsRange = 'month' | '30d' | '90d' | '12m' | 'all';
export type SourceType = 'byos_class' | 'marketplace_class' | 'resource_sale';
export type TxStatus = 'completed' | 'in_escrow';
export type PayoutProvider = 'mtn' | 'airtel' | 'mpesa' | 'bank';
export type TxFilter = 'all' | 'byos_class' | 'marketplace_class' | 'resource_sale' | 'in_escrow';

export interface EarningsSummary {
  readonly currency: string;
  readonly periodLabel: string;
  readonly totalMinor: number;
  readonly growthPct: number;
  readonly byosMinor: number;
  readonly marketplaceMinor: number;
  readonly resourcesMinor: number;
  readonly escrowMinor: number;
  readonly escrowCount: number;
  readonly unlockedMinor: number;
  readonly lifetimeMinor: number;
  readonly withdrawnMinor: number;
  /** Resources the teacher sold in the period. */
  readonly resourcesSold: number;
}

export interface MonthlyBarPoint {
  readonly monthKey: string;
  readonly label: string;
  readonly byosMinor: number;
  readonly marketplaceMinor: number;
}

export interface EarningsTransaction {
  readonly id: number;
  readonly sourceType: SourceType;
  readonly description: string;
  readonly studentCount: number;
  readonly amountMinor: number;
  readonly currency: string;
  readonly status: TxStatus;
  readonly earnedAt: string;
}

export interface SavedPayoutMethod {
  readonly id: number;
  readonly provider: PayoutProvider;
  readonly label: string;
  readonly accountDetail: string;
  readonly isPrimary: boolean;
}

/** A withdrawal waits for Maple to pay it (requested), goes into a run (processing), then is paid or refused. */
export type PayoutStatus = 'requested' | 'processing' | 'completed' | 'rejected';

export interface PayoutRecord {
  readonly id: number;
  readonly provider: PayoutProvider;
  readonly destination: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly status: PayoutStatus;
  readonly reference: string;
  readonly createdAt: string;
}

export interface EarningsViewModel {
  readonly range: EarningsRange;
  readonly summary: EarningsSummary;
  readonly monthlyBars: readonly MonthlyBarPoint[];
  readonly transactions: readonly EarningsTransaction[];
  readonly payoutMethods: readonly SavedPayoutMethod[];
  readonly payouts: readonly PayoutRecord[];
  readonly impact: ImpactRecord;
  readonly settings: EarningsSettings;
}

/** The teacher's term goal and payout preferences, as saved. */
export interface EarningsSettings {
  readonly termTargetMinor: number | null;
  readonly autoWithdraw: boolean;
  readonly payoutAlerts: boolean;
  readonly escrowAlerts: boolean;
}

/** The texts the design's sample shows in place of those worked out from a teacher's records. */
export interface ImpactCopy {
  readonly band: string;
  readonly standing: string;
  readonly commitInfo: string;
  readonly boardTitle: string;
  readonly boardNote: string;
}

/** The teacher's commitment over the last six weeks, from their live classes, attendance and marking. */
export interface ImpactRecord {
  readonly commitmentPct: number | null;
  readonly livePct: number | null;
  readonly engagementPct: number | null;
  readonly onTimePct: number | null;
  readonly rank: number;
  readonly peers: number;
  readonly achievements: readonly TeacherAchievement[];
  readonly leaderboard: readonly LeaderboardTeacher[];
  readonly copy?: ImpactCopy;
}

export interface TeacherEarningsApiResponse {
  range: EarningsRange;
  summary: {
    currency: string;
    period_label: string;
    total_minor: number;
    growth_pct: number;
    byos_minor: number;
    marketplace_minor: number;
    resources_minor: number;
    escrow_minor: number;
    escrow_count: number;
    unlocked_minor: number;
    lifetime_minor: number;
    withdrawn_minor: number;
    resources_sold: number;
  };
  monthly_bars: {
    month_key: string;
    label: string;
    byos_minor: number;
    marketplace_minor: number;
  }[];
  transactions: {
    id: number;
    source_type: SourceType;
    description: string;
    student_count: number;
    amount_minor: number;
    currency: string;
    status: TxStatus;
    earned_at: string;
  }[];
  payout_methods: {
    id: number;
    provider: PayoutProvider;
    label: string;
    account_detail: string;
    is_primary: boolean;
    created_at: string;
  }[];
  payouts: {
    id: number;
    method_id?: number;
    provider: PayoutProvider;
    destination: string;
    amount_minor: number;
    currency: string;
    status: PayoutStatus;
    reference: string;
    created_at: string;
  }[];
  impact: {
    commitment_pct: number | null;
    live_held: number;
    live_scheduled: number;
    live_pct: number | null;
    engagement_pct: number | null;
    graded: number;
    graded_on_time: number;
    on_time_pct: number | null;
    classes_taught: number;
    rank: number;
    peers: number;
    achievements: {
      id: string;
      title: string;
      detail: string;
      icon: TeacherAchievement['icon'];
      earned: boolean;
    }[];
    leaderboard: {
      rank: number;
      name: string;
      subject: string;
      commitment_pct: number | null;
      classes_count: number;
      is_me: boolean;
    }[];
  };
  settings: {
    term_target_minor: number | null;
    auto_withdraw: boolean;
    payout_alerts: boolean;
    escrow_alerts: boolean;
  };
}

export const RANGE_OPTIONS: readonly { key: EarningsRange; label: string }[] = [
  { key: 'month', label: 'Latest Month' },
  { key: '30d', label: '30 Days' },
  { key: '90d', label: '90 Days' },
  { key: '12m', label: '12 Months' },
  { key: 'all', label: 'All Time' },
];

export const PROVIDER_OPTIONS: readonly { key: PayoutProvider; label: string; placeholder: string }[] = [
  { key: 'mtn', label: 'MTN MoMo', placeholder: '+256 772 123 456' },
  { key: 'airtel', label: 'Airtel Money', placeholder: '+256 751 987 654' },
  { key: 'mpesa', label: 'M-Pesa', placeholder: '+254 712 345 678' },
  { key: 'bank', label: 'Bank Transfer', placeholder: 'Stanbic Bank • 90300123456' },
];

export function providerLabel(p: PayoutProvider): string {
  return PROVIDER_OPTIONS.find((x) => x.key === p)?.label ?? p.toUpperCase();
}

export function sourceLabel(src: SourceType): string {
  if (src === 'byos_class') return 'BYOS Class';
  if (src === 'marketplace_class') return 'Marketplace';
  return 'Resource Sale';
}

export interface TeacherAchievement {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly icon: 'crown' | 'star' | 'sparkle' | 'trophy';
  readonly earned: boolean;
}

export interface LeaderboardTeacher {
  readonly rank: number;
  readonly name: string;
  readonly subject: string;
  /** null while the teacher has nothing to measure. */
  readonly commitmentPct: number | null;
  readonly classesCount: number;
  readonly isMe?: boolean;
}

export interface TeachingImpactMetrics extends ImpactCopy {
  readonly classesTaught: number;
  readonly learnersReached: number;
  readonly resourcesSold: number;
  readonly avgEarningsPerClass: number;
  readonly commitmentPct: number | null;
  readonly achievements: readonly TeacherAchievement[];
  readonly leaderboard: readonly LeaderboardTeacher[];
}

/** The meter's pill for a commitment score. */
export function commitmentBand(pct: number | null): string {
  if (pct === null) return 'Not yet measured';
  if (pct >= 90) return 'Excellent!';
  if (pct >= 75) return 'Good';
  if (pct >= 50) return 'Fair';
  return 'Needs attention';
}

const pctOrNone = (pct: number | null) => (pct === null ? 'none yet' : `${pct}%`);

/** The meter's texts, worked out from the teacher's record. */
export function impactCopy(r: ImpactRecord): ImpactCopy {
  let standing = `You're ranked ${r.rank} of ${r.peers} teachers at your school over the last 6 weeks.`;
  if (r.commitmentPct === null) standing = 'Hold live classes or mark work to get a commitment score.';
  else if (r.peers <= 1) standing = "You're the only teacher ranked at your school so far.";
  return {
    band: commitmentBand(r.commitmentPct),
    standing,
    commitInfo:
      `Score combines live session attendance (${pctOrNone(r.livePct)}), learner engagement (${pctOrNone(r.engagementPct)}), ` +
      `and on-time assignment grading (${pctOrNone(r.onTimePct)}) over the last 6 weeks.`,
    boardTitle: 'Top Committed Teachers · Last 6 Weeks',
    boardNote: 'Ranked by live attendance consistency, on-time grading, and learner engagement across your school.',
  };
}

export function buildImpactMetrics(
  vm: EarningsViewModel,
  classesCount: number,
  learnersCount: number,
): TeachingImpactMetrics {
  const avgPerClass = classesCount > 0 ? Math.round(vm.summary.totalMinor / classesCount) : 0;
  return {
    classesTaught: classesCount,
    learnersReached: learnersCount,
    resourcesSold: vm.summary.resourcesSold,
    avgEarningsPerClass: avgPerClass,
    commitmentPct: vm.impact.commitmentPct,
    achievements: vm.impact.achievements,
    leaderboard: vm.impact.leaderboard,
    ...(vm.impact.copy ?? impactCopy(vm.impact)),
  };
}

export interface RevenueMixSummary {
  /** null until the teacher sets a goal. */
  readonly termTargetMinor: number | null;
  readonly goalProgressPct: number;
  readonly byosPct: number;
  readonly marketplacePct: number;
  readonly resourcesPct: number;
  readonly escrowItems: readonly EarningsTransaction[];
  readonly lastPayout: PayoutRecord | null;
}

export function buildRevenueMix(vm: EarningsViewModel): RevenueMixSummary {
  const total = Math.max(0, vm.summary.totalMinor);
  const target = vm.settings.termTargetMinor;
  const goalProgressPct = target && total > 0 ? Math.min(100, Math.round((total / target) * 100)) : 0;

  const byosPct = sharePct(vm.summary.byosMinor, total);
  const marketPct = sharePct(vm.summary.marketplaceMinor, total);
  const resPct = Math.max(0, 100 - byosPct - marketPct);

  const escrowItems = vm.transactions.filter((t) => t.status === 'in_escrow').slice(0, 3);
  const lastPayout = vm.payouts[0] ?? null;

  return {
    termTargetMinor: target,
    goalProgressPct,
    byosPct,
    marketplacePct: marketPct,
    resourcesPct: total > 0 ? resPct : 0,
    escrowItems,
    lastPayout,
  };
}

export function formatMoney(amountMinor: number, currency = 'UGX'): string {
  const safe = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
  return `${currency} ${safe.toLocaleString('en-US')}`;
}

export function formatShortMillions(amountMinor: number): string {
  if (amountMinor >= 1_000_000) return `${(amountMinor / 1_000_000).toFixed(1)}M`;
  if (amountMinor >= 1_000) return `${Math.round(amountMinor / 1_000)}k`;
  return String(amountMinor);
}

export function sharePct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function formatTxDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function parseNumericAmount(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

export function filterTransactions(
  rows: readonly EarningsTransaction[],
  filter: TxFilter,
  query: string,
): EarningsTransaction[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter === 'in_escrow' && r.status !== 'in_escrow') return false;
    if (
      filter !== 'all' &&
      filter !== 'in_escrow' &&
      r.sourceType !== filter
    ) {
      return false;
    }
    if (q && !`${r.description} ${sourceLabel(r.sourceType)} ${r.status}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
}

export function buildEarningsCsv(rows: readonly EarningsTransaction[]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    ['Date', 'Type', 'Description', 'Learners', 'Amount', 'Currency', 'Status'].join(','),
    ...rows.map((r) =>
      [
        esc(formatTxDate(r.earnedAt)),
        esc(sourceLabel(r.sourceType)),
        esc(r.description),
        String(r.studentCount),
        String(r.amountMinor),
        r.currency,
        r.status === 'in_escrow' ? 'In Escrow' : 'Completed',
      ].join(','),
    ),
  ];
  return lines.join('\n');
}

export function fromApi(api: TeacherEarningsApiResponse): EarningsViewModel {
  return {
    range: api.range,
    summary: {
      currency: api.summary.currency || 'UGX',
      periodLabel: api.summary.period_label,
      totalMinor: api.summary.total_minor,
      growthPct: api.summary.growth_pct,
      byosMinor: api.summary.byos_minor,
      marketplaceMinor: api.summary.marketplace_minor,
      resourcesMinor: api.summary.resources_minor,
      escrowMinor: api.summary.escrow_minor,
      escrowCount: api.summary.escrow_count,
      unlockedMinor: api.summary.unlocked_minor,
      lifetimeMinor: api.summary.lifetime_minor,
      withdrawnMinor: api.summary.withdrawn_minor,
      resourcesSold: api.summary.resources_sold ?? 0,
    },
    monthlyBars: (api.monthly_bars ?? []).map((b) => ({
      monthKey: b.month_key,
      label: b.label,
      byosMinor: b.byos_minor,
      marketplaceMinor: b.marketplace_minor,
    })),
    transactions: (api.transactions ?? []).map((t) => ({
      id: t.id,
      sourceType: t.source_type,
      description: t.description,
      studentCount: t.student_count,
      amountMinor: t.amount_minor,
      currency: t.currency || 'UGX',
      status: t.status,
      earnedAt: t.earned_at,
    })),
    payoutMethods: (api.payout_methods ?? []).map((m) => ({
      id: m.id,
      provider: m.provider,
      label: m.label,
      accountDetail: m.account_detail,
      isPrimary: m.is_primary,
    })),
    payouts: (api.payouts ?? []).map((p) => ({
      id: p.id,
      provider: p.provider,
      destination: p.destination,
      amountMinor: p.amount_minor,
      currency: p.currency || 'UGX',
      status: p.status,
      reference: p.reference,
      createdAt: p.created_at,
    })),
    impact: {
      commitmentPct: api.impact?.commitment_pct ?? null,
      livePct: api.impact?.live_pct ?? null,
      engagementPct: api.impact?.engagement_pct ?? null,
      onTimePct: api.impact?.on_time_pct ?? null,
      rank: api.impact?.rank ?? 0,
      peers: api.impact?.peers ?? 0,
      achievements: (api.impact?.achievements ?? []).map((a) => ({ ...a })),
      leaderboard: (api.impact?.leaderboard ?? []).map((r) => ({
        rank: r.rank,
        name: r.name,
        subject: r.subject,
        commitmentPct: r.commitment_pct,
        classesCount: r.classes_count,
        isMe: r.is_me,
      })),
    },
    settings: {
      termTargetMinor: api.settings?.term_target_minor ?? null,
      autoWithdraw: api.settings?.auto_withdraw ?? false,
      payoutAlerts: api.settings?.payout_alerts ?? true,
      escrowAlerts: api.settings?.escrow_alerts ?? true,
    },
  };
}

/** The design's sample teaching impact: Sarah's commitment, badges and the leaderboard the mockup shows. */
function sampleImpact(classesCount: number): ImpactRecord {
  return {
    commitmentPct: 92,
    livePct: 98,
    engagementPct: 94,
    onTimePct: 100,
    rank: 2,
    peers: 4,
    achievements: [
      { id: 'ach-1', title: 'Consistent Teacher', detail: '100% live class attendance across the last 6 weeks.', icon: 'crown', earned: true },
      { id: 'ach-2', title: 'High Engagement', detail: '94% average learner participation in live sessions.', icon: 'star', earned: true },
      { id: 'ach-3', title: 'On-Time Delivery', detail: 'All assignments graded within 48 hours of due date.', icon: 'sparkle', earned: true },
      { id: 'ach-4', title: '10+ Classes Taught', detail: 'Completed over 10 curriculum-aligned online classes.', icon: 'trophy', earned: true },
    ],
    leaderboard: [
      { rank: 1, name: 'Dr. Grace Okello', subject: 'O-Level Physics', commitmentPct: 96, classesCount: 6 },
      { rank: 2, name: 'Sarah N.', subject: 'O-Level Mathematics', commitmentPct: 92, classesCount, isMe: true },
      { rank: 3, name: 'Mr. David Kato', subject: 'O-Level Chemistry', commitmentPct: 90, classesCount: 5 },
      { rank: 4, name: 'Mrs. Esther Atim', subject: 'Form 3 English', commitmentPct: 88, classesCount: 4 },
    ],
    copy: {
      band: 'Excellent!',
      standing: "You're in the top 10% of committed teachers this term. Keep it up!",
      commitInfo:
        'Score combines live session attendance (98%), learner engagement (94%), and on-time assignment grading (100%).',
      boardTitle: 'Top Committed Teachers · Term 3',
      boardNote:
        'Ranked by live attendance consistency, on-time grading, and learner engagement across Maple Online School.',
    },
  };
}

/** The design's sample goal: about a fifth above the sample's total, to the nearest 500k. */
function sampleTarget(totalMinor: number): number {
  return Math.max(5_000_000, Math.ceil((Math.max(0, totalMinor) * 1.18) / 500_000) * 500_000);
}

export function fromMock(e: EarningsLedger): EarningsViewModel {
  const parse = (s: string) => parseNumericAmount(s);
  return {
    impact: sampleImpact(e.classesCount),
    settings: { termTargetMinor: sampleTarget(parse(e.totalEarnings)), autoWithdraw: false, payoutAlerts: true, escrowAlerts: true },
    range: '30d',
    summary: {
      currency: 'UGX',
      periodLabel: e.dateRange,
      totalMinor: parse(e.totalEarnings),
      growthPct: 18,
      byosMinor: parse(e.byosEarnings),
      marketplaceMinor: parse(e.marketplaceEarnings),
      resourcesMinor: 80000,
      escrowMinor: parse(e.pendingEscrow),
      escrowCount: 2,
      unlockedMinor: parse(e.unlockedBalance),
      lifetimeMinor: parse(e.lifetimeEarnings),
      withdrawnMinor: 21500000,
      resourcesSold: e.resourcesSold,
    },
    monthlyBars: e.monthlyBars.slice(-6).map((b, idx) => ({
      monthKey: `m-${idx}`,
      label: b.month,
      byosMinor: Math.round(b.byosM * 1_000_000),
      marketplaceMinor: Math.round(b.marketM * 1_000_000),
    })),
    transactions: e.transactions.map((t, idx) => ({
      id: idx + 1,
      sourceType:
        t.type === 'BYOS Class'
          ? 'byos_class'
          : t.type === 'Marketplace Class'
            ? 'marketplace_class'
            : 'resource_sale',
      description: t.description,
      studentCount: Number(t.students) || 0,
      amountMinor: parse(t.amount),
      currency: 'UGX',
      status: t.status === 'In Escrow' ? 'in_escrow' : 'completed',
      earnedAt: t.date,
    })),
    payoutMethods: e.savedMethods.map((m, idx) => ({
      id: idx + 1,
      provider: m.kind,
      label: m.title,
      accountDetail: m.detail,
      isPrimary: m.primary,
    })),
    payouts: e.payouts.map((p, idx) => ({
      id: idx + 1,
      provider: p.provider,
      destination: p.destination,
      amountMinor: parse(p.amount),
      currency: 'UGX',
      status: 'completed',
      reference: p.reference,
      createdAt: p.paidAt,
    })),
  };
}
