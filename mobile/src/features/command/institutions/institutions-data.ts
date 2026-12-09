/**
 * Maple's institutions page (GET /api/v1/command/institutions/) as the design's Institutions & School Onboarding
 * Pipeline draws it: the schools as the design's rows, numbered in the API's order, with renewals and last activity
 * as the sample writes them; each tile's change from last month; the growth trend's months by name; this quarter's
 * funnel; and the bottom-up opportunities by country with their growth. The API's figures already include what
 * Maple brought forward from before its records.
 */
import type { InstitutionsDesign } from '@/features/command/views/InstitutionsViews';
import { COUNTRIES, type Plan, type Stage } from '@/features/command/logic/institutions';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { components } from '@/lib/api/schema';
import type { SchoolRow } from '@/mock/command-center/institutions';

export type InstitutionsApi = components['schemas']['InstitutionsPage'];
type Figures = components['schemas']['SchoolFigures'];

const KAMPALA = 'Africa/Kampala';

/** The tiles the design gives a change from last month, with the measure each counts and its caption. */
const TILES: readonly { label: string; measure: keyof Figures; caption: string }[] = [
  { label: 'Total Registered Schools', measure: 'schools', caption: 'from last month' },
  { label: 'Active Tenants', measure: 'active', caption: 'with active subscription' },
  { label: 'Bottom-Up Opportunities', measure: 'bottom_up', caption: '≥ 3 active teachers' },
  { label: 'Enterprise Contracts', measure: 'enterprise', caption: 'negotiation / signed' },
  { label: 'Onboarding (In Progress)', measure: 'onboarding', caption: 'schools in pipeline' },
];

/** This quarter's funnel as the design labels and colours it, in the API's step order. */
const FUNNEL: readonly { step: InstitutionsApi['funnel'][number]['step']; label: string; sub: string; color: string }[] = [
  { step: 'qualified', label: 'Bottom-Up Qualified', sub: '≥ 3 active teachers', color: Maple.blueLine },
  { step: 'contacted', label: 'Contacted', sub: 'Outreach initiated', color: Maple.success },
  { step: 'negotiation', label: 'In Negotiation', sub: 'Demo / Proposal sent', color: Maple.blueLine },
  { step: 'signed', label: 'Contract Signed', sub: 'Pending setup', color: Palette.yellow400b },
  { step: 'onboarding', label: 'Onboarding', sub: 'Setup in progress', color: Palette.red300e },
  { step: 'active', label: 'Active Tenant', sub: 'Completed', color: Maple.blueLine },
];

const WINDOWS = ['Last 12 Months', 'Last 6 Months'];
const REGIONS_FILTER = ['All Regions', 'East Africa', 'West Africa', 'Southern Africa'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A day in Kampala as the sample writes it ("Oct 18, 2026"), or "Today". */
function lastActivity(iso: string, today: string): string {
  const at = new Date(iso);
  if (at.toLocaleDateString('en-CA', { timeZone: KAMPALA }) === today) return 'Today';
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: KAMPALA });
}

/** A renewal date ("2027-01-01") as the sample writes it ("Jan 2027"). */
function renewalMonth(date: string): string | undefined {
  if (!date) return undefined;
  return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

function schoolRow(s: InstitutionsApi['schools'][number], n: number, today: string): SchoolRow {
  const row: SchoolRow = {
    n: n + 1,
    id: s.reference,
    name: s.name,
    city: s.city || (COUNTRIES[s.country_code] ?? s.country_code),
    flag: s.country_code,
    teachers: s.teachers,
    students: s.students,
    stage: s.stage as Stage,
    plan: s.plan as Plan,
    owner: s.owner,
    last: lastActivity(s.last_activity_at, today),
    color: s.colour,
  };
  const renewal = renewalMonth(s.renewal);
  return renewal ? { ...row, renewal } : row;
}

/** A tile's change from last month as the sample writes it ("24%"), and whether it fell. */
function change(pct: number): { delta: string; down?: boolean } {
  return pct < 0 ? { delta: `${Math.abs(pct)}%`, down: true } : { delta: `${pct}%` };
}

/** A country's growth as the sample writes it ("+42%"). */
const growthText = (pct: number) => (pct < 0 ? `-${Math.abs(pct)}%` : `+${pct}%`);

export function institutionsDesign(api: InstitutionsApi): InstitutionsDesign {
  const reached = new Map(api.funnel.map((f) => [f.step, f.schools]));
  return {
    schools: api.schools.map((s, n) => schoolRow(s, n, api.as_of)),
    quota: api.quota,
    kpiExtras: Object.fromEntries(TILES.map((t) => [t.label, { ...change(api.changes[t.measure]), caption: t.caption }])),
    growth: {
      months: api.growth.months.map((m) => MONTHS[Number(m.slice(5, 7)) - 1]),
      total: api.growth.total,
      active: api.growth.active,
      bottomUp: api.growth.bottom_up,
      enterprise: api.growth.enterprise,
      windows: WINDOWS,
    },
    funnel: FUNNEL.map((f) => ({ label: f.label, sub: f.sub, value: reached.get(f.step) ?? 0, color: f.color })),
    regionsFilter: REGIONS_FILTER,
    byRegion: api.regions.map((r) => ({ country: COUNTRIES[r.code] ?? r.code, code: r.code, schools: r.schools, growth: growthText(r.growth) })),
  };
}

const CSV_HEAD = ['Reference', 'School', 'Location', 'Teachers', 'Students', 'Stage', 'Plan', 'Renewal', 'Owner', 'Last activity'];

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The schools listed, as a CSV file's text. */
export function institutionsCsv(rows: readonly SchoolRow[]): string {
  const lines = rows.map((s) => [s.id, s.name, s.city, s.teachers, s.students, s.stage, s.plan, s.renewal ?? '', s.owner, s.last].map(cell).join(','));
  return [CSV_HEAD.join(','), ...lines].join('\n');
}
