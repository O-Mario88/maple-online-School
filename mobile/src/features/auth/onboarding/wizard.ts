/**
 * The set-up wizard (/get-started) as the page draws it, from the design's sample or from the API: the
 * account's role, the countries Maple has a curriculum for, each curriculum's classes and the subjects
 * each class offers (GET /api/v1/curriculum/setup/ and /programmes/{country}/). Real pages fix the role
 * to the account's own and draw no photos.
 */
import type { Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

type SetupPage = components['schemas']['SetupPage'];
type Programme = components['schemas']['Programme'];
export type SetupChoice = components['schemas']['Setup'];
type SampleWizard = MockData['publicPages']['onboardingWizard'];

export interface WizardSubject {
  id?: number;
  name: string;
  icon: IconName;
}

export interface WizardClass {
  id?: number;
  name: string;
  subjects: readonly WizardSubject[];
}

export interface WizardCurriculum {
  id?: number;
  code: string;
  /** The board's full name; real curricula have only their code. */
  name: string;
  crest?: Picture;
  classes: readonly WizardClass[];
}

export interface WizardCountry {
  code?: string;
  name: string;
  flag?: Picture;
  flagEmoji?: string;
  curricula: readonly WizardCurriculum[];
}

export interface WizardRole {
  key: string;
  title: string;
  body: string;
  photo?: Picture;
  icon: IconName;
  tint: string;
}

/** Where the wizard opens: indices into countries, curricula and classes, and the subjects ticked. */
export interface WizardPick {
  country: number;
  curriculum: number;
  cls: number;
  subjects: readonly string[];
}

export interface Wizard {
  note?: Picture;
  roles: readonly WizardRole[];
  /** The account's own role on real pages: it is ticked and can't be changed here. */
  fixedRole?: string;
  countries: readonly WizardCountry[];
  start: WizardPick;
  /** Subject chips a row on desktop: the design's four, or three wider ones for longer subject names. */
  chipColumns?: ChipColumns;
}

export type ChipColumns = 3 | 4;
const DESIGN_CHIP_COLUMNS: ChipColumns = 4;
const CHIP_ROWS = 2;

/** The "I am a…" cards, as the design words them. */
export const ROLE_CARDS: readonly WizardRole[] = [
  { key: 'learner', title: 'Learner', body: 'Study, practice, take past papers and track my progress.', icon: 'cap', tint: Maple.blue },
  { key: 'teacher', title: 'Teacher', body: 'Create classes, teach, assign work and track learner progress.', icon: 'people', tint: Maple.blue },
  { key: 'parent', title: 'Parent', body: "Support my child's learning and track their progress.", icon: 'people', tint: Palette.pink500c },
  { key: 'admin', title: 'School Admin', body: 'Set up school, manage teachers and learners, and monitor performance.', icon: 'school', tint: Maple.successText },
];

/** The account role each card stands for. */
const CARD_FOR_ROLE: Readonly<Record<string, string>> = { student: 'learner', teacher: 'teacher', parent: 'parent', institution: 'admin' };

const SUBJECT_ICONS: readonly [RegExp, IconName][] = [
  [/math/i, 'grid'],
  [/science|biology|chemistry|physics/i, 'sparkle'],
  [/social|geography|history/i, 'globe'],
  [/religious|cre\b|ire\b/i, 'plus'],
  [/ict|information|computer/i, 'screen'],
];

const iconOf = (subject: string): IconName => SUBJECT_ICONS.find(([re]) => re.test(subject))?.[1] ?? 'book';

const REGIONAL_A = 0x1f1e6;
const LETTER_A = 'A'.charCodeAt(0);

/** A country's flag from its two-letter code ("UG" → 🇺🇬). */
export function flagOf(code: string): string {
  const letters = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(letters)) return '';
  return String.fromCodePoint(...[...letters].map((c) => REGIONAL_A + c.charCodeAt(0) - LETTER_A));
}

