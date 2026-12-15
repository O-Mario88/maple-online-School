/**
 * Maple's contracts with schools (GET /api/v1/command/contracts/) as the design's Contracts page draws them: each
 * contract as the design's row, the six tiles with their changes on last year, the platform's totals and lifecycle,
 * the by-type ring in the design's order and colours, the ten months of billed and contracted value in millions, and
 * the day the statuses count from. The API's figures already include what the platform brought forward from before
 * the contracts held here. Amounts are whole shillings.
 */
import { Maple } from '@/constants/maple';
import type { ContractLine, ContractsBooks } from '@/features/command/finance/ContractsViews';
import { num, ugx } from '@/features/command/finance/FinParts';
import type { Kpi } from '@/features/command/kit/CmdParts';
import { commission, contractStatus } from '@/features/command/logic/contracts';
import type { components } from '@/lib/api/schema';

export type ContractsApi = components['schemas']['MapleContracts'];
export type ApiContract = components['schemas']['MapleContract'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MILLION = 1_000_000;
/** The design's ring: its labels and colours for the API's contract types, in its order. */
const RING: readonly { type: ApiContract['type']; label: string; color: string }[] = [
  { type: 'School Plan', label: 'School Subscription', color: Maple.blue },
  { type: 'Enterprise', label: 'Enterprise / Multi-School', color: Maple.successText },
  { type: 'Content License', label: 'Content & Marketplace', color: Maple.warning },
  { type: 'Service', label: 'Service / Implementation', color: Maple.blue },
];

export function contractRow(c: ApiContract): ContractLine {
  return {
    id: c.number,
    ref: c.reference,
    institution: c.institution,
    type: c.type,
    value: c.value_ugx,
    discount: c.discount_pct,
    commissionRate: c.commission_pct,
    start: c.starts_on,
    end: c.ends_on,
    billing: c.billing,
    stage: c.stage,
    milestone: c.milestone,
    milestoneDate: c.milestone_on,
    amended: c.amended,
  };
}

/** The change on last year as the tile shows it ("12.7%", turned down for a fall); none without last year's figure. */
function change(now: number, before: number): Pick<Kpi, 'delta' | 'down'> {
  if (!before) return {};
  const pct = ((now - before) / before) * 100;
  return pct < 0 ? { delta: `${Math.abs(pct).toFixed(1)}%`, down: true } : { delta: `${pct.toFixed(1)}%` };
}

const millions = (n: number) => Math.round(n / (MILLION / 10)) / 10;

export function contractsBooks(api: ContractsApi): ContractsBooks {
  const f = api.figures;
  const before = f.last_year;
  const conStats: Kpi[] = [
    { label: 'Active Contracts', value: num(f.active), ...change(f.active, before.active), icon: 'doc', tone: 'blue' },
    { label: 'Total Contract Value', value: ugx(f.tcv_ugx), icon: 'layers', tone: 'green' },
    { label: 'Annual Contract Value (ACV)', value: ugx(f.acv_ugx), ...change(f.acv_ugx, before.acv_ugx), icon: 'calendar', tone: 'orange' },
    { label: 'Revenue (YTD)', value: ugx(f.revenue_ugx), ...change(f.revenue_ugx, before.revenue_ugx), icon: 'wallet', tone: 'green' },
    {
      label: 'Discounts Given',
      value: ugx(f.discounts_ugx),
      caption: `${f.acv_ugx ? ((f.discounts_ugx / f.acv_ugx) * 100).toFixed(1) : '0.0'}% of ACV`,
      icon: 'ticket',
      tone: 'red',
      valueTone: 'red',
    },
    { label: 'Commissions Due', value: ugx(f.commissions_ugx), icon: 'percent', tone: 'orange' },
  ];
  const l = f.lifecycle;
  return {
    contracts: api.contracts.map(contractRow),
    conStats,
    conTotals: {
      contracts: f.active,
      tcv: f.tcv_ugx,
      acv: f.acv_ugx,
      discounts: f.discounts_ugx,
      commissions: f.commissions_ugx,
      lifecycle: { Draft: l.draft, Negotiation: l.negotiation, Active: l.active, 'Renewal Due': l.renewal_due, Expired: l.expired },
    },
    conByType: RING.map((r) => ({ label: r.label, value: f.by_type.find((x) => x.type === r.type)?.count ?? 0, color: r.color })),
    conTrend: {
      labels: api.trend.map((m) => MONTHS[Number(m.period.slice(5, 7)) - 1] ?? m.period),
      billed: api.trend.map((m) => millions(m.billed_ugx)),
      contracted: api.trend.map((m) => millions(m.contracted_ugx)),
    },
    today: api.as_of,
  };
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The contract register as CSV, with each contract's status on the day. */
export function contractsCsv(rows: readonly ContractLine[], today: string): string {
  const lines = rows.map((c) =>
    [c.id, c.ref, c.institution, c.type, c.value, c.discount, commission(c), c.start, c.end, c.billing, contractStatus(c, today), c.milestone].map(cell).join(','),
  );
  return ['Contract,Reference,Institution,Type,Value (UGX),Discount (%),Commission (UGX),Start,End,Billing,Status,Next Milestone', ...lines].join('\n');
}
