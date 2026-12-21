/**
 * Compare Schools (Edwin's School Connect mockup 05, approved 19 Dec 2026): two to four schools side by side for a
 * sitting. What each school records of itself comes from GET /api/v1/network/compare/, and its places, venues and
 * verified results from GET /api/v1/national-exams/centres/; this makes the page's rows of both. A fact nobody has
 * recorded is said to be missing, never guessed. The design build draws the sample (mock/exam-registration.ts).
 */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import { type ExamHomeChoice, type Pic, picture } from '../examHome';
import { adaptCentres, applyProblem, type CentresInput, trendOf } from './centres';

type ApiSchool = components['schemas']['RankedSchoolFacts'];

export interface CompareInput {
  readonly choice: ExamHomeChoice;
  /** The district distances are measured from, or empty. */
  readonly near: string;
  readonly centres: CentresInput['results'];
  readonly schools: readonly (Pick<ApiSchool, 'school' | 'slug' | 'name' | 'town' | 'district' | 'distance_km' | 'fees' | 'exam_centre' | 'learners' | 'teachers' | 'sports' | 'projects'> & {
    photo: string | number | null;
  })[];
  readonly application: CentresInput['application'];
}

export interface CompareTrend {
  readonly years: readonly number[];
  readonly rates: readonly number[];
  /** "+12 pp", or empty with one year alone. */
  readonly change: string;
  readonly since: string;
  readonly direction: 'up' | 'down' | 'level';
}

export interface CompareCell {
  readonly main: string;
  readonly sub?: string;
  readonly tone?: 'good' | 'warn' | 'bad';
  readonly trend?: CompareTrend;
}

export interface CompareRow {
  readonly key: string;
  readonly label: string;
  readonly sub?: string;
  readonly icon: IconName;
  readonly strong?: boolean;
  /** One for each school, in their order. */
  readonly cells: readonly CompareCell[];
}

export interface CompareSchool {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
  readonly place: string;
  readonly photo?: Pic;
  /** A verified centre taking external candidates for the sitting. */
  readonly centre: boolean;
  /** Why the learner can't select it, or empty. */
  readonly problem: string;
}

export interface ComparePage {
  readonly choice: ExamHomeChoice;
  readonly summary: string;
  readonly allVerified: boolean;
  readonly schools: readonly CompareSchool[];
  readonly rows: readonly CompareRow[];
  readonly application: CentresInput['application'];
}

type School = CompareInput['schools'][number];
type ApiCentre = CentresInput['results'][number];

const TERMS_A_YEAR = 3;
const MAX_COMPARED = 4;

const count = (n: number) => n.toLocaleString('en-US');
const missing = (main: string): CompareCell => ({ main });
const listOf = (items: readonly string[], none: string): CompareCell => (items.length ? { main: items.join(', ') } : missing(none));

