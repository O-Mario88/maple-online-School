import { monthOfRange, niceMax, revenueBooks, type RevenueApi } from './revenue-data';

const totals = (gross: number, fees: number, escrow: number, maple: number, transactions: number, byos = 0, byosTxns = 0): RevenueApi['totals'] => ({
  gross,
  fees,
  refunds: 0,
  escrow,
  maple,
  transactions,
  byos_gross: byos,
  byos_transactions: byosTxns,
});

const months = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];

const api: RevenueApi = {
  as_of: '2026-12-14',
  month: '2026-10',
  months: ['2026-12', '2026-10'],
  batches: [
    { reference: 'ST-20261031-001', provider: 'Stripe', day: '2026-10-31', transactions: 2348, gross: 485_200_000, fees: 14_556_000, refunds: 0, escrow: 346_220_000, maple: 124_424_000, status: 'Settled' },
    { reference: 'MOMO-20261028-001', provider: 'MTN MoMo', day: '2026-10-28', transactions: 3240, gross: 612_800_000, fees: 18_384_000, refunds: 0, escrow: 441_840_000, maple: 152_576_000, status: 'Settling' },
    { reference: 'MOMO-20261024-001', provider: 'Airtel Money', day: '2026-10-24', transactions: 1978, gross: 352_600_000, fees: 10_578_000, refunds: 0, escrow: 253_872_000, maple: 88_150_000, status: 'Mismatch' },
  ],
  totals: totals(2_482_150_000, 74_463_000, 1_794_980_000, 612_707_000, 24_216, 100_000_000, 616),
  previous: totals(1_939_000_000, 60_000_000, 1_447_000_000, 432_000_000, 19_553),
  history: months.map((month, i) =>
    i === 11
      ? { month, gross: 2_482_150_000, fees: 74_463_000, escrow: 1_794_980_000, maple: 612_707_000, byos: 100_000_000 }
      : { month, gross: 1_000_000_000, fees: 50_000_000, escrow: 600_000_000, maple: 350_000_000, byos: 0 },
  ),
};

describe('the Revenue page on the API', () => {
  const books = revenueBooks(api);

  it('lists the month’s batches as the design’s rows, numbered in order', () => {
    expect(books.batches.map((b) => [b.n, b.id, b.provider, b.date, b.status])).toEqual([
      [1, 'ST-20261031-001', 'Stripe', 'Oct 31, 2026', 'Settled'],
      [2, 'MOMO-20261028-001', 'MTN MoMo', 'Oct 28, 2026', 'Settling'],
      [3, 'MOMO-20261024-001', 'Airtel Money', 'Oct 24, 2026', 'Mismatch'],
    ]);
    expect(books.batches[0]).toMatchObject({ txns: 2348, gross: 485_200_000, fees: 14_556_000, escrow: 346_220_000, maple: 124_424_000 });
  });

  it('draws the tiles from the month’s totals with the change since last month', () => {
    expect(books.revenueStats.map((k) => [k.label, k.value, k.delta ?? null])).toEqual([
      ['Total GMV', 'UGX 2.48B', '28%'],
      ['Maple Net Revenue', 'UGX 612.7M', '42%'],
      ['Teacher Escrow Liability', 'UGX 1.79B', '24%'],
      ['Marketplace Commission', 'UGX 612.7M', null],
      ['BYOS Revenue (0%)', 'UGX 0', null],
      ['Total Transactions', '24,216', '24%'],
    ]);
  });

  it('sums the month for the summary panel, with Maple’s commission rate', () => {
    expect(books.month).toEqual({ label: 'Oct 2026', gross: 2_482_150_000, fees: 74_463_000, escrow: 1_794_980_000, net: 612_707_000, commissionRate: 24.7, marketplaceTxns: 24_216, byosTxns: 616 });
    expect(books.gmv).toBe('UGX 2.48B');
  });

  it('charts twelve months in billions, scaled to fit', () => {
    expect(books.breakdown.months).toHaveLength(12);
    expect(books.breakdown.months.slice(-2)).toEqual(['Sep', 'Oct']);
    expect(books.breakdown.escrow.at(-1)).toBeCloseTo(1.79498);
    expect(books.breakdown.byos.at(-1)).toBeCloseTo(0.1);
    expect(books.marketVsByos.commission.at(-1)).toBe(25);
    expect(books.breakdownMax).toBe(3);
  });

  it('shares the month’s money out by payment method', () => {
    expect(books.methods.map((m) => [m.label, m.pct])).toEqual([
      ['Mobile Money (MoMo)', 67],
      ['Card Payments (Stripe)', 33],
    ]);
  });

  it('offers each month with batches as a date range', () => {
    expect(books.ranges).toEqual(['Dec 1, 2026 – Dec 31, 2026', 'Oct 1, 2026 – Oct 31, 2026']);
    expect(books.range).toBe('Oct 1, 2026 – Oct 31, 2026');
    expect(monthOfRange('Oct 1, 2026 – Oct 31, 2026')).toBe('2026-10');
  });

  it('rounds a chart’s top up to a tidy step', () => {
    expect(niceMax(2.35)).toBe(2.5);
    expect(niceMax(0.12)).toBe(0.125);
    expect(niceMax(0)).toBe(1);
  });
});
