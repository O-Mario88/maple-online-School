/**
 * Maple's contracts from the Go API, as the design's Contracts page draws them: each contract as the design's row,
 * the six tiles with their changes on last year, the totals and lifecycle, the by-type ring in the design's order and
 * colours, the trend in millions, the day the statuses count from, and the register's CSV.
 */
import { Maple } from '@/constants/maple';

import { contractsBooks, contractsCsv } from './contracts-data';
import { CONTRACTS_API } from './contracts-sample';

describe('Maple’s contracts as the design’s page draws them', () => {
  const d = contractsBooks(CONTRACTS_API);

  it('turns each contract into the design’s row', () => {
    expect(d.contracts[0]).toEqual({
      id: 'CON-2026-0143', ref: 'SCH-00184', institution: 'Hope Valley Schools', type: 'Enterprise', value: 1_200_000_000,
      discount: 10, commissionRate: 3, start: '2026-02-09', end: '2029-02-08', billing: 'Annual', stage: 'Signed',
      milestone: 'Invoice (Q4)', milestoneDate: '2026-12-24', amended: false,
    });
    expect(d.contracts[3].amended).toBe(true);
    expect(d.today).toBe('2026-12-09');
  });

  it('draws the six tiles with their changes on last year', () => {
    expect(d.conStats.map((s) => [s.label, s.value, s.delta ?? null, s.down ?? false])).toEqual([
      ['Active Contracts', '142', '12.7%', false],
      ['Total Contract Value', 'UGX 8,760,000,000', null, false],
      ['Annual Contract Value (ACV)', 'UGX 4,920,000,000', '14.8%', false],
      ['Revenue (YTD)', 'UGX 3,486,750,000', '18.2%', false],
      ['Discounts Given', 'UGX 312,000,000', null, false],
      ['Commissions Due', 'UGX 148,600,000', null, false],
    ]);
    expect(d.conStats[4]).toMatchObject({ caption: '6.3% of ACV', valueTone: 'red' });
  });

  it('shows no change when there is nothing to compare with, and a fall as a fall', () => {
    const none = contractsBooks({ ...CONTRACTS_API, figures: { ...CONTRACTS_API.figures, last_year: { active: 0, acv_ugx: 0, revenue_ugx: 4_000_000_000 } } });
    expect(none.conStats[0].delta).toBeUndefined();
    expect(none.conStats[3]).toMatchObject({ delta: '12.8%', down: true });
  });

  it('keeps the totals, lifecycle, types and trend', () => {
    expect(d.conTotals).toEqual({
      contracts: 142, tcv: 8_760_000_000, acv: 4_920_000_000, discounts: 312_000_000, commissions: 148_600_000,
      lifecycle: { Draft: 8, Negotiation: 12, Active: 142, 'Renewal Due': 18, Expired: 6 },
    });
    expect(d.conByType).toEqual([
      { label: 'School Subscription', value: 58, color: Maple.blue },
      { label: 'Enterprise / Multi-School', value: 34, color: Maple.successText },
      { label: 'Content & Marketplace', value: 28, color: Maple.warning },
      { label: 'Service / Implementation', value: 22, color: Maple.blue },
    ]);
    expect(d.conTrend.labels).toEqual(['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(d.conTrend.billed.at(-1)).toBe(400);
    expect(d.conTrend.contracted.at(-1)).toBe(490);
  });

  it('writes the register as CSV, quoting what needs it', () => {
    const csv = contractsCsv(d.contracts, d.today ?? '').split('\n');
    expect(csv[0]).toBe('Contract,Reference,Institution,Type,Value (UGX),Discount (%),Commission (UGX),Start,End,Billing,Status,Next Milestone');
    expect(csv[1]).toBe('CON-2026-0143,SCH-00184,Hope Valley Schools,Enterprise,1200000000,10,36000000,2026-02-09,2029-02-08,Annual,Active,Invoice (Q4)');
    expect(csv).toHaveLength(5);
    expect(contractsCsv([{ ...d.contracts[0], institution: 'Hope, Valley "Schools"' }], '2026-12-09')).toContain('"Hope, Valley ""Schools"""');
  });
});
