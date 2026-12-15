/**
 * Career Compass from the API (GET /api/v1/learner/careers/) in the shape the design draws, and the
 * learner's own Career Compass back in the API's words (PUT /api/v1/learner/careers/mine/). Only what
 * the design can draw is kept. Counsellors come from their own service (counselling-data.ts). The public
 * University & Programs Directory (GET /api/v1/universities/) draws the institutions and programs (directoryFromApi).
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';
import type { Career, CareerArea, CareerEvent, Community, CompassPhotos, Program, Scholarship, StudyLevelName, University } from '@/mock/career-compass';

import type { Answers } from './careers';
import type { Preferences } from './profile';
import type { CareerAction, EventStatus } from './saved';
import type { CC } from './useCompass';

type Api = components['schemas']['CareerCompass'];
type ApiMine = components['schemas']['CompassMine'];
type ApiCareer = components['schemas']['CompassCareer'];
type ApiScholarship = components['schemas']['CompassScholarship'];
type ApiEvent = components['schemas']['CompassEvent'];
type ApiDirectory = components['schemas']['Universities'];
type ApiUniversity = components['schemas']['CompassUniversity'];
type ApiProgram = components['schemas']['CompassProgram'];
type ApiCommunity = Api['compass']['communities'][number];
type ApiGroupSession = NonNullable<Api['compass']['group_session']>;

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
const INSTITUTIONS: readonly University['type'][] = ['University', 'College', 'Technical Institute', 'Vocational Provider'];
const OWNERSHIPS: readonly University['ownership'][] = ['Public', 'Private'];
const RECOGNITIONS: readonly University['verification']['status'][] = ['verified', 'pending'];
const AWARD_LEVELS: readonly Program['award'][] = ['Master', 'Bachelor', 'Diploma', 'Certificate'];
const MODES: readonly Program['mode'][] = ['Full-time', 'Part-time', 'Blended'];
const ACCREDITATIONS: readonly Program['accreditation']['status'][] = ['accredited', 'pending', 'not-accredited'];
/** The directory gives fees in shillings; a program priced in another currency isn't drawn. */
const SHILLINGS = 'UGX';
const MINOR_PER_SHILLING = 100;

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
const isInstitution = oneOf(INSTITUTIONS);
const isOwnership = oneOf(OWNERSHIPS);
const isRecognition = oneOf(RECOGNITIONS);
const isAwardLevel = oneOf(AWARD_LEVELS);
const isMode = oneOf(MODES);
const isAccreditation = oneOf(ACCREDITATIONS);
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
    programIds: c.program_ids,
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

function universityOf(u: ApiUniversity, pic: Pic): University | null {
  const { status, source, on } = u.verification;
  if (!isInstitution(u.type) || !isOwnership(u.ownership) || !isRecognition(status)) return null;
  return { ...u, type: u.type, ownership: u.ownership, photo: pic(u.photo), crest: pic(u.crest), verification: { status, source, on } };
}

function programOf(p: ApiProgram): Program | null {
  const { status, verified_on: verifiedOn, evidence } = p.accreditation;
  if (p.currency !== SHILLINGS || !isAwardLevel(p.award) || !isMode(p.mode) || !isAccreditation(status)) return null;
  return {
    id: p.id,
    universityId: p.university_id,
    title: p.title,
    award: p.award,
    faculty: p.faculty,
    campus: p.campus,
    years: p.years,
    mode: p.mode,
    essentials: p.essentials,
    minimum: p.minimum,
    feesUGX: p.fees_minor / MINOR_PER_SHILLING,
    accreditation: { status, verifiedOn, evidence },
    deadline: p.deadline,
    scholarshipIds: p.scholarship_ids,
  };
}

function communityOf(g: ApiCommunity, pic: Pic): Community {
  const { active_this_week: activeThisWeek, photo, ...rest } = g;
  return { ...rest, activeThisWeek, photo: pic(photo) ?? null };
}

const NO_GROUP_SESSION = { id: '', title: '', host: '', date: '', time: '', photo: undefined };

const groupSessionOf = (gs: ApiGroupSession | null, pic: Pic): CC['groupSession'] => (gs ? { ...gs, photo: pic(gs.photo) } : NO_GROUP_SESSION);

const kept = <T>(xs: readonly (T | null)[]): T[] => xs.filter((x): x is T => x !== null);