function curriculaOf(p: Programme): WizardCurriculum[] {
  return p.tracks.map((t) => ({
    id: t.id,
    code: t.name,
    name: '',
    classes: t.levels
      .flatMap((l) => l.classes)
      .filter((c) => c.subjects.length > 0)
      .map((c) => ({ id: c.id, name: c.name, subjects: c.subjects.map((s) => ({ id: s.id, name: s.name, icon: iconOf(s.name) })) })),
  }));
}

const indexOr0 = (i: number) => Math.max(i, 0);

/** Where a saved set-up sits in the wizard; the first class with nothing ticked when there is none. */
function startOf(countries: readonly WizardCountry[], setup: SetupPage['setup']): WizardPick {
  const none = { country: 0, curriculum: 0, cls: 0, subjects: [] };
  if (!setup) return none;
  const country = countries.findIndex((c) => c.code === setup.country);
  const curricula = countries[indexOr0(country)]?.curricula ?? [];
  const curriculum = curricula.findIndex((c) => c.id === setup.track_id);
  const classes = curricula[indexOr0(curriculum)]?.classes ?? [];
  const cls = classes.findIndex((c) => c.id === setup.class_level_id);
  if (country < 0 || curriculum < 0 || cls < 0) return none;
  const subjects = classes[cls].subjects.filter((s) => s.id !== undefined && setup.subject_ids.includes(s.id)).map((s) => s.name);
  return { country, curriculum, cls, subjects };
}

/** The wizard for a signed-in account: its role, and the countries whose curriculum has loaded. */
export function wizardFromApi(page: SetupPage, programmes: readonly Programme[]): Wizard {
  const countries = page.countries.flatMap((c): WizardCountry[] => {
    const p = programmes.find((x) => x.country === c.code);
    return p ? [{ code: c.code, name: c.name, flagEmoji: flagOf(c.code), curricula: curriculaOf(p) }] : [];
  });
  return { roles: ROLE_CARDS, fixedRole: CARD_FOR_ROLE[page.role], countries, start: startOf(countries, page.setup), chipColumns: 3 };
}

/** What was picked, as the API takes it: only subjects the class offers are sent. */
export function choiceOf(w: Wizard, pick: WizardPick): SetupChoice | null {
  const country = w.countries[pick.country];
  const curriculum = country?.curricula[pick.curriculum];
  const cls = curriculum?.classes[pick.cls];
  if (!country?.code || curriculum?.id === undefined || cls?.id === undefined) return null;
  const subject_ids = cls.subjects.flatMap((s) => (s.id !== undefined && pick.subjects.includes(s.name) ? [s.id] : []));
  return { country: country.code, track_id: curriculum.id, class_level_id: cls.id, subject_ids };
}

/**
 * The design draws two rows of subject chips; a class offering more than fit pages through them, one
 * place short, behind "Others".
 */
export function chipPage<T>(subjects: readonly T[], page: number, columns: ChipColumns = DESIGN_CHIP_COLUMNS): { shown: readonly T[]; pages: number } {
  const fit = columns * CHIP_ROWS;
  if (subjects.length <= fit) return { shown: subjects, pages: 1 };
  const per = fit - 1;
  const pages = Math.ceil(subjects.length / per);
  const at = ((page % pages) + pages) % pages;
  return { shown: subjects.slice(at * per, at * per + per), pages };
}

/** The design's sample wizard: every grade offers the sample's subjects, and it opens on its default grade. */
export function wizardFromSample(w: SampleWizard): Wizard {
  const classes = w.grades.map((name) => ({ name, subjects: w.subjects }));
  return {
    note: w.note,
    roles: w.roles,
    countries: w.countries.map((c) => ({
      name: c.name,
      ...('flag' in c ? { flag: c.flag } : {}),
      ...('flagEmoji' in c ? { flagEmoji: c.flagEmoji } : {}),
      curricula: c.curricula.map((k) => ({ ...k, classes })),
    })),
    start: { country: 0, curriculum: 0, cls: indexOr0(w.grades.indexOf(w.defaultGrade)), subjects: [w.subjects[0].name] },
  };
}
