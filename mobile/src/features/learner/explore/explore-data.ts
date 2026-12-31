/**
 * The learner's Explore & Learn page as the design draws it, from the API: Maple's catalogue for the learner's
 * curriculum with each item's class, stage, size, learners, the learner's progress and the teacher who set it, the
 * curriculum's stages and the curricula they study (GET /api/v1/learner/catalogue/), their goals for the day
 * (GET /api/v1/learner/home/day-goals/), their subject marks, their classes' live sessions and Maple's open classes.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { Tone } from '@/features/portal/tokens';
import { resolveSubjectKey } from '@/features/learner/subjects/subject-nav';
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import { ANY_CURRICULUM, type Curriculum, type Goal, type Kind, type Offering, offeringSize, type Session } from './explore';

type Item = components['schemas']['LearnerCatalogueItem'];
type LiveSession = components['schemas']['LiveSession'];
type OpenClass = components['schemas']['OpenClass'];
type DayGoal = components['schemas']['LearnerDayGoal'];

export interface ExploreCourse extends Offering {
  teacher: string;
  photo: Picture | null;
  face: Picture | null;
  /** The corner badge: the board and the level or paper. */
  badge: string;
  /** How big it is ("36 lessons"), where that is known. */
  size: string | null;
  lessons: number | null;
  /** Where the card opens; null when the offering has no page yet. */
  href: Href | null;
}

export interface ExploreLive extends Session {
  subject: string;
  teacher: string;
  photo: Picture | null;
  /** How many are in the room now, where that is known. */
  attendees: number | null;
  /** The API's session, for joining its room; sample builds have none. */
  sessionId?: number;
  /** The API's open class, for joining its room and setting a reminder. */
  openClassId?: number;
}

export interface ExploreCategory {
  kind: Kind;
  icon: IconName;
  tone: Tone;
  note: string;
  href: Href;
}

export interface ExploreSubject {
  name: string;
  icon: IconName;
  tone: Tone;
}

export interface ExplorePage {
  /** Now, local, YYYY-MM-DDTHH:mm. */
  NOW: string;
  catalogue: readonly ExploreCourse[];
  curricula: readonly Curriculum[];
  myCurriculum: Curriculum;
  /** The learner's own class, offered first among the classes; the sample's comes first already. */
  myClass?: string;
  /** The learner's weakest subjects, weakest first. */
  weakest: readonly string[];
  categories: readonly ExploreCategory[];
  subjects: readonly ExploreSubject[];
  /** Today's goals; none hides the card. */
  goals: readonly Goal[];
  sessions: readonly ExploreLive[];
  /** Whether the learner can ask to be reminded of a class. */
  canRemind: boolean;
}

/** What the page's controls do in a real build; a sample build has none and only says what would happen. */
export interface ExploreActions {
  /** Ticks one of today's goals on or off. */
  tick(id: string, done: boolean): Promise<void>;
  /** Sets a reminder before a class. */
  remind(s: ExploreLive): Promise<void>;
  /** Opens an open class's room. */
  joinOpen(id: number): Promise<void>;
}

export interface ExploreSources {
  /** The catalogue for the learner's curriculum and for any curriculum (GET /api/v1/learner/catalogue/). */
  catalogue: readonly Item[];
  /** The curricula the learner studies, the one the catalogue is for first. */
  curricula: readonly { code: string; name: string }[];
  /** The curriculum's stages to browse, the learner's own first; none leaves the curricula as the chips. */
  stages: readonly string[];
  /** The learner's goals for today. */
  goals: readonly DayGoal[];
  /** The learner's own class (S3), where they have one. */
  myClass?: string;
  /** The subjects the learner studies, so a card for one of them opens that subject's own page. */
  studied?: readonly { key: string; slug: string; name: string }[];
  /** Maple's open classes for the curriculum around today. */
  openClasses: readonly OpenClass[];
  /** Their marked subjects: the class and its total. */
  marks: readonly { subject: string; score: number }[];
  sessions: readonly LiveSession[];
  /** The picture the home uses for live classes. */
  livePhoto: Picture | null;
  now: Date;
  base?: string;
}

/** The catalogue's kinds as the page's categories; short lessons wait for the shorts feed. */
const KINDS: Readonly<Partial<Record<Item['kind'], Kind>>> = { course: 'Subjects', paper: 'Past Papers', live: 'Live Classes', bootcamp: 'Live Classes', practice: 'Practice' };
/**
 * A board's short name for the curriculum it examines, where the curriculum has its own: UNEB examines Uganda CBC.
 * Other boards are named as the catalogue names them.
 */
