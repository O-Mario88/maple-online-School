/** Users & Growth › Engagement: what the page says about the API's answer, its filters and its charts' scales. */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import { countryName, MONTHS, num, type Period, ROLE_NAMES, WINDOWS } from './usersGrowth';

type Schemas = components['schemas'];
export type Engagement = Schemas['CommandEngagement'];
export type Rates = Schemas['CommandEngagementRates'];
export type TrendDay = Engagement['trend'][number];
export type RateFigure = Schemas['CommandRateFigure'];
type Product = Engagement['products'][number]['key'];
type Band = Rates['frequency'][number]['key'];

/** What the page is narrowed to; an empty string is "all". `place` is "school", "independent" or a school's id. */
export interface Segment {
  role: string;
  region: string;
  place: string;
  curriculum: string;
  class: string;
  platform: string;
}
export type SegmentKey = keyof Segment;
export const EVERYONE: Segment = { role: '', region: '', place: '', curriculum: '', class: '', platform: '' };

interface Option {
  key: string;
  label: string;
}
export interface SegmentFilter {
  key: SegmentKey;
  label: string;
  all: string;
  options: readonly Option[];
}

/** The regions of Maple's servers, and what the filter calls them. */
const REGIONS: readonly Option[] = [
  { key: 'ea', label: 'East Africa' },
  { key: 'wa', label: 'West Africa' },
  { key: 'za', label: 'Southern Africa' },
  { key: 'eu', label: 'Europe' },
];
const CLASSES: readonly Option[] = [
  { key: 'primary', label: 'Primary' },
  { key: 'lower', label: 'Lower secondary' },
  { key: 'upper', label: 'Upper secondary' },
];
const PLATFORMS: readonly Option[] = [
  { key: 'web', label: 'Web' },
  { key: 'ios', label: 'iPhone and iPad' },
  { key: 'android', label: 'Android' },
];
const PLACES: readonly Option[] = [
  { key: 'school', label: 'In a school' },
  { key: 'independent', label: 'Independent' },
];

export function segmentFilters({ countries, schools, curricula }: Engagement['choices']): SegmentFilter[] {
  return [
    { key: 'role', label: 'Role', all: 'All roles', options: Object.entries({ ...ROLE_NAMES, institution: 'School admin' }).map(([key, label]) => ({ key, label })) },
    { key: 'region', label: 'Region', all: 'All regions', options: [...REGIONS, ...countries.map((c) => ({ key: c, label: countryName(c) }))] },
    { key: 'place', label: 'Institution', all: 'All institutions', options: [...PLACES, ...schools.map((x) => ({ key: String(x.id), label: x.name }))] },
    { key: 'curriculum', label: 'Curriculum', all: 'All curricula', options: curricula.map((c) => ({ key: c.code, label: `${c.name} (${countryName(c.country)})` })) },
    { key: 'class', label: 'Class', all: 'All classes', options: CLASSES },
    { key: 'platform', label: 'Platform', all: 'All platforms', options: PLATFORMS },
  ];
}
/** The filters a phone or tablet has room for. */
export const PHONE_FILTERS: readonly SegmentKey[] = ['role', 'region', 'class', 'platform'];

/** The filters as the API takes them: "all" is left out. */
export function segmentQuery(s: Segment) {
  const kind = PLACES.some((p) => p.key === s.place);
  return {
    role: (s.role || undefined) as Schemas['CommandUserRow']['role'] | undefined,
    region: s.region || undefined,
    context: (kind ? s.place : undefined) as 'school' | 'independent' | undefined,
    school: s.place && !kind ? Number(s.place) : undefined,
    curriculum: s.curriculum || undefined,
    class: (s.class || undefined) as 'primary' | 'lower' | 'upper' | undefined,
    platform: (s.platform || undefined) as 'web' | 'ios' | 'android' | undefined,
  };
}

