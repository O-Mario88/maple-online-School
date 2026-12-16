/**
 * The learner's Explore & Learn page as the design draws it, from the API: Maple's catalogue
 * (GET /api/v1/catalogue/), the learner's set-up country (GET /api/v1/curriculum/setup/), their subject
 * marks and their classes' live sessions. What Maple keeps no record of (learner counts, sizes, progress,
 * teachers' picks, daily goals, reminders, shorts and practice) is left out, and the page hides it.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { Tone } from '@/features/portal/tokens';
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import { ANY_CURRICULUM, type Curriculum, type Goal, type Kind, type Offering, type Session } from './explore';

type Item = components['schemas']['CatalogueItem'];
type LiveSession = components['schemas']['LiveSession'];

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

export interface ExploreSources {
  catalogue: readonly Item[];
  /** The country of the learner's set-up, if they made one. */
  country: string | null;
  /** Their marked subjects: the class and its total. */
  marks: readonly { subject: string; score: number }[];
  sessions: readonly LiveSession[];
  /** The picture the home uses for live classes. */
  livePhoto: Picture | null;
  now: Date;
  base?: string;
}

/** The catalogue's kinds as the page's categories; short lessons wait for the shorts feed. */
const KINDS: Readonly<Partial<Record<Item['kind'], Kind>>> = { course: 'Subjects', paper: 'Past Papers', live: 'Live Classes', bootcamp: 'Live Classes' };
/**
 * The curriculum a catalogue board stands for, where it has its own name: Uganda's is Uganda CBC, which UNEB examines.
 * Other boards are named as the catalogue names them.
 */
const CURRICULUM_OF_BOARD: Readonly<Record<string, { name: Curriculum; short: string }>> = { UNEB: { name: 'Uganda CBC', short: 'CBC' } };
const curriculumOf = (board: string): Curriculum => CURRICULUM_OF_BOARD[board]?.name ?? board;
/** The design's order of curricula. */
const BOARDS: readonly Curriculum[] = ['Uganda CBC', 'KCSE', 'WAEC', 'IGCSE', 'IB', 'Common Core', 'Cambridge'];
const COUNTRY_BOARDS: Readonly<Record<string, Curriculum>> = { UG: 'Uganda CBC', KE: 'KCSE', NG: 'WAEC', GH: 'WAEC' };

/** A card's badge: a past paper names the body that set it; anything else names the curriculum it teaches. */
function badgeOf(i: Item, kind: Kind): string {
  const own = CURRICULUM_OF_BOARD[i.board];
  const badge = i.board === ANY_CURRICULUM || i.meta.includes(i.board) ? i.meta : `${i.board} • ${i.meta}`;
  return own && kind !== 'Past Papers' ? badge.replace(i.board, own.short) : badge;
}
const CATEGORIES: readonly ExploreCategory[] = [
  { kind: 'Subjects', icon: 'book', tone: 'blue', note: 'Full subjects by top teachers', href: '/learn/explore' },
  { kind: 'Past Papers', icon: 'clipboard', tone: 'purple', note: 'Real exams with marking', href: '/learn/past-papers' },
  { kind: 'Live Classes', icon: 'live', tone: 'red', note: 'Join teachers live', href: '/learn/live' },
  { kind: 'Library', icon: 'library', tone: 'grey', note: 'Books and notes', href: '/learn/library' },
];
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

function courseFrom(i: Item, kind: Kind, base: string): ExploreCourse {
  const image = (url: string | null): Picture | null => (url ? { uri: `${base}${url}` } : null);
  return {
    id: i.slug,
    title: i.title,
    kind,
    curriculum: curriculumOf(i.board),
    subject: i.subject,
    level: i.level,
    rating: i.reviews > 0 ? i.rating : 0,
    popularity: i.popularity,
    learners: null,
    progress: 0,
    teacher: i.teacher,
    photo: image(i.photo_url),
    face: image(i.teacher_photo_url),
    badge: badgeOf(i, kind),
    size: null,
    lessons: null,
    href: i.has_page ? { pathname: '/courses/[slug]', params: { slug: i.slug } } : null,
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

export function exploreFromApi(src: ExploreSources): ExplorePage {
  const base = src.base ?? API_URL;
  const catalogue = src.catalogue.flatMap((i) => {
    const kind = KINDS[i.kind];
    return kind ? [courseFrom(i, kind, base)] : [];
  });
  const boards = new Set(catalogue.map((c) => c.curriculum));
  const curricula = BOARDS.filter((b) => boards.has(b));
  const home = src.country ? COUNTRY_BOARDS[src.country] : undefined;
  const subjects = [...new Set(catalogue.map((c) => c.subject))];
  const sessions = src.sessions.flatMap((s) => (s.status === 'scheduled' && s.scheduled_start ? [liveFrom(s, localStamp(new Date(s.scheduled_start)), src.livePhoto)] : []));
  return {
    NOW: localStamp(src.now),
    catalogue,
    curricula,
    myCurriculum: home && curricula.includes(home) ? home : (curricula[0] ?? BOARDS[0]),
    weakest: weakestSubjects(src.marks, subjects),
    categories: CATEGORIES,
    subjects: subjectsOf(catalogue),
    goals: [],
    sessions,
    canRemind: false,
  };
}
