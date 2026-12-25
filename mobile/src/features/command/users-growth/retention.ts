/** Users & Growth › Retention: what the page says about the API's answer, its filters and its charts' scales. */
import type { components } from '@/lib/api/schema';

import { CHANNELS, countryName, type Days, MONTHS, num, ROLE_NAMES } from './usersGrowth';

type Schemas = components['schemas'];
export type Retention = Schemas['CommandRetention'];
export type RetentionRates = Schemas['CommandRetentionRates'];
export type Cohort = RetentionRates['cohorts'][number];
export type TrialPoint = RetentionRates['trial']['points'][number];
type Reason = RetentionRates['reasons'][number]['key'];

export type Basis = 'signup' | 'lesson' | 'paid';
export type By = 'week' | 'month';
export type Span = 'reached' | 'newest' | 'all';

/** What the page is narrowed to (an empty string is "all") and how its cohorts are made up. */
export interface Cut {
  role: string;
  country: string;
  context: string;
  source: string;
  plan: string;
  basis: Basis;
  by: By;
  span: Span;
}
export const START_CUT: Cut = { role: '', country: '', context: '', source: '', plan: '', basis: 'signup', by: 'week', span: 'reached' };
type FilterKey = 'role' | 'country' | 'context' | 'source' | 'plan';

interface Option {
  key: string;
  label: string;
}
export interface CutFilter {
  key: FilterKey;
  label: string;
  all: string;
  options: readonly Option[];
}

const optionsOf = (names: Readonly<Record<string, string>>): Option[] => Object.entries(names).map(([key, label]) => ({ key, label }));

/** The five filters; the countries are those anyone has signed up from. */
export function cutFilters(countries: readonly string[]): CutFilter[] {
  return [
    { key: 'role', label: 'Role', all: 'All roles', options: optionsOf({ ...ROLE_NAMES, institution: 'School admin' }) },
    { key: 'country', label: 'Country', all: 'All countries', options: countries.map((c) => ({ key: c, label: countryName(c) })) },
    { key: 'context', label: 'Context', all: 'All contexts', options: optionsOf({ school: 'In a school', independent: 'Independent' }) },
    { key: 'source', label: 'Source', all: 'All sources', options: Object.entries(CHANNELS).map(([key, c]) => ({ key, label: c.label })) },
    { key: 'plan', label: 'Plan', all: 'All plans', options: optionsOf({ trial: 'Free trial', free: 'Free', premium: 'Premium', school: 'School plan' }) },
  ];
}
/** The filters a phone or tablet has room for. */
export const PHONE_CUTS: readonly FilterKey[] = ['role', 'plan'];

/** The cut as the API takes it: "all" is left out. */
export function cutQuery(c: Cut) {
  return {
    role: (c.role || undefined) as Schemas['CommandUserRow']['role'] | undefined,
    region: c.country || undefined,
    context: (c.context || undefined) as 'school' | 'independent' | undefined,
    source: (c.source || undefined) as 'direct' | 'school_link' | 'referral_code' | 'search' | 'other' | undefined,
    plan: (c.plan || undefined) as Schemas['CommandUserRow']['plan'] | undefined,
    basis: c.basis,
    by: c.by,
    span: c.span,
  };
}
export const isNarrowed = (c: Cut) => c.role !== '' || c.country !== '' || c.context !== '' || c.source !== '' || c.plan !== '';

/** What a cohort is counted from: its filter's name, its choice in the menu, and the word before "week". */
export const BASES: Readonly<Record<Basis, { label: string; pick: string; word: string }>> = {
  signup: { label: 'Signup date', pick: 'By signup date', word: 'signup' },
  lesson: { label: 'First lesson', pick: 'By first completed lesson', word: 'first lesson' },
  paid: { label: 'First payment', pick: 'By first paid subscription', word: 'first payment' },
};
const SPANS: readonly { key: Span; pick: (by: By) => string }[] = [
  { key: 'reached', pick: (by) => `${by === 'week' ? 'Weeks' : 'Months'} that reached day 30` },
  { key: 'newest', pick: (by) => `Newest ${by}s` },
  { key: 'all', pick: (by) => `Every ${by} on record` },
];
/** The date filter's menu: what cohorts are counted from, then which of them to show. */
export const cohortPicks = (by: By): Option[] => [...Object.entries(BASES).map(([key, b]) => ({ key, label: b.pick })), ...SPANS.map((x) => ({ key: x.key, label: x.pick(by) }))];
export const cohortPick = (key: string): Partial<Cut> => (key in BASES ? { basis: key as Basis } : { span: key as Span });

export const DAY_NAMES = ['D1', 'D7', 'D14', 'D30', 'D60', 'D90', 'Term 2'];

