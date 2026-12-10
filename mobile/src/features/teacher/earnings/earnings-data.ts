/**
 * Pure domain types, formatters, CSV exporter, and filters for
 * Teacher Earnings, Escrow Ledger & Instant Mobile-Money Payouts (/teach/earnings).
 */
import type { EarningsLedger } from '@/mock/teacher-earnings';

export type EarningsRange = '30d' | '90d' | '12m' | 'all';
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
}

export const RANGE_OPTIONS: readonly { key: EarningsRange; label: string }[] = [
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
  readonly commitmentPct: number;
  readonly classesCount: number;
  readonly isMe?: boolean;
}

export interface TeachingImpactMetrics {
  readonly classesTaught: number;
  readonly learnersReached: number;
  readonly resourcesSold: number;
  readonly avgEarningsPerClass: number;
  readonly commitmentPct: number;
  readonly achievements: readonly TeacherAchievement[];
  readonly leaderboard: readonly LeaderboardTeacher[];
}

export function buildImpactMetrics(
  vm: EarningsViewModel,
  classesCount = 4,
  learnersCount = 102,
): TeachingImpactMetrics {
  const safeClasses = Math.max(1, classesCount);
  const resourceSales = vm.transactions.filter((t) => t.sourceType === 'resource_sale').length;
  const resourcesSold = Math.max(18, resourceSales * 6);
  const avgPerClass = Math.round(vm.summary.totalMinor / safeClasses);

  return {
    classesTaught: classesCount,
    learnersReached: learnersCount,
    resourcesSold,
    avgEarningsPerClass: avgPerClass,
    commitmentPct: 92,
    achievements: [
      {
        id: 'ach-1',
        title: 'Consistent Teacher',
        detail: '100% live class attendance across the last 6 weeks.',
        icon: 'crown',
        earned: true,
      },
      {
        id: 'ach-2',
        title: 'High Engagement',
        detail: '94% average learner participation in live sessions.',
        icon: 'star',
        earned: true,
      },
      {
        id: 'ach-3',
        title: 'On-Time Delivery',
        detail: 'All assignments graded within 48 hours of due date.',
        icon: 'sparkle',
        earned: true,
      },
      {
        id: 'ach-4',
        title: '10+ Classes Taught',
        detail: 'Completed over 10 curriculum-aligned online classes.',
        icon: 'trophy',
        earned: true,
      },
    ],
    leaderboard: [
      { rank: 1, name: 'Dr. Grace Okello', subject: 'O-Level Physics', commitmentPct: 96, classesCount: 6 },
      { rank: 2, name: 'Sarah N.', subject: 'O-Level Mathematics', commitmentPct: 92, classesCount: classesCount, isMe: true },
      { rank: 3, name: 'Mr. David Kato', subject: 'O-Level Chemistry', commitmentPct: 90, classesCount: 5 },
      { rank: 4, name: 'Mrs. Esther Atim', subject: 'Form 3 English', commitmentPct: 88, classesCount: 4 },
    ],
  };
}

export interface RevenueMixSummary {
  readonly termTargetMinor: number;
  readonly goalProgressPct: number;
  readonly byosPct: number;
  readonly marketplacePct: number;
  readonly resourcesPct: number;
  readonly escrowItems: readonly EarningsTransaction[];
  readonly lastPayout: PayoutRecord | null;
}

export function buildRevenueMix(vm: EarningsViewModel): RevenueMixSummary {
  const total = Math.max(0, vm.summary.totalMinor);
  // Cleanly round a realistic term target (~18-25% above current total, rounded to nearest 500k)
  const rawTarget = Math.max(5_000_000, Math.ceil((total * 1.18) / 500_000) * 500_000);
  const goalProgressPct = total > 0 ? Math.min(100, Math.round((total / rawTarget) * 100)) : 0;

  const byosPct = sharePct(vm.summary.byosMinor, total);
  const marketPct = sharePct(vm.summary.marketplaceMinor, total);
  const resPct = Math.max(0, 100 - byosPct - marketPct);

  const escrowItems = vm.transactions.filter((t) => t.status === 'in_escrow').slice(0, 3);
  const lastPayout = vm.payouts[0] ?? null;

  return {
    termTargetMinor: rawTarget,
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
  };
}

export function fromMock(e: EarningsLedger): EarningsViewModel {
  const parse = (s: string) => parseNumericAmount(s);
  return {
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
    payouts: [
      {
        id: 1,
        provider: 'mtn',
        destination: '+256 772 123 456',
        amountMinor: 14500000,
        currency: 'UGX',
        status: 'completed',
        reference: 'PAY-2026-1001',
        createdAt: '2026-11-04T10:00:00Z',
      },
      {
        id: 2,
        provider: 'airtel',
        destination: '+256 751 987 654',
        amountMinor: 7000000,
        currency: 'UGX',
        status: 'completed',
        reference: 'PAY-2026-1114',
        createdAt: '2026-11-21T14:30:00Z',
      },
    ],
  };
}
