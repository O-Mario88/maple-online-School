import {
  buildEarningsCsv,
  buildImpactMetrics,
  buildRevenueMix,
  filterTransactions,
  formatMoney,
  formatShortMillions,
  parseNumericAmount,
  sharePct,
  type EarningsTransaction,
  type EarningsViewModel,
  fromMock,
} from './earnings-data';
import { earningsLedger } from '@/mock/teacher-earnings';

describe('earnings-data', () => {
  it('formats UGX money, short millions, and shares accurately', () => {
    expect(formatMoney(4820000)).toBe('UGX 4,820,000');
    expect(formatShortMillions(2400000)).toBe('2.4M');
    expect(formatShortMillions(480000)).toBe('480k');
    expect(sharePct(540, 1000)).toBe(54);
    expect(sharePct(100, 0)).toBe(0);
    expect(parseNumericAmount('4,830,000')).toBe(4830000);
  });

  it('filters transactions by source type, escrow status, and search query', () => {
    const rows: EarningsTransaction[] = [
      {
        id: 1,
        sourceType: 'byos_class',
        description: 'O-Level Mathematics (1-on-1)',
        studentCount: 1,
        amountMinor: 240000,
        currency: 'UGX',
        status: 'completed',
        earnedAt: '2026-12-05T10:00:00Z',
      },
      {
        id: 2,
        sourceType: 'marketplace_class',
        description: 'Problem Solving Masterclass',
        studentCount: 15,
        amountMinor: 1050000,
        currency: 'UGX',
        status: 'in_escrow',
        earnedAt: '2026-12-01T10:00:00Z',
      },
    ];
    expect(filterTransactions(rows, 'all', '')).toHaveLength(2);
    expect(filterTransactions(rows, 'in_escrow', '')).toHaveLength(1);
    expect(filterTransactions(rows, 'byos_class', '')[0].id).toBe(1);
    expect(filterTransactions(rows, 'all', 'masterclass')[0].id).toBe(2);
  });

  it('exports earnings rows to valid CSV', () => {
    const csv = buildEarningsCsv([
      {
        id: 1,
        sourceType: 'byos_class',
        description: 'Algebra Cohort',
        studentCount: 12,
        amountMinor: 720000,
        currency: 'UGX',
        status: 'completed',
        earnedAt: '2026-12-05T10:00:00Z',
      },
    ]);
    expect(csv).toContain('Date,Type,Description,Learners,Amount,Currency,Status');
    expect(csv).toContain('"BYOS Class","Algebra Cohort",12,720000,UGX,Completed');
  });

  it('derives teaching impact, commitment meter, achievements, and leaderboard', () => {
    const vm: EarningsViewModel = {
      range: '30d',
      summary: {
        currency: 'UGX',
        periodLabel: 'Oct 1, 2026 – Oct 31, 2026',
        totalMinor: 6720000,
        growthPct: 18,
        byosMinor: 3720000,
        marketplaceMinor: 2400000,
        resourcesMinor: 600000,
        escrowMinor: 1530000,
        escrowCount: 2,
        unlockedMinor: 4820000,
        lifetimeMinor: 27850000,
        withdrawnMinor: 21500000,
        resourcesSold: 7,
      },
      monthlyBars: [],
      transactions: [],
      payoutMethods: [],
      payouts: [],
    };
    const impact = buildImpactMetrics(vm, 4, 102);
    expect(impact.classesTaught).toBe(4);
    expect(impact.learnersReached).toBe(102);
    expect(impact.avgEarningsPerClass).toBe(1680000);
    // Resources sold are counted, not made up.
    expect(impact.resourcesSold).toBe(7);
    expect(buildImpactMetrics(vm, 0, 0)).toMatchObject({ classesTaught: 0, learnersReached: 0, avgEarningsPerClass: 0 });
    expect(impact.commitmentPct).toBeGreaterThanOrEqual(80);
    expect(impact.achievements).toHaveLength(4);
    expect(impact.leaderboard.find((t) => t.isMe)?.name).toBe('Sarah N.');

    const mix = buildRevenueMix(vm);
    expect(mix.termTargetMinor).toBeGreaterThan(vm.summary.totalMinor);
    expect(mix.goalProgressPct).toBeGreaterThan(50);
    expect(mix.byosPct + mix.marketplacePct + mix.resourcesPct).toBe(100);
  });

  it("draws the sample's classes, learners and resources sold from the sample", () => {
    const vm = fromMock(earningsLedger);
    expect(vm.summary.resourcesSold).toBe(18);
    expect(buildImpactMetrics(vm, earningsLedger.classesCount, earningsLedger.learnersCount)).toMatchObject({
      classesTaught: 4,
      learnersReached: 102,
      resourcesSold: 18,
    });
  });
});
