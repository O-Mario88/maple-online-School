/**
 * Maple's contracts as GET /api/v1/command/contracts/ answers, for the Contracts page's tests: one long enterprise
 * contract, one expiring in 29 days, one in negotiation, and one that was ended after a discount change; with the
 * platform's figures (the design's, as the seeded database brings them forward), this year's revenue, last year's
 * figures and the ten months of billed and contracted value.
 */
import type { ContractsApi } from './contracts-data';

const at = (day: string) => `${day}T06:00:00Z`;
const MONTHS = ['03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const BILLED = [160, 180, 200, 230, 280, 290, 310, 350, 380, 400];
const CONTRACTED = [260, 290, 300, 330, 350, 380, 390, 420, 450, 490];
const M = 1_000_000;

export const CONTRACTS_API: ContractsApi = {
  as_of: '2026-12-09',
  contracts: [
    {
      number: 'CON-2026-0143', institution: 'Hope Valley Schools', reference: 'SCH-00184', type: 'Enterprise',
      value_ugx: 1_200_000_000, acv_ugx: 400_000_000, discount_pct: 10, discount_ugx: 40_000_000, discount_approved_by: '',
      commission_pct: 3, commission_ugx: 36_000_000, starts_on: '2026-02-09', ends_on: '2029-02-08', days_left: 792,
      billing: 'Annual', stage: 'Signed', status: 'Active', milestone: 'Invoice (Q4)', milestone_on: '2026-12-24', end_reason: '',
      amended: false, account_manager: '', contact_email: 'accounts@hopevalleyschools.school.test',
      events: [
        { by: 'Mary N.', kind: 'stage', action: 'Signed', at: at('2026-02-01') },
        { by: 'Mary N.', kind: 'created', action: 'Drafted: Enterprise, UGX 1,200,000,000 over 3 years', at: at('2026-01-10') },
      ],
    },
    {
      number: 'CON-2024-0037', institution: 'Lakeside Learning Trust', reference: 'SCH-00677', type: 'Enterprise',
      value_ugx: 780_000_000, acv_ugx: 390_000_000, discount_pct: 15, discount_ugx: 58_500_000, discount_approved_by: '',
      commission_pct: 3, commission_ugx: 23_400_000, starts_on: '2025-01-08', ends_on: '2027-01-07', days_left: 29,
      billing: 'Annual', stage: 'Signed', status: 'Expiring', milestone: 'Renewal', milestone_on: '2027-01-07', end_reason: '',
      amended: false, account_manager: '', contact_email: 'accounts@lakesidelearningtrust.school.test', events: [],
    },
    {
      number: 'CON-2026-0151', institution: 'Kampala Parents School', reference: 'SCH-00912', type: 'School Plan',
      value_ugx: 210_000_000, acv_ugx: 210_000_000, discount_pct: 6, discount_ugx: 12_600_000, discount_approved_by: '',
      commission_pct: 3, commission_ugx: 6_300_000, starts_on: '2027-02-09', ends_on: '2028-02-08', days_left: 426,
      billing: 'Termly', stage: 'Negotiation', status: 'Negotiation', milestone: 'Agree terms', milestone_on: '', end_reason: '',
      amended: false, account_manager: '', contact_email: '', events: [],
    },
    {
      number: 'CON-2026-0085', institution: "St. Mark's College", reference: 'SCH-00211', type: 'Content License',
      value_ugx: 240_000_000, acv_ugx: 240_000_000, discount_pct: 18, discount_ugx: 43_200_000, discount_approved_by: 'Edwin O.',
      commission_pct: 3, commission_ugx: 7_200_000, starts_on: '2026-02-23', ends_on: '2027-02-22', days_left: 75,
      billing: 'Annual', stage: 'Terminated', status: 'Terminated', milestone: '', milestone_on: '', end_reason: 'The school merged with another trust',
      amended: true, account_manager: 'Edwin O.', contact_email: '',
      events: [
        { by: 'Edwin O.', kind: 'ended', action: 'Ended: The school merged with another trust', at: at('2026-12-01') },
        { by: 'Edwin O.', kind: 'discount', action: 'Discount changed from 0% to 18%, approved by Edwin O.', at: at('2026-06-03') },
      ],
    },
  ],
  figures: {
    active: 142, tcv_ugx: 8_760_000_000, acv_ugx: 4_920_000_000, discounts_ugx: 312_000_000, commissions_ugx: 148_600_000,
    lifecycle: { draft: 8, negotiation: 12, active: 142, renewal_due: 18, expired: 6 },
    by_type: [
      { type: 'Enterprise', count: 34 },
      { type: 'School Plan', count: 58 },
      { type: 'Content License', count: 28 },
      { type: 'Service', count: 22 },
    ],
    revenue_ugx: 3_486_750_000,
    last_year: { active: 126, acv_ugx: 4_285_714_286, revenue_ugx: 2_949_873_096 },
  },
  trend: MONTHS.map((m, i) => ({ period: `2026-${m}`, billed_ugx: BILLED[i] * M, contracted_ugx: CONTRACTED[i] * M })),
};