/** Teaching and family figures have no role, class, curriculum or platform to divide them by. */
export const undivided = (s: Segment) => s.role !== '' || s.class !== '' || s.curriculum !== '' || s.platform !== '';

/** "last 30 days" or "this term", as the cards' titles say it. */
export const periodWords = (p: Period) => (p === 'term' ? 'this term' : `last ${WINDOWS.find((w) => w.key === p)!.words}`);

export const UNKNOWN = '—';
/** A rate as the page writes it, or a dash while there is nothing to go by. */
export const rated = (n: number | null | undefined, unit = '') => (n === null || n === undefined ? UNKNOWN : `${num(n)}${unit}`);

/** A change with its arrow. `better` is whether it is good news: marking time should fall. */
export function moved(f: RateFigure | undefined, unit: '%' | ' pp', lower = false): { text: string; up: boolean; better: boolean } | null {
  if (!f || f.change === null) return null;
  const up = f.change >= 0;
  return { text: `${up ? '+' : '−'}${Math.abs(f.change)}${unit}`, up, better: f.change === 0 || up !== lower };
}

export const signed = (n: number | null | undefined) => (n === null || n === undefined ? UNKNOWN : `${n >= 0 ? '+' : '−'}${Math.abs(n)}%`);

export const PRODUCTS: Readonly<Record<Product, { label: string; short: string; icon: IconName }>> = {
  reading: { label: 'Library reading', short: 'Reading', icon: 'book' },
  video: { label: 'Video lessons', short: 'Video lessons', icon: 'watch' },
  live: { label: 'Live classes', short: 'Live classes', icon: 'live' },
  practice: { label: 'Assessment & practice', short: 'Practice', icon: 'squareCheck' },
  squads: { label: 'Study squads', short: 'Study squads', icon: 'people' },
};
export const BANDS: Readonly<Record<Band, string>> = { '0': '0 days', '1-2': '1–2 days', '3-4': '3–4 days', '5+': '5+ days' };

const parts = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return { month: MONTHS[m - 1], day: d };
};
/** "2025-01-24" as "Jan 24". */
export const monthDay = (day: string) => `${parts(day).month} ${parts(day).day}`;

const DESK_LABELS = 15;
/** The days a computer's chart names: every few, and always the last. */
export function deskLabels(trend: readonly TrendDay[]): (string | null)[] {
  const end = trend.length - 1;
  const step = Math.max(1, Math.ceil(trend.length / DESK_LABELS));
  return trend.map((d, i) => (i === end || (i % step === 0 && i <= end - step) ? monthDay(d.day) : null));
}

const PHONE_LABELS = 5;
/** The six a phone's chart names: the day alone, with its month where that begins. */
export function phoneLabels(trend: readonly TrendDay[]): (string | null)[] {
  const end = trend.length - 1;
  const step = Math.max(1, Math.round(end / PHONE_LABELS));
  let month = '';
  return trend.map((d, i) => {
    if (i !== end && (i % step !== 0 || i > end - step / 2)) return null;
    const at = parts(d.day);
    const label = at.month === month ? String(at.day) : `${at.day} ${at.month}`;
    month = at.month;
    return label;
  });
}

const STEPS = [1, 2, 2.5, 5, 10];
/** A round step that divides 0 to at least `max` into at most `most` parts. */
export function scaleFor(max: number, most: number): { step: number; top: number } {
  const need = Math.max(max, most) / most;
  const unit = 10 ** Math.floor(Math.log10(need));
  const step = Math.max(1, STEPS.find((x) => x * unit >= need)! * unit);
  return { step, top: step * Math.ceil(Math.max(max, 1) / step) };
}

/** The busiest day, where a computer's chart opens its card. */
export const busiest = (trend: readonly TrendDay[]) => trend.reduce((best, d, i) => (d.daily > trend[best].daily ? i : best), 0);

export const thousands = (n: number) => `${n / 1000}k`;
