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
import { electiveRange, learnerRules } from '@/lib/curriculum/programme';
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
  /** The subjects to choose from: for a learner where the class has CBC rules, its electives only. */
  subjects: readonly WizardSubject[];
  /** A learner's compulsory subjects where the class has CBC rules: always ticked, never chips. */
  compulsory?: readonly WizardSubject[];
  /** How many electives a learner takes there (docs/curriculum-cbc.md §6). */
  electives?: { min: number; max: number };
  /** Alternatives the learner's school arranged for them, among the compulsory subjects in place of others (phase 6b). */
  arranged?: readonly { name: string; replaces: readonly string[] }[];
  /** Subjects a learner may choose in place of a compulsory one, such as Core Mathematics for Essential Mathematics. */
  swaps?: readonly { name: string; replaces: readonly string[] }[];
}

export interface WizardCurriculum {
  id?: number;
  code: string;
  /** The country whose curriculum it is (its code); the design's sample curricula have none. */
  country?: string;
  /** The board's full name; real curricula have only their code. */
  name: string;
  crest?: Picture;
  classes: readonly WizardClass[];
}

/** A country the learner may live in. Where they live and the curriculum they study are separate choices. */
export interface WizardCountry {
  code?: string;
  name: string;
  flag?: Picture;
  flagEmoji?: string;
}

export interface WizardRole {
  key: string;
  title: string;
  body: string;
  photo?: Picture;
  icon: IconName;
  tint: string;
}

/** Where the wizard opens: indices into countries, curricula and the curriculum's classes, and the subjects ticked. */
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
  /** Every curriculum there is to study, whichever country the learner lives in. */
  curricula: readonly WizardCurriculum[];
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

type Track = Programme['tracks'][number];
type ApiClass = Track['levels'][number]['classes'][number];

const toSubject = (s: ApiClass['subjects'][number]): WizardSubject => ({ id: s.id, name: s.name, icon: iconOf(s.name) });

/**
 * What a learner's schools decided for them: the electives each offers in the classes it has set up, by class id
 * (phase 6a), and the codes of the alternatives it arranged for them (phase 6b).
 */
interface LearnerSchool {
  offerings: ReadonlyMap<number, readonly number[]>;
  arranged: readonly string[];
}