const picFrom =
  (base: string): Pic =>
  (url) =>
    url ? { uri: `${base}${url}` } : undefined;

/** What a Career Compass holds before anyone has answered, saved or booked anything. */
const NOTHING_KEPT = {
  answers: { interests: [], strengths: [], environments: [] },
  preferences: {},
  saved: { careers: [], programs: [], institutions: [], scholarships: [], scholarshipPlans: [], communities: [] },
  viewed: [],
  actions: [],
  registrations: {},
  communities: [],
  groupSession: NO_GROUP_SESSION,
  counseling: { included: 0, credits: 0, pricePerSessionUGX: 0, counselors: [], slots: [], booked: [], topics: [] },
} satisfies Partial<CC>;

/**
 * The public University & Programs Directory as the design draws it: the institutions Maple
 * published, their programs (fees in shillings), the scholarships and events they point to, and a
 * visitor who has kept nothing. Pictures are served from base.
 */
export function directoryFromApi(api: ApiDirectory, base: string): CC {
  const pic = picFrom(base);
  const universities = kept(api.universities.map((u) => universityOf(u, pic)));
  const listed = new Set(universities.map((u) => u.id));
  const photos: CompassPhotos = {
    hero: undefined,
    heroPhone: undefined,
    assessment: undefined,
    interestsHero: undefined,
    directoryHero: pic(api.directory_hero),
    journey: {},
    heroes: {},
    art: {},
    interests: {},
    careers: {},
    events: {},
    communities: {},
    counselors: {},
  };
  return {
    ...NOTHING_KEPT,
    photos,
    tiles: [],
    areas: [],
    learner: { name: '', level: '', subjects: [] },
    careers: [],
    universities,
    programs: kept(api.programs.map(programOf)).filter((p) => listed.has(p.universityId)),
    scholarships: kept(api.scholarships.map(scholarshipOf)),
    options: { interests: [], strengths: [], environments: [] },
    events: kept(api.events.map((e) => eventOf(e, pic))),
  };
}

/** Career Compass as the design draws it, from the API; pictures are served from base. */
export function compassFromApi(api: Api, base: string, learner: CompassLearner): CC {
  const pic = picFrom(base);
  const pics = (urls: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(urls).map(([k, u]) => [k, pic(u)]));
  const { compass: d, mine } = api;
  const careers = kept(d.careers.map((c) => careerOf(c, pic)));
  const universities = kept(d.universities.map((u) => universityOf(u, pic)));
  const listed = new Set(universities.map((u) => u.id));
  const communities = d.communities.map((g) => communityOf(g, pic));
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
    communities: Object.fromEntries(communities.flatMap((g) => (g.photo ? [[g.id, g.photo]] : []))),
    counselors: {},
  };
  return {
    photos,
    tiles: d.tiles.map((t) => ({ key: t.key, label: t.label, photo: pic(t.photo) })),
    areas: kept(d.areas.map((a) => (isArea(a.id) && isIcon(a.icon) ? { id: a.id, label: a.label, icon: a.icon } : null))),
    learner: { name: learner.name, level: levelOf(learner.className), subjects: [...learner.subjects] },
    careers,
    universities,
    programs: kept(d.programs.map(programOf)).filter((p) => listed.has(p.universityId)),
    scholarships: kept(d.scholarships.map(scholarshipOf)),
    options: d.options,
    answers: mine.answers,
    preferences: mine.preferences,
    saved: {
      careers: mine.saved_careers,
      programs: mine.saved_programs,
      institutions: mine.saved_institutions,
      scholarships: mine.saved_scholarships,
      scholarshipPlans: mine.scholarship_plans,
      communities: mine.communities,
    },
    viewed: mine.viewed,
    actions: mine.actions,
    events: kept(d.events.map((e) => eventOf(e, pic))),
    registrations: Object.fromEntries(Object.entries(mine.registrations).filter(([, v]) => isStatus(v))),
    communities,
    groupSession: groupSessionOf(d.group_session, pic),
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
    programs: readonly string[];
    institutions: readonly string[];
    communities: readonly string[];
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
    saved_programs: [...m.saves.programs],
    saved_institutions: [...m.saves.institutions],
    communities: [...m.saves.communities],
    viewed: [...m.viewed],
    actions: m.saves.actions.map((a) => ({ ...a })),
    registrations: { ...m.saves.events },
  };
}
