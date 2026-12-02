/**
 * Career Compass from the API (GET /api/v1/learner/careers/) in the shape the design draws, and the
 * learner's own Career Compass back in the API's words (PUT /api/v1/learner/careers/mine/). Only what
 * the design can draw is kept; universities, programs, counselors and communities stay empty until
 * Maple has them, and their sections are hidden (lib/careers/sections.ts).
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';
import type { Career, CareerArea, CareerEvent, CompassPhotos, Scholarship, StudyLevelName } from '@/mock/career-compass';

import type { Answers } from './careers';
import type { Preferences } from './profile';
import type { CareerAction, EventStatus } from './saved';
import type { CC } from './useCompass';

type Api = components['schemas']['CareerCompass'];
type ApiMine = components['schemas']['CompassMine'];
type ApiCareer = components['schemas']['CompassCareer'];
type ApiScholarship = components['schemas']['CompassScholarship'];
type ApiEvent = components['schemas']['CompassEvent'];

/** Who is signed in: their name, their class (null before they choose one) and their subjects. */
export interface CompassLearner {
  name: string;
  className: string | null;
  subjects: readonly string[];
}

const AREAS: readonly CareerArea[] = ['health', 'science', 'engineering', 'business', 'education', 'environment'];
const ROUTES: readonly Career['pathways'][number]['level'][] = ['Degree', 'Diploma', 'Certificate', 'Vocational'];
const AWARDS: readonly Scholarship['type'][] = ['Full tuition', 'Partial tuition', 'Grant'];
const STUDY_LEVELS: readonly StudyLevelName[] = ['Undergraduate', 'Postgraduate', 'Diploma & Certificate', 'Vocational & Technical'];
const HOSTS: readonly CareerEvent['hostKind'][] = ['maple', 'institution'];
const FORMATS: readonly CareerEvent['format'][] = ['Virtual', 'In person'];
const KINDS: readonly CareerEvent['kind'][] = ['Open Day', 'Career Talk', 'Career Fair', 'Group Guidance'];
const STATUSES: readonly EventStatus[] = ['registered', 'interested'];

const oneOf =
  <T extends string>(list: readonly T[]) =>
  (v: string | null | undefined): v is T =>
    list.some((x) => x === v);
const isArea = oneOf(AREAS);
const isRoute = oneOf(ROUTES);
const isAward = oneOf(AWARDS);
const isStudyLevel = oneOf(STUDY_LEVELS);
const isHost = oneOf(HOSTS);
const isFormat = oneOf(FORMATS);
const isKind = oneOf(KINDS);
const isStatus = oneOf(STATUSES);
const isIcon = oneOf(ICON_NAMES);
const iconOr = (v: string, fallback: IconName): IconName => (isIcon(v) ? v : fallback);

/** "S5" → "S.5", as the design writes secondary classes; other classes keep their names. */
export function levelOf(className: string | null): string {
  if (!className) return '';
  const secondary = /^S(\d)$/.exec(className);
  return secondary ? `S.${secondary[1]}` : className;
}

type Pic = (url: string | null | undefined) => Picture;

function careerOf(c: ApiCareer, pic: Pic): Career | null {
  if (!isArea(c.area)) return null;
  return {
    id: c.id,
    title: c.title,
    field: c.field,
    area: c.area,
    photo: pic(c.photo),
    icon: iconOr(c.icon, 'briefcase'),
    overview: c.overview,
    responsibilities: c.responsibilities,
    interests: c.interests,
    strengths: c.strengths,
    environments: c.environments,
    essentials: c.essentials,
    oLevel: c.o_level,
    pathways: c.pathways.flatMap((p) => (isRoute(p.level) ? [{ level: p.level, title: p.title, years: p.years }] : [])),
    progression: c.progression,
    related: c.related,
    // Universities and programs aren't served yet, so no career lists programs.
    programIds: [],
    market: c.market,
    advice: c.advice,
  };
}

