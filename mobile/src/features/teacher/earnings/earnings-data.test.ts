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
  type TeacherEarningsApiResponse,
  fromApi,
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

  const apiDashboard = (overrides: Partial<TeacherEarningsApiResponse> = {}): TeacherEarningsApiResponse => ({
    range: '30d',
    summary: {
      currency: 'UGX',
      period_label: 'Oct 1, 2026 – Oct 31, 2026',
      total_minor: 6720000,
      growth_pct: 18,
      byos_minor: 3720000,
      marketplace_minor: 2400000,
      resources_minor: 600000,
      escrow_minor: 1530000,
      escrow_count: 2,
      unlocked_minor: 4820000,
      lifetime_minor: 27850000,
      withdrawn_minor: 21500000,
      resources_sold: 7,
    },
    monthly_bars: [],
    transactions: [],
    payout_methods: [],
    payouts: [],
    impact: {
      commitment_pct: 64,
      live_held: 3,
      live_scheduled: 4,
      live_pct: 75,
      engagement_pct: 67,
      graded: 2,
      graded_on_time: 1,
      on_time_pct: 50,
      classes_taught: 12,
      rank: 2,
      peers: 3,
      achievements: [
        { id: 'consistent', title: 'Consistent Teacher', detail: '3 of 4 live classes held in the last 6 weeks.', icon: 'crown', earned: false },
        { id: 'classes', title: '10+ Classes Taught', detail: '12 live classes taught so far.', icon: 'trophy', earned: true },
      ],
      leaderboard: [
        { rank: 1, name: 'Peter Okot', subject: 'S2 Physics', commitment_pct: 100, classes_count: 2, is_me: false },
        { rank: 2, name: 'Sarah N.', subject: 'O-Level Mathematics', commitment_pct: 64, classes_count: 4, is_me: true },
        { rank: 3, name: 'New Teacher', subject: '', commitment_pct: null, classes_count: 1, is_me: false },
      ],
    },
    settings: { term_target_minor: 8000000, auto_withdraw: true, payout_alerts: true, escrow_alerts: false },
    ...overrides,
  });

  it("measures the teacher's commitment, achievements and leaderboard from their records", () => {
    const vm = fromApi(apiDashboard());
    const impact = buildImpactMetrics(vm, 4, 102);
    expect(impact).toMatchObject({ classesTaught: 4, learnersReached: 102, avgEarningsPerClass: 1680000, resourcesSold: 7 });
    expect(buildImpactMetrics(vm, 0, 0)).toMatchObject({ classesTaught: 0, learnersReached: 0, avgEarningsPerClass: 0 });
    expect(impact.commitmentPct).toBe(64);
    expect(impact.band).toBe('Fair');
    expect(impact.standing).toBe("You're ranked 2 of 3 teachers at your school over the last 6 weeks.");
    expect(impact.commitInfo).toBe(
      'Score combines live session attendance (75%), learner engagement (67%), and on-time assignment grading (50%) over the last 6 weeks.',
    );
    expect(impact.achievements.map((a) => [a.title, a.earned])).toEqual([
      ['Consistent Teacher', false],
      ['10+ Classes Taught', true],
    ]);
    expect(impact.leaderboard.map((r) => [r.name, r.commitmentPct, !!r.isMe])).toEqual([
      ['Peter Okot', 100, false],
      ['Sarah N.', 64, true],
      ['New Teacher', null, false],
    ]);
    expect(impact.boardTitle).toBe('Top Committed Teachers · Last 6 Weeks');
    expect(impact.boardNote).toContain('across your school');
  });

  it('says so when there is nothing to measure yet', () => {
    const base = apiDashboard();
    const impact = buildImpactMetrics(
      fromApi({
        ...base,
        impact: { ...base.impact, commitment_pct: null, live_pct: null, engagement_pct: null, on_time_pct: null, rank: 1, peers: 1 },
      }),
      0,
      0,
    );
    expect(impact.commitmentPct).toBeNull();
    expect(impact.band).toBe('Not yet measured');
    expect(impact.standing).toBe('Hold live classes or mark work to get a commitment score.');
    expect(impact.commitInfo).toContain('live session attendance (none yet)');
  });

  it("measures the term goal against the teacher's own target", () => {
    const vm = fromApi(apiDashboard());
    expect(vm.settings).toEqual({ termTargetMinor: 8000000, autoWithdraw: true, payoutAlerts: true, escrowAlerts: false });
    const mix = buildRevenueMix(vm);
    expect(mix.termTargetMinor).toBe(8000000);
    expect(mix.goalProgressPct).toBe(84);
    expect(mix.byosPct + mix.marketplacePct + mix.resourcesPct).toBe(100);

    const unset = buildRevenueMix(fromApi(apiDashboard({ settings: { term_target_minor: null, auto_withdraw: false, payout_alerts: true, escrow_alerts: true } })));
    expect(unset.termTargetMinor).toBeNull();
    expect(unset.goalProgressPct).toBe(0);
  });

  it("keeps the design's sample commitment, texts and goal in the sample build", () => {
    const vm = fromMock(earningsLedger);
    const impact = buildImpactMetrics(vm, earningsLedger.classesCount, earningsLedger.learnersCount);
    expect(impact.commitmentPct).toBe(92);
    expect(impact.band).toBe('Excellent!');
    expect(impact.standing).toContain('top 10%');
    expect(impact.boardTitle).toBe('Top Committed Teachers · Term 3');
    expect(impact.leaderboard.find((t) => t.isMe)?.name).toBe('Sarah N.');
    expect(buildRevenueMix(vm).termTargetMinor).toBeGreaterThan(vm.summary.totalMinor);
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
