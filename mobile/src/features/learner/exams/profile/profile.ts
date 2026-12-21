/**
 * A school's profile as a learner reads it (Edwin's School Connect mockup 04, approved 19 Dec 2026): what the school
 * wrote on its prospectus and what Maple verified, from GET /api/v1/network/prospectus/{slug}/. A fact nobody has
 * recorded is said to be missing or left out, never guessed. The design build draws the sample (mock/exam-registration.ts).
 */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import { sizeLabel } from '../apply/documentsStep';
import { type Pic, picture } from '../examHome';

type Api = components['schemas']['SchoolProspectus'];
type Shot = string | number | null;

export interface ProfileInput extends Omit<Api, 'cover' | 'crest' | 'sports_photo' | 'projects' | 'campus'> {
  readonly cover: Shot;
  readonly crest: Shot;
  readonly sports_photo: Shot;
  readonly projects: readonly (Omit<Api['projects'][number], 'photo'> & { photo: Shot })[];
  readonly campus: readonly (Omit<Api['campus'][number], 'photo'> & { photo: Shot })[];
}

export interface ProfileStat {
  readonly key: string;
  readonly icon: IconName;
  readonly label: string;
  readonly value: string;
  readonly change?: { readonly text: string; readonly direction: 'up' | 'down' | 'level' };
  readonly note?: string;
}

