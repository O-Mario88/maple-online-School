import { type ApiRevenuePage, payoutReportCsv, revenueBooks, revenueLedgerCsv } from './revenue-data';

const SAMPLE_API: ApiRevenuePage = {
  batches: [
    { n: 1, id: 'ST-20261031-001', provider: 'Stripe', date: 'Oct 31, 2026', txns: 2348, gross: 485_200_000, fees: 14_556_000, escrow: 346_220_000, maple: 124_424_000, status: 'Settled' },
    { n: 7, id: 'PAY-20261025-001', provider: 'Paystack', date: 'Oct 25, 2026', txns: 1342, gross: 278_450_000, fees: 8_353_500, escrow: 200_484_000, maple: 69_612_500, status: 'Settling' },
  ],
  october: { gross: 2_482_150_000, fees: 74_463_000, escrow: 1_794_980_000, commission_rate: 24.7, marketplace_txns: 24_216, byos_txns: 616 },
  deltas: { gmv_pct: 28, net_pct: 32, escrow_pct: 24, txns_pct: 27 },
  breakdown: { months: ['May', 'Jun'], escrow: [0.52, 0.6], maple: [0.2, 0.22], fees: [0.09, 0.1], byos: [0.06, 0.06] },
  market_vs_byos: { months: ['May', 'Jun'], market: [0.85, 0.82], byos: [0.06, 0.06], commission: [41, 46] },
  methods: [
    { label: 'Mobile Money (MoMo)', pct: 42, color_key: 'blue' },
    { label: 'Card Payments (Stripe)', pct: 28, color_key: 'green' },
  ],
  revenue_tabs: ['Settlement Batches', 'Escrow & Teacher Liabilities', 'Maple Revenue Ledger', 'Teacher Payouts', 'Platform Fees', 'Transactions'],
  ranges: ['Oct 1 – Oct 31, 2026'],
};

describe('revenueBooks', () => {
  it('maps the Go API response onto RevenueDesk data and exports CSVs', () => {
    const { finance, ranges } = revenueBooks(SAMPLE_API);
    expect(finance.batches).toHaveLength(2);
    expect(finance.revenueStats[0].value).toBe('UGX 2.48B');
    expect(finance.revenueStats[1].value).toBe('UGX 612.7M');
    expect(finance.revenueStats[5].value).toBe('24,832');
    expect(ranges).toEqual(['Oct 1 – Oct 31, 2026']);

    const ledgerCsv = revenueLedgerCsv(finance.batches);
    expect(ledgerCsv).toContain('ST-20261031-001,Stripe');
    expect(ledgerCsv).toContain('PAY-20261025-001,Paystack');

    const payoutCsv = payoutReportCsv(finance.batches);
    expect(payoutCsv).toContain('Stripe,1,2348');
    expect(payoutCsv).toContain('Paystack,1,1342');
  });
});