const CURRICULUM_OF_BOARD: Readonly<Record<string, { short: string }>> = { UNEB: { short: 'CBC' } };

/**
 * A card's badge: an item for one class names the curriculum and the class ("CBC • S3"); otherwise a past paper names
 * the body that set it and anything else names the curriculum it teaches.
 */
function badgeOf(i: Item, kind: Kind): string {
  const own = CURRICULUM_OF_BOARD[i.board];
  if (i.class_level) return `${own?.short ?? i.board} • ${i.class_level}`;
  const badge = i.board === ANY_CURRICULUM || i.meta.includes(i.board) ? i.meta : `${i.board} • ${i.meta}`;
  return own && kind !== 'Past Papers' ? badge.replace(i.board, own.short) : badge;
}
type Notes = Readonly<Record<Kind, string>>;
/** What each category holds, as the design describes it for Uganda's curriculum. */
const UGANDA_NOTES: Notes = {
  Subjects: 'CBC subjects by class',
  'Past Papers': 'UNEB PLE, UCE & UACE',
  'Live Classes': '40-min CBC periods',
  Shorts: '60-sec topic recaps',
  Practice: 'Foundation & Applied',
  Library: 'CBC books & notes',
};
/** The same for a curriculum the design has no words for. */
const OTHER_NOTES: Notes = {
  Subjects: 'Subjects by class',
  'Past Papers': 'Exam papers with marking',
  'Live Classes': 'Join teachers live',
  Shorts: '60-sec topic recaps',
  Practice: 'Questions to practise',
  Library: 'Books and notes',
};
const NOTES_OF_CURRICULUM: Readonly<Record<string, Notes>> = { UG_CBC: UGANDA_NOTES };
const CATEGORY_ART: readonly Omit<ExploreCategory, 'note'>[] = [
  { kind: 'Subjects', icon: 'book', tone: 'blue', href: '/learn/subjects' },
  { kind: 'Past Papers', icon: 'clipboard', tone: 'purple', href: '/learn/past-papers' },
  { kind: 'Live Classes', icon: 'live', tone: 'red', href: '/learn/live' },
  { kind: 'Shorts', icon: 'play', tone: 'orange', href: '/learn/shorts' },
  { kind: 'Practice', icon: 'timer', tone: 'green', href: '/learn/paper' },
  { kind: 'Library', icon: 'library', tone: 'grey', href: '/learn/library' },
];
const categoriesFor = (code: string | undefined): ExploreCategory[] => {
  const notes = (code && NOTES_OF_CURRICULUM[code]) || OTHER_NOTES;
  return CATEGORY_ART.map((c) => ({ ...c, note: notes[c.kind] }));
};
/** Where a card opens that has no course page: the page for its kind. */
const KIND_PAGE: Readonly<Partial<Record<Kind, Href>>> = { Subjects: '/learn/subjects', 'Past Papers': '/learn/past-papers', 'Live Classes': '/learn/live', Practice: '/learn/paper' };
const SUBJECT_ART: Readonly<Record<string, Omit<ExploreSubject, 'name'>>> = {
  Mathematics: { icon: 'chart', tone: 'blue' },
  English: { icon: 'book', tone: 'purple' },
  Biology: { icon: 'sparkle', tone: 'green' },
  Chemistry: { icon: 'layers', tone: 'orange' },
  Physics: { icon: 'live', tone: 'red' },
  History: { icon: 'clock', tone: 'grey' },
};
const OTHER_SUBJECT: Omit<ExploreSubject, 'name'> = { icon: 'book', tone: 'grey' };
const SUBJECTS_SHOWN = 6;

const pad = (n: number) => String(n).padStart(2, '0');

/** A moment as the page's local stamp, YYYY-MM-DDTHH:mm. */
export function localStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Where a card opens: the teacher's course it is, its course page, or else what it names once it belongs to a class: the
 * learner's own subject (its exercises for a practice set), or the past papers of its subject. Only a card for a class or
 * subject the learner doesn't take opens the page for its kind (audit A82: every card did).
 */
function hrefOf(i: Item, kind: Kind, src: Pick<ExploreSources, 'studied' | 'myClass'>): Href | null {
  if (i.teacher_course) return { pathname: '/learn/course', params: { course: String(i.teacher_course) } };
  if (i.has_page) return { pathname: '/courses/[slug]', params: { slug: i.slug } };
  if (!i.class_level) return null;
  if (kind === 'Past Papers') return { pathname: '/learn/past-papers', params: { subject: i.subject } };
  const key = i.class_level === src.myClass ? resolveSubjectKey(i.subject, src.studied ?? []) : null;
  if (key && kind === 'Subjects') return { pathname: '/learn/subjects/[key]', params: { key } };
  if (key && kind === 'Practice') return { pathname: '/learn/subjects/[key]', params: { key, tab: 'exercises' } };
  return KIND_PAGE[kind] ?? null;
}