/** The schools an address names, each once, as many as can be compared. */
export const comparedIds = (ids: string | undefined): number[] =>
  [...new Set((ids ?? '').split(',').map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, MAX_COMPARED);

function venuesCell(c: ApiCentre | undefined): CompareCell {
  if (!c?.venues.length) return missing('Not named yet');
  return { main: c.venues.map((v) => `${[v.name, v.hall].filter(Boolean).join(', ')} (${v.code})`).join('; ') };
}

function distanceCell(x: School, near: string): CompareCell {
  if (!near) return missing('Choose your district');
  if (x.distance_km === null) return missing('Not known');
  return x.distance_km === 0 ? { main: `In ${near}` } : { main: `${count(Math.round(x.distance_km))} km`, sub: '(in a straight line)' };
}

function availabilityCell(c: ApiCentre | undefined): CompareCell {
  if (!c) return { main: 'Not taking external candidates', tone: 'bad' };
  if (c.availability === 'closed') return { main: 'Closed for this sitting', tone: 'bad' };
  if (c.capacity === null || c.places_left === null) return { main: 'Places available', sub: 'No limit set', tone: 'good' };
  // Rounded down, so a centre with one place gone never reads 100%.
  const share = c.capacity > 0 ? Math.floor((c.places_left / c.capacity) * 100) : 0;
  const sub = `${count(c.places_left)} of ${count(c.capacity)} (${share}% available)`;
  return c.availability === 'full' ? { main: 'No places left', sub, tone: 'warn' } : { main: 'Places available', sub, tone: 'good' };
}

function feesCell({ fees }: School): CompareCell {
  const least = fees.min_ugx ?? fees.max_ugx;
  const most = fees.max_ugx ?? fees.min_ugx;
  if (least === null || most === null) return missing('On request');
  const range = (times: number) => `UGX ${count(least * times)}${most === least ? '' : ` – ${count(most * times)}`}`;
  return { main: range(1), sub: `(${range(TERMS_A_YEAR)} per year)` };
}

function trendCell(c: ApiCentre | undefined): CompareCell {
  const trend = c && trendOf(c.results);
  if (!trend) return missing('No verified results yet');
  const years = c.results.map((r) => r.year);
  return { main: trend.latest, trend: { years, rates: trend.rates, change: trend.change.replace('pts', 'pp'), since: `(vs ${years[0]})`, direction: trend.direction } };
}

function teachersCell(x: School): CompareCell {
  if (!x.teachers) return missing('Not recorded yet');
  return { main: `${count(x.teachers)} ${x.teachers === 1 ? 'teacher' : 'teachers'}`, sub: x.learners ? `(Student–teacher ratio ${Math.round(x.learners / x.teachers)}:1)` : undefined };
}

export function adaptCompare(input: CompareInput, origin = ''): ComparePage {
  const { choice, near, application } = input;
  const sitting = `${choice.exam} ${choice.year ?? ''}`.trim();
  const centreOf = new Map(input.centres.map((c) => [c.school, c]));
  const adapted = new Map(adaptCentres({ choice, near, application, districts: [], results: input.centres }, origin).centres.map((c) => [c.id, c]));
  const schools = input.schools.map((x): CompareSchool => {
    const centre = adapted.get(x.school);
    return {
      id: x.school,
      slug: x.slug,
      name: x.name,
      place: x.town === x.district ? x.town : `${x.town}, ${x.district}`,
      photo: picture(x.photo, origin),
      centre: !!centre,
      problem: centre || application ? applyProblem({ application }, centre ? [centre] : []) : `${x.name} isn’t taking external candidates for ${sitting}.`,
    };
  });
  const row = (key: string, label: string, icon: IconName, cell: (x: School, c: ApiCentre | undefined) => CompareCell, more?: Pick<CompareRow, 'sub' | 'strong'>): CompareRow => ({
    key,
    label,
    icon,
    ...more,
    cells: input.schools.map((x) => cell(x, centreOf.get(x.school))),
  });
  return {
    choice,
    application,
    summary: `${schools.length} schools • ${choice.board} centres`,
    allVerified: schools.length > 0 && schools.every((x) => x.centre),
    schools,
    rows: [
      row('number', `${choice.board} Centre Number`, 'cap', (x) => missing(x.exam_centre.number || 'Not recorded yet')),
      row('venues', 'Exam Sitting Venue(s)', 'pin', (_, c) => venuesCell(c)),
      row('distance', near ? `Distance from ${near}` : 'Distance', 'map', (x) => distanceCell(x, near)),
      row('availability', `Availability (${sitting})`, 'calendar', (_, c) => availabilityCell(c), { strong: true }),
      row('fees', 'Fees (per term)', 'wallet', feesCell, { strong: true }),
      row('trend', 'Academic Performance Trend', 'barsUp', (_, c) => trendCell(c), { sub: `(${choice.board} ${choice.exam}, school pass rate)` }),
      row('projects', 'CBC Projects (examples)', 'layers', (x) => listOf(x.projects, 'None published yet')),
      row('teachers', 'Teachers', 'people', teachersCell, { strong: true }),
      row('sports', 'Sports', 'trophy', (x) => listOf(x.sports, 'None listed yet')),
    ],
  };
}