/** "Biology", "Biology and Physics", "Biology, Chemistry and Physics" */
function listOf(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * A class as the wizard offers it. A learner's subjects follow the class's CBC rules, as the server checks them:
 * compulsory subjects are locked in, only electives are chips, and an alternative a school must arrange is not offered
 * unless their school arranged it for them, when it is locked in place of what it replaces. Where the learner's school
 * has set the class up, the chips are the electives it offers.
 */
function classOf(track: Track, c: ApiClass, learner: boolean, school: LearnerSchool): WizardClass {
  const taught = learner ? school.offerings.get(c.id) : undefined;
  const subjects = taught ? c.subjects.filter((s) => s.compulsory || taught.includes(s.id)) : c.subjects;
  const rules = learner ? learnerRules(track.rules, c.name) : null;
  if (!rules?.electives) return { id: c.id, name: c.name, subjects: subjects.map(toSubject) };
  const byCode = new Map(c.subjects.map((s) => [s.code, s]));
  const arranged = rules.approvalOnly.flatMap((a) => {
    const alt = byCode.get(a.subject);
    return alt && school.arranged.includes(a.subject) ? [{ alt, replaces: a.replaces }] : [];
  });
  const replaced = arranged.flatMap((a) => a.replaces);
  const approvalOnly = rules.approvalOnly.map((a) => a.subject);
  const compulsory = [...subjects.filter((s) => s.compulsory && !replaced.includes(s.code)), ...arranged.map((a) => a.alt)];
  const choosable = subjects.filter((s) => !s.compulsory && !approvalOnly.includes(s.code));
  const names = (codes: readonly string[]) => codes.flatMap((code) => byCode.get(code)?.name ?? []);
  const swaps = rules.swaps.flatMap((a) => {
    const alt = choosable.find((s) => s.code === a.subject);
    return alt ? [{ name: alt.name, replaces: names(a.replaces) }] : [];
  });
  return {
    id: c.id,
    name: c.name,
    subjects: choosable.map(toSubject),
    compulsory: compulsory.map(toSubject),
    electives: rules.electives,
    ...(arranged.length > 0 ? { arranged: arranged.map((a) => ({ name: a.alt.name, replaces: names(a.replaces) })) } : {}),
    ...(swaps.length > 0 ? { swaps } : {}),
  };
}

function curriculaOf(p: Programme, learner: boolean, school: LearnerSchool): WizardCurriculum[] {
  return p.tracks.map((t) => ({
    id: t.id,
    code: t.name,
    country: p.country,
    name: '',
    classes: t.levels
      .flatMap((l) => l.classes)
      .filter((c) => c.subjects.length > 0)
      .map((c) => classOf(t, c, learner, school)),
  }));
}

const namesOf = (subjects: readonly WizardSubject[] | undefined) => (subjects ?? []).map((s) => s.name);

/** The compulsory subjects a learner's picked swaps stand in for. */
const swappedOut = (cls: WizardClass, picked: readonly string[]) => (cls.swaps ?? []).filter((w) => picked.includes(w.name)).flatMap((w) => w.replaces);

/** The class's electives: its chips apart from the subjects taken in place of a compulsory one. */
const electivesOf = (cls: WizardClass) => {
  const swaps = (cls.swaps ?? []).map((w) => w.name);
  return namesOf(cls.subjects).filter((s) => !swaps.includes(s));
};

/** The subjects ticked on moving to a class: the ones it offers, up to its most electives, and every compulsory one it locks in. */
export function subjectsOnMove(cls: WizardClass, picked: readonly string[]): string[] {
  const offered = namesOf(cls.subjects);
  const electives = electivesOf(cls);
  const carried = picked.filter((s) => offered.includes(s));
  const carriedElectives = carried.filter((s) => electives.includes(s)).slice(0, cls.electives?.max);
  const kept = carried.filter((s) => !electives.includes(s) || carriedElectives.includes(s));
  const out = swappedOut(cls, kept);
  const locked = namesOf(cls.compulsory).filter((s) => !out.includes(s));
  return [...locked, ...kept.filter((s) => !locked.includes(s))];
}

/** Ticks or unticks a subject taken in place of compulsory ones, putting those back when it is unticked. */
function toggleSwap(picked: readonly string[], swap: { name: string; replaces: readonly string[] }): string[] {
  if (picked.includes(swap.name)) {
    const back = swap.replaces.filter((s) => !picked.includes(s));
    const at = picked.indexOf(swap.name);
    return [...picked.slice(0, at), ...back, ...picked.slice(at + 1)];
  }
  const at = picked.findIndex((s) => swap.replaces.includes(s));
  const rest = picked.filter((s) => !swap.replaces.includes(s));
  return at < 0 ? [...rest, swap.name] : [...rest.slice(0, at), swap.name, ...rest.slice(at)];
}

/** Ticks or unticks a subject. Compulsory subjects stay; with one elective a new one replaces it; past the most, nothing changes. */
export function toggleSubject(cls: WizardClass, picked: readonly string[], name: string): readonly string[] {
  if (namesOf(cls.compulsory).includes(name)) return picked;
  const swap = cls.swaps?.find((w) => w.name === name);
  if (swap) return toggleSwap(picked, swap);
  if (picked.includes(name)) return picked.filter((s) => s !== name);
  if (!cls.electives) return [...picked, name];
  const electives = electivesOf(cls);
  const chosen = picked.filter((s) => electives.includes(s));
  if (chosen.length < cls.electives.max) return [...picked, name];
  if (cls.electives.max === 1) return [...picked.filter((s) => !electives.includes(s)), name];
  return picked;
}

/** Why pressing an elective changes nothing: the most are chosen already; null when it can be chosen (audit A114). */
export function electiveRefusal(cls: WizardClass, picked: readonly string[], name: string): string | null {
  if (!cls.electives || toggleSubject(cls, picked, name) !== picked || !electivesOf(cls).includes(name)) return null;
  return `You can choose at most ${cls.electives.max} electives. Untick one first.`;
}

/** What a learner's class includes and how many electives to choose; null where the class has no rules. */
export function electiveNote(cls: WizardClass, picked: readonly string[]): { text: string; ready: boolean } | null {
  if (!cls.electives || !cls.compulsory) return null;
  const n = cls.compulsory.length;
  const chosen = picked.filter((s) => electivesOf(cls).includes(s)).length;
  const included = n === 1 ? '1 compulsory subject is included' : `${n} compulsory subjects are included`;
  const arranged = (cls.arranged ?? []).map((a) => `${a.name} in place of ${listOf(a.replaces)}`);
  const asArranged = arranged.length > 0 ? `, with ${listOf(arranged)}, as your school arranged` : '';
  const swapped = (cls.swaps ?? []).filter((w) => picked.includes(w.name)).map((w) => `${w.name} in place of ${listOf(w.replaces)}`);
  const asSwapped = swapped.length > 0 ? `, with ${listOf(swapped)}` : '';
  return { text: `${included}${asArranged}${asSwapped}. Choose ${electiveRange(cls.electives.min, cls.electives.max)}.`, ready: chosen >= cls.electives.min && chosen <= cls.electives.max };
}

const indexOr0 = (i: number) => Math.max(i, 0);

/** Where a school's learner begins: the class their school put them in, or its curriculum's first class. */
function atSchool(countries: readonly WizardCountry[], curricula: readonly WizardCurriculum[], school: SetupPage['school_class']): WizardPick {
  const curriculum = indexOr0(curricula.findIndex((c) => c.id === school?.track_id));
  const taught = curricula[curriculum];
  const cls = indexOr0((taught?.classes ?? []).findIndex((c) => c.id === school?.class_level_id));
  const country = school ? indexOr0(countries.findIndex((c) => c.code === taught?.country)) : 0;
  const first = taught?.classes[cls];
  return { country, curriculum, cls, subjects: first ? subjectsOnMove(first, []) : [] };
}

/** Where a saved set-up sits in the wizard; with none, the class of the learner's school, else the first class. */
function startOf(countries: readonly WizardCountry[], curricula: readonly WizardCurriculum[], { setup, school_class: school }: SetupPage): WizardPick {
  const none = atSchool(countries, curricula, school);
  if (!setup) return none;
  const country = countries.findIndex((c) => c.code === (setup.home_country ?? setup.country));
  const curriculum = curricula.findIndex((c) => c.id === setup.track_id);
  const classes = curricula[indexOr0(curriculum)]?.classes ?? [];
  const cls = classes.findIndex((c) => c.id === setup.class_level_id);
  if (country < 0 || curriculum < 0 || cls < 0) return none;
  const saved = classes[cls].subjects.filter((s) => s.id !== undefined && setup.subject_ids.includes(s.id)).map((s) => s.name);
  return { country, curriculum, cls, subjects: subjectsOnMove(classes[cls], saved) };
}

const LEARNER_ROLE = 'student';

/** The wizard for a signed-in account: its role, the countries it may live in, and every curriculum that has loaded. */
export function wizardFromApi(page: SetupPage, programmes: readonly Programme[]): Wizard {
  const school: LearnerSchool = { offerings: new Map(page.school_offerings.map((o) => [o.class_level_id, o.subject_ids])), arranged: page.arranged_alternatives };
  const countries = page.home_countries.map((c): WizardCountry => ({ code: c.code, name: c.name, flagEmoji: flagOf(c.code) }));
  const curricula = page.countries.flatMap((c) => {
    const p = programmes.find((x) => x.country === c.code);
    return p ? curriculaOf(p, page.role === LEARNER_ROLE, school) : [];
  });
  return { roles: ROLE_CARDS, fixedRole: CARD_FOR_ROLE[page.role], countries, curricula, start: startOf(countries, curricula, page), chipColumns: 3 };
}

/** What was picked, as the API takes it: only subjects the class offers are sent. */
export function choiceOf(w: Wizard, pick: WizardPick): SetupChoice | null {
  const home = w.countries[pick.country];
  const curriculum = w.curricula[pick.curriculum];
  const cls = curriculum?.classes[pick.cls];
  if (!home?.code || !curriculum || curriculum.id === undefined || cls?.id === undefined) return null;
  const subject_ids = [...(cls.compulsory ?? []), ...cls.subjects].flatMap((s) => (s.id !== undefined && pick.subjects.includes(s.name) ? [s.id] : []));
  return { home_country: home.code, country: curriculum.country ?? '', track_id: curriculum.id, class_level_id: cls.id, subject_ids };
}

/**
 * The set-up with the device's time zone, which the account's times are shown in. It is the learner's own, apart from
 * the curriculum and where they live; a device naming no Region/City zone sends none, keeping the saved one.
 */
export function withTimeZone(choice: SetupChoice, zone: string | undefined): SetupChoice {
  return zone && zone.includes('/') ? { ...choice, time_zone: zone } : choice;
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
    })),
    // Each board once, in the order the sample's countries list them.
    curricula: w.countries
      .flatMap((c) => c.curricula)
      .filter((k, i, all) => all.findIndex((x) => x.code === k.code) === i)
      .map((k) => ({ ...k, classes })),
    start: { country: 0, curriculum: 0, cls: indexOr0(w.grades.indexOf(w.defaultGrade)), subjects: [w.subjects[0].name] },
  };
}