function courseFrom(i: Item, kind: Kind, base: string, staged: boolean, src: ExploreSources): ExploreCourse {
  const image = (url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);
  return {
    id: i.slug,
    title: i.title,
    kind,
    // With stages as the chips, an item for no one stage belongs to every stage of the curriculum.
    curriculum: (staged ? i.stage : i.curriculum) || ANY_CURRICULUM,
    subject: i.subject,
    level: i.class_level || i.level,
    rating: i.reviews > 0 ? i.rating : 0,
    popularity: i.popularity,
    learners: i.learners > 0 ? i.learners : null,
    progress: i.progress,
    ...(i.assigned_by ? { assignedBy: i.assigned_by } : {}),
    ...(i.added_on ? { added: i.added_on } : {}),
    teacher: i.teacher,
    photo: image(i.photo_url),
    face: image(i.teacher_photo_url),
    badge: badgeOf(i, kind),
    size: i.size ? offeringSize(kind, i.size) : null,
    lessons: i.size ?? null,
    href: hrefOf(i, kind, src),
  };
}

/** The catalogue's subjects in the learner's lowest-marked classes, lowest first. */
function weakestSubjects(marks: ExploreSources['marks'], subjects: readonly string[]): string[] {
  const found = [...marks]
    .sort((a, b) => a.score - b.score)
    .map((m) => subjects.find((s) => m.subject.toLowerCase().includes(s.toLowerCase())))
    .filter((s): s is string => s !== undefined);
  return [...new Set(found)];
}

/** The catalogue's subjects, most offerings first (ties by name), each with its icon. */
function subjectsOf(catalogue: readonly ExploreCourse[]): ExploreSubject[] {
  const counts = new Map<string, number>();
  for (const c of catalogue) counts.set(c.subject, (counts.get(c.subject) ?? 0) + 1);
  return [...counts.entries()]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, SUBJECTS_SHOWN)
    .map(([name]) => ({ name, ...(SUBJECT_ART[name] ?? OTHER_SUBJECT) }));
}

function liveFrom(s: LiveSession, start: string, photo: Picture | null): ExploreLive {
  return { id: String(s.id), sessionId: s.id, title: s.title, subject: s.subject, teacher: s.hostName, start, minutes: s.duration_minutes, photo, attendees: null };
}

const MINUTE_MS = 60_000;

function openFrom(c: OpenClass, base: string, fallback: Picture | null): ExploreLive {
  const starts = new Date(c.starts_at);
  return {
    id: `open-${c.id}`,
    openClassId: c.id,
    title: c.title,
    subject: c.subject,
    teacher: c.host_name,
    start: localStamp(starts),
    minutes: Math.round((new Date(c.ends_at).getTime() - starts.getTime()) / MINUTE_MS),
    photo: c.class_photo_url ? { uri: `${base}${c.class_photo_url}` } : fallback,
    attendees: c.watching > 0 ? c.watching : null,
  };
}

export function exploreFromApi(src: ExploreSources): ExplorePage {
  const base = src.base ?? API_URL;
  const staged = src.stages.length > 0;
  const catalogue = src.catalogue.flatMap((i) => {
    const kind = KINDS[i.kind];
    return kind ? [courseFrom(i, kind, base, staged, src)] : [];
  });
  const curricula = staged ? [...src.stages] : src.curricula.map((c) => c.name);
  const subjects = [...new Set(catalogue.map((c) => c.subject))];
  const school = src.sessions.flatMap((s) => (s.status === 'scheduled' && s.scheduled_start ? [liveFrom(s, localStamp(new Date(s.scheduled_start)), src.livePhoto)] : []));
  const open = src.openClasses.map((c) => openFrom(c, base, src.livePhoto));
  return {
    NOW: localStamp(src.now),
    catalogue,
    curricula,
    myCurriculum: curricula[0] ?? ANY_CURRICULUM,
    ...(src.myClass ? { myClass: src.myClass } : {}),
    weakest: weakestSubjects(src.marks, subjects),
    categories: categoriesFor(src.curricula[0]?.code),
    subjects: subjectsOf(catalogue),
    goals: src.goals.map((g) => ({ id: String(g.id), label: g.label, done: g.done })),
    sessions: [...open, ...school],
    canRemind: true,
  };
}