const parts = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return { year: y, month: MONTHS[m - 1], day: d };
};
/** "2024-12-02" as "Dec 2, 2024". */
export function longDay(day: string): string {
  const p = parts(day);
  return `${p.month} ${p.day}, ${p.year}`;
}
export const cohortName = (c: Cohort, by: By) => (by === 'week' ? longDay(c.start) : `${parts(c.start).month} ${parts(c.start).year}`);
/** A cohort as a phone's row has room for it: "30 Dec", or "Dec" for a month. */
export const cohortShort = (c: Cohort, by: By) => (by === 'week' ? `${parts(c.start).day} ${parts(c.start).month}` : parts(c.start).month);
/** The days the shown cohorts cover, the newest cohort being first. */
export const cohortRange = (cohorts: readonly Cohort[]) => (cohorts.length ? `${longDay(cohorts.at(-1)!.start)} – ${longDay(cohorts[0].end)}` : 'No dates yet');

/** The rows a table opens with; the rest wait behind a button. */
export const FIRST_ROWS = 7;

const CHURN: Readonly<Record<Days, string>> = { '7d': 'Weekly churn', '30d': 'Monthly churn', '90d': '90-day churn' };
export const churnName = (d: Days) => CHURN[d];
export const netText = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;
/** "(+6 pp)", or '' with nothing earlier to compare. */
export const points = (change: number | null) => (change === null ? '' : `${change >= 0 ? '+' : '−'}${Math.abs(change)} pp`);

export const REASONS: Readonly<Record<Exclude<Reason, ''>, { label: string; phone: string }>> = {
  class: { label: 'Never joined a class', phone: 'Never joined a class' },
  assignment: { label: 'Stalled assignment', phone: 'Stalled after assignment' },
  checkout: { label: 'Checkout (payment)', phone: 'Payment checkout' },
  access: { label: 'Connectivity (access)', phone: 'Connectivity' },
};
/** The reasons something points to, the commonest first; those who left with no sign why have no row. */
export const knownReasons = (r: RetentionRates['reasons']) =>
  r.filter((x): x is typeof x & { key: Exclude<Reason, ''> } => x.key !== '').toSorted((a, b) => b.people - a.people);

const TERM_MONTHS = ['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec'];
export const termMonths = (term: number) => TERM_MONTHS[term - 1];

const MOST_PARTS = 6;
/** A percentage axis around the figures, at least `least` points tall and in steps of `step` or of 10 or 20 if that is too many. */
export function shareAxis(values: readonly number[], step: number, least: number): { low: number; high: number; ticks: number[] } {
  const [min, max] = values.length ? [Math.min(...values), Math.max(...values)] : [0, 100];
  const steps = [step, 10, 20];
  const axes = steps.map((by) => {
    let high = Math.min(100, Math.ceil((max + 1) / by) * by);
    let low = Math.max(0, Math.floor((min - 1) / by) * by);
    while (high - low < least) {
      // The side the figures sit closer to gets the room.
      if (high < 100 && (low === 0 || high - max < min - low)) high += by;
      else low = Math.max(0, low - by);
    }
    return { low, high, ticks: Array.from({ length: Math.round((high - low) / by) + 1 }, (_, i) => low + i * by) };
  });
  return axes.find((x) => x.ticks.length <= MOST_PARTS + 1) ?? axes[axes.length - 1];
}

/** Which of n points an axis names: about `most`, evenly, and always the last. */
export function namedPoints(n: number, most: number): number[] {
  const step = Math.max(1, Math.ceil((n - 1) / Math.max(1, most - 1)));
  return Array.from({ length: n }, (_, i) => i).filter((i) => (n - 1 - i) % step === 0);
}

/** A curve through the points that never rises or dips between them past the points themselves. */
export function curvePath(xs: readonly number[], ys: readonly number[]): string {
  if (xs.length === 0) return '';
  const slope = (i: number) => (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  const tangent = xs.map((_, i) => {
    if (i === 0) return xs.length > 1 ? slope(0) : 0;
    if (i === xs.length - 1) return slope(i - 1);
    const [a, b] = [slope(i - 1), slope(i)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  const f = (n: number) => n.toFixed(1);
  return xs.reduce((d, x, i) => {
    if (i === 0) return `M${f(x)},${f(ys[0])}`;
    const third = (x - xs[i - 1]) / 3;
    return `${d} C${f(xs[i - 1] + third)},${f(ys[i - 1] + tangent[i - 1] * third)} ${f(x - third)},${f(ys[i] - tangent[i] * third)} ${f(x)},${f(ys[i])}`;
  }, '');
}
