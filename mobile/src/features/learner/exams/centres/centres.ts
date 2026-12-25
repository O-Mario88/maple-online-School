/**
 * Discover Exam Centres (Edwin's School Connect mockup 03, approved 19 Dec 2026): what the page draws, how the Go
 * API's answer (GET /api/v1/national-exams/centres/) becomes it, and its filters and order. The design build draws
 * the sample (mock/exam-registration.ts) through the same shape.
 */
import type { components } from '@/lib/api/schema';

import { type ExamHomeChoice, type Pic, picture } from '../examHome';

type ApiCentre = components['schemas']['ExamCentre'];
type InputCentre = Omit<ApiCentre, 'photo'> & { photo: string | number | null };

export interface CentresInput {
  choice: ExamHomeChoice;
  results: InputCentre[];
  near: string;
  districts: string[];
  application: { id: number; status: string; school: number; school_name: string } | null;
}

export type Availability = ApiCentre['availability'];
export type SortKey = 'best' | 'fees' | 'near' | 'results' | 'name';
export type FeeKey = 'any' | 'low' | 'middle' | 'high';
/** A distance in kilometres, or any. */
export type DistanceKey = 'any' | 25 | 50 | 100 | 200;

export interface Trend {
  /** The change between the first and the latest year, in points: "+12 pts". */
  readonly change: string;
  readonly direction: 'up' | 'down' | 'level';
  /** "(71% → 83%)" */
  readonly span: string;
  readonly rates: readonly number[];
  readonly latest: string;
  readonly year: number;
}

export interface Centre {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
  readonly place: string;
  readonly district: string;
  readonly number: string;
  readonly photo?: Pic;
  readonly seats: string;
  /** "420 seats", or empty when the centre has set no limit. */
  readonly seatsLine: string;
  readonly fee: string;
  readonly feeUGX: number | null;
  readonly availability: Availability;
  readonly venue: string;
  /** The hall alone, for the shortlist's table. */
  readonly hall: string;
  readonly trend?: Trend;
  readonly km: number | null;
  readonly score: number;
  readonly saved: boolean;
}

export interface CentresPage {
  readonly choice: ExamHomeChoice;
  /** "UNEB–UCE": the board and examination, as the page names them. */
  readonly sitting: string;
  readonly near: string;
  readonly districts: readonly string[];
  readonly centres: readonly Centre[];
  readonly application: CentresInput['application'];
}

export interface CentreFilters {
  readonly district: string;
  readonly distance: DistanceKey;
  readonly fees: FeeKey;
  readonly availability: 'any' | Availability;
  readonly sort: SortKey;
}

export const NO_FILTERS: CentreFilters = { district: '', distance: 'any', fees: 'any', availability: 'any', sort: 'best' };

const LOW_FEE_UGX = 200_000;
const HIGH_FEE_UGX = 300_000;
const MIN_COMPARED = 2;
const MAX_COMPARED = 4;

const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;

export const AVAILABILITY: Record<Availability, string> = { open: 'Open', full: 'Full', closed: 'Closed' };

export const FEES: readonly { value: FeeKey; label: string }[] = [
  { value: 'any', label: 'Any Fees' },
  { value: 'low', label: `Under ${ugx(LOW_FEE_UGX)}` },
  { value: 'middle', label: `${ugx(LOW_FEE_UGX)} to ${ugx(HIGH_FEE_UGX)}` },
  { value: 'high', label: `Over ${ugx(HIGH_FEE_UGX)}` },
];

export const SORTS: readonly { value: SortKey; label: string }[] = [
  { value: 'best', label: 'Best Match' },
  { value: 'results', label: 'Highest Pass Rate' },
  { value: 'fees', label: 'Lowest Fees' },
  { value: 'near', label: 'Nearest' },
  { value: 'name', label: 'Name (A to Z)' },
];

export const DISTANCES: readonly { value: DistanceKey; label: string }[] = [
  { value: 'any', label: 'Any Distance' },
  ...([25, 50, 100, 200] as const).map((km) => ({ value: km, label: `Within ${km} km` })),
];

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** How the verified results moved over the years shown; one year alone has a rate and no movement. */
export function trendOf(results: readonly { year: number; rate: number }[]): Trend | undefined {
  const last = results.at(-1);
  if (!last) return undefined;
  const first = results[0];
  const change = last.rate - first.rate;
  const one = results.length === 1;
  return {
    change: one ? '' : `${signed(change)} pts`,
    direction: change > 0 ? 'up' : change < 0 ? 'down' : 'level',
    span: one ? '' : `(${first.rate}% → ${last.rate}%)`,
    rates: results.map((r) => r.rate),
    latest: `${last.rate}%`,
    year: last.year,
  };
}