function scholarshipOf(s: ApiScholarship): Scholarship | null {
  if (!isAward(s.type) || !isStudyLevel(s.level) || !isArea(s.area)) return null;
  return { ...s, type: s.type, level: s.level, area: s.area, icon: iconOr(s.icon, 'award') };
}

function eventOf(e: ApiEvent, pic: Pic): CareerEvent | null {
  if (!isHost(e.host_kind) || !isFormat(e.format) || !isKind(e.kind)) return null;
  const { host_kind: hostKind, ...rest } = e;
  return { ...rest, hostKind, format: e.format, kind: e.kind, area: isArea(e.area) ? e.area : null, photo: pic(e.photo) };
}

const kept = <T>(xs: readonly (T | null)[]): T[] => xs.filter((x): x is T => x !== null);

/** Career Compass as the design draws it, from the API; pictures are served from base. */
export function compassFromApi(api: Api, base: string, learner: CompassLearner): CC {
  const pic: Pic = (url) => (url ? { uri: `${base}${url}` } : undefined);
  const pics = (urls: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(urls).map(([k, u]) => [k, pic(u)]));
  const { compass: d, mine } = api;
  const careers = kept(d.careers.map((c) => careerOf(c, pic)));
  const photos: CompassPhotos = {
    hero: pic(d.photos.hero),
    heroPhone: pic(d.photos.hero_phone),
    assessment: pic(d.photos.assessment),
    interestsHero: pic(d.photos.interests_hero),
    directoryHero: pic(d.photos.directory_hero),
    journey: pics(d.photos.journey),
    heroes: pics(d.photos.heroes),
    art: pics(d.photos.art),
    interests: pics(d.photos.interests),
    careers: Object.fromEntries(careers.map((c) => [c.id, c.photo])),
    events: {},
    communities: {},
    counselors: {},
  };
  return {
    photos,
    tiles: d.tiles.map((t) => ({ key: t.key, label: t.label, photo: pic(t.photo) })),
    areas: kept(d.areas.map((a) => (isArea(a.id) && isIcon(a.icon) ? { id: a.id, label: a.label, icon: a.icon } : null))),
    learner: { name: learner.name, level: levelOf(learner.className), subjects: [...learner.subjects] },
    careers,
    universities: [],
    programs: [],
    scholarships: kept(d.scholarships.map(scholarshipOf)),
    options: d.options,
    answers: mine.answers,
    preferences: mine.preferences,
    saved: { careers: mine.saved_careers, programs: [], scholarships: mine.saved_scholarships, scholarshipPlans: mine.scholarship_plans, communities: [] },
    viewed: mine.viewed,
    actions: mine.actions,
    events: kept(d.events.map((e) => eventOf(e, pic))),
    registrations: Object.fromEntries(Object.entries(mine.registrations).filter(([, v]) => isStatus(v))),
    communities: [],
    groupSession: { id: '', title: '', host: '', date: '', time: '', photo: undefined },
    counseling: { included: 0, credits: 0, pricePerSessionUGX: 0, counselors: [], slots: [], booked: [], topics: [] },
  };
}

/** What the learner keeps in Career Compass, as the page holds it. */
export interface MineState {
  answers: Answers;
  preferences: Preferences;
  viewed: readonly string[];
  saves: {
    careers: readonly string[];
    scholarships: readonly string[];
    scholarshipPlans: readonly string[];
    actions: readonly CareerAction[];
    events: Readonly<Record<string, EventStatus>>;
  };
}

/** The learner's Career Compass in the API's words. */
export function mineOf(m: MineState): ApiMine {
  return {
    answers: { interests: [...m.answers.interests], strengths: [...m.answers.strengths], environments: [...m.answers.environments] },
    preferences: { ...m.preferences },
    saved_careers: [...m.saves.careers],
    saved_scholarships: [...m.saves.scholarships],
    scholarship_plans: [...m.saves.scholarshipPlans],
    viewed: [...m.viewed],
    actions: m.saves.actions.map((a) => ({ ...a })),
    registrations: { ...m.saves.events },
  };
}