export interface ProfileResults {
  readonly title: string;
  readonly subtitle: string;
  readonly series: readonly { readonly key: string; readonly label: string }[];
  /** The share of the year's candidates in each series, in whole percent. */
  readonly years: readonly { readonly year: number; readonly shares: readonly number[] }[];
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface ProfilePicture {
  readonly title: string;
  readonly note?: string;
  readonly photo?: Pic;
}

/** A file the school shares; its address is signed by the API. */
export interface ProfileFile {
  readonly title: string;
  readonly note: string;
  readonly name: string;
  readonly url: string;
}

export interface ProfilePage {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
  readonly title: string;
  readonly tagline: string;
  readonly cover?: Pic;
  readonly crest?: Pic;
  /** Maple verified it as an examination centre. */
  readonly verified: boolean;
  /** Takes external candidates, so a learner can register through it. */
  readonly external: boolean;
  readonly facts: readonly { readonly icon: IconName; readonly label: string; readonly value: string; readonly boxed: boolean }[];
  readonly stats: readonly ProfileStat[];
  readonly ticks: readonly string[];
  readonly results?: ProfileResults;
  readonly projects: readonly ProfilePicture[];
  readonly sports: readonly string[];
  readonly sportsPhoto?: Pic;
  readonly clubs: readonly string[];
  readonly campus: readonly ProfilePicture[];
  readonly files: readonly ProfileFile[];
  /** The period is "Academic Year 2027", or empty. */
  readonly fees: { readonly period: string; readonly lines: readonly { readonly label: string; readonly amount: string }[]; readonly includes: string; readonly verified: boolean };
  readonly saved: boolean;
}

const NONE = '–';
const count = (n: number) => n.toLocaleString('en-US');

/** UNEB's own grade bands at O level. */
const GRADES = [
  { key: 'distinctions', label: 'Distinction (1–2)' },
  { key: 'credits', label: 'Credit (3–6)' },
  { key: 'passes', label: 'Pass (7–8)' },
] as const;

const LEVELS: Readonly<Record<string, string>> = { 'O-Level': 'O’', 'A-Level': 'A’' };

/** "O’ & A’ Level", with any other level by its own name. */
function levelTicks(levels: readonly string[]): string[] {
  const secondary = levels.filter((l) => l in LEVELS).map((l) => LEVELS[l]);
  return [...levels.filter((l) => !(l in LEVELS)), ...(secondary.length ? [`${secondary.join(' & ')} Level`] : [])];
}

function peopleStat(key: string, icon: IconName, label: string, people: Api['learners']): ProfileStat {
  if (!people) return { key, icon, label, value: 'Not recorded' };
  const pct = people.change_pct;
  const value = count(people.count);
  if (pct === null) return { key, icon, label, value };
  return { key, icon, label, value, change: { text: `${pct > 0 ? '+' : ''}${pct}%`, direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'level' } };
}

type Year = NonNullable<Api['results']>['years'][number];
type GradedYear = Year & { candidates: number; distinctions: number; credits: number; passes: number };
const isGraded = (y: Year): y is GradedYear => y.candidates !== null && y.distinctions !== null && y.credits !== null && y.passes !== null;
const share = (n: number, of: number) => Math.round((n / of) * 100);

function resultsOf(p: ProfileInput, board: string): ProfileResults | undefined {
  const { results } = p;
  if (!results?.years.length) return undefined;
  const about = { title: board ? `National Results (${board})` : 'National Results', subtitle: `${p.name} performance in ${results.exam} over time` };
  const graded = results.years.filter(isGraded);
  if (!graded.length)
    return {
      ...about,
      series: [{ key: 'rate', label: 'Pass rate' }],
      years: results.years.map((y) => ({ year: y.year, shares: [y.rate] })),
      head: ['Year', 'Pass rate'],
      rows: results.years.map((y) => [String(y.year), `${y.rate}%`]),
    };
  return {
    ...about,
    series: GRADES,
    years: graded.map((y) => ({ year: y.year, shares: GRADES.map((g) => share(y[g.key], y.candidates)) })),
    head: ['Year', 'Cohort Size', ...GRADES.map((g) => g.label)],
    rows: results.years.map((y) =>
      isGraded(y) ? [String(y.year), count(y.candidates), ...GRADES.map((g) => `${share(y[g.key], y.candidates)}% (${count(y[g.key])})`)] : [String(y.year), NONE, ...GRADES.map(() => NONE)],
    ),
  };
}

function factsOf(p: ProfileInput, board: string): ProfilePage['facts'] {
  const venue = p.exam_centre?.venue;
  const place = [...new Set([p.town, p.district, p.country])].filter(Boolean).join(', ');
  return [
    ...(p.exam_centre?.number ? [{ icon: 'building' as const, label: `${board} Centre No.`.trim(), value: p.exam_centre.number, boxed: true }] : []),
    ...(venue ? [{ icon: 'pin' as const, label: 'Sitting Centre', value: [venue.name, venue.hall].filter(Boolean).join(', '), boxed: true }] : []),
    { icon: 'pin' as const, label: 'Location', value: place, boxed: false },
  ];
}

export function adaptProfile(p: ProfileInput, apiUrl = ''): ProfilePage {
  const centre = p.exam_centre;
  const board = centre?.boards[0] ?? '';
  return {
    id: p.school,
    slug: p.slug,
    name: p.name,
    title: `${p.name} – School Profile`,
    tagline: p.tagline,
    cover: picture(p.cover, apiUrl),
    crest: picture(p.crest, apiUrl),
    verified: !!centre,
    external: !!centre?.external,
    facts: factsOf(p, board),
    stats: [
      peopleStat('learners', 'people', 'Students', p.learners),
      peopleStat('teachers', 'person', 'Teachers', p.teachers),
      p.learning_resources === null
        ? { key: 'resources', icon: 'layers', label: 'Learning Resources', value: 'Not recorded' }
        : { key: 'resources', icon: 'layers', label: 'Learning Resources', value: count(p.learning_resources), note: 'Books • Devices • Lab • Library' },
    ],
    ticks: [
      ...(p.stay ? [p.stay] : []),
      ...levelTicks(p.levels),
      ...(p.projects.length ? ['CBC Implemented'] : []),
      ...(centre?.number ? [`${board} Centre (${centre.number})`.trim()] : []),
    ],
    results: resultsOf(p, board),
    projects: p.projects.map((x) => ({ title: x.title, note: [x.area, x.class_label].filter(Boolean).join(' • '), photo: picture(x.photo, apiUrl) })),
    sports: p.sports,
    sportsPhoto: picture(p.sports_photo, apiUrl),
    clubs: p.clubs,
    campus: p.campus.filter((x) => x.available).map((x) => ({ title: x.title, photo: picture(x.photo, apiUrl) })),
    files: p.resources.map((x) => ({ title: x.title, note: `${x.content_type === 'application/zip' ? 'ZIP' : 'PDF'} • ${sizeLabel(x.size_bytes)}`, name: x.file_name, url: x.url })),
    fees: {
      period: p.fees.year ? `Academic Year ${p.fees.year}` : '',
      lines: p.fees.lines.map((l) => ({ label: l.label, amount: `UGX ${count(l.amount_ugx)}` })),
      includes: p.fees.includes,
      verified: p.fees.verified,
    },
    saved: p.saved,
  };
}