function adaptCentre(c: InputCentre, origin: string): Centre {
  const main = c.venues[0];
  const hall = main?.hall ?? '';
  return {
    id: c.school,
    slug: c.slug,
    name: c.name,
    place: c.town === c.district ? c.town : `${c.town}, ${c.district}`,
    district: c.district,
    number: c.centre_number,
    photo: picture(c.photo, origin),
    seatsLine: c.capacity === null ? '' : `${c.capacity.toLocaleString('en-US')} seats`,
    seats: c.capacity === null ? 'No limit set' : c.capacity.toLocaleString('en-US'),
    fee: c.total_fee_ugx === null ? 'Not set yet' : ugx(c.total_fee_ugx),
    feeUGX: c.total_fee_ugx,
    availability: c.availability,
    venue: [hall, main?.name].filter(Boolean).join(', '),
    hall: hall || (main?.name ?? ''),
    trend: trendOf(c.results),
    km: c.distance_km,
    score: c.score,
    saved: c.saved,
  };
}

export function adaptCentres(input: CentresInput, origin = ''): CentresPage {
  return {
    choice: input.choice,
    sitting: `${input.choice.board}–${input.choice.exam}`,
    near: input.near,
    districts: input.districts,
    centres: input.results.map((c) => adaptCentre(c, origin)),
    application: input.application,
  };
}

const feeFits = (fee: number | null, key: FeeKey) => {
  if (key === 'any') return true;
  if (fee === null) return false;
  if (key === 'low') return fee < LOW_FEE_UGX;
  return key === 'high' ? fee > HIGH_FEE_UGX : fee >= LOW_FEE_UGX && fee <= HIGH_FEE_UGX;
};

/** Something a centre has no figure for goes last, whichever way the figures run. */
const by = (figure: (c: Centre) => number | null) => (a: Centre, b: Centre) => (figure(a) ?? Infinity) - (figure(b) ?? Infinity);
const rate = (c: Centre) => c.trend?.rates.at(-1);
const ORDER: Record<SortKey, (a: Centre, b: Centre) => number> = {
  best: by((c) => -c.score),
  results: by((c) => (rate(c) === undefined ? null : -(rate(c) as number))),
  fees: by((c) => c.feeUGX),
  near: by((c) => c.km),
  name: () => 0,
};

/** The centres the filters leave, in the order asked; equals go by name. */
export function shownCentres(centres: readonly Centre[], f: CentreFilters): Centre[] {
  const fits = (c: Centre) =>
    (!f.district || c.district === f.district) &&
    (f.distance === 'any' || (c.km !== null && c.km <= f.distance)) &&
    feeFits(c.feeUGX, f.fees) &&
    (f.availability === 'any' || c.availability === f.availability);
  // Two centres with no figure compare as NaN, which falls through to their names.
  return centres.filter(fits).sort((a, b) => ORDER[f.sort](a, b) || a.name.localeCompare(b.name));
}

/** The districts the centres are in, for the District filter. */
export const centreDistricts = (centres: readonly Centre[]) => [...new Set(centres.map((c) => c.district))].sort();

/** The latest year any of these centres has results for: the year in the shortlist's column. */
export const resultsYear = (centres: readonly Centre[]) => {
  const years = centres.flatMap((c) => (c.trend ? [c.trend.year] : []));
  return years.length ? Math.max(...years) : undefined;
};

/** Why the chosen centres can't be compared, or empty. */
export function compareProblem(chosen: number): string {
  if (chosen < MIN_COMPARED) return 'Choose at least two centres to compare.';
  return chosen > MAX_COMPARED ? `Compare up to ${MAX_COMPARED} centres at a time.` : '';
}

/** Why the learner can't apply to what they chose, or empty: one application a sitting, to one open centre. */
export function applyProblem(page: Pick<CentresPage, 'application'>, chosen: readonly Centre[]): string {
  if (page.application) return `You already have an application for this sitting, through ${page.application.school_name}.`;
  if (chosen.length !== 1) return 'Choose one centre to apply to. You can have one application for a sitting.';
  if (chosen[0].availability === 'full') return `${chosen[0].name} has no places left.`;
  return chosen[0].availability === 'closed' ? `${chosen[0].name} is not taking applications now.` : '';
}
