/**
 * A learner's course from the API (GET /api/v1/learner/course/) in the shape the design draws: the
 * class's description, curriculum topics as its modules (with the teacher's guide, files and pictures),
 * the lessons the class has run on each, the learner's progress (how much of each lesson they watched),
 * the class average and end, the cohort's study squad and the learner's badges in the class. Offline
 * downloads (Premium, not built yet) stay out, and the page hides them.
 */
import { iconArt, type Picture, type Tone } from '@/components/picture';
import type { Href } from 'expo-router';

import { apiLink } from '@/lib/api/api-url';
import type { components } from '@/lib/api/schema';
import type { Domain, GenericSkill } from '@/lib/cbc';
import { ICON_NAMES, type IconName } from '@/lib/icons';

type Api = components['schemas']['LearnerCourse'];
type ApiModule = Api['modules'][number];
type ApiLesson = ApiModule['lessons'][number];

/** Where a lesson opens: a class's, or with course one of a teacher's published course; the sample's without an id. */
export function lessonHref(id: number | null | undefined, course?: number): Href {
  if (id === undefined || id === null) return '/learn/lesson';
  return { pathname: '/learn/lesson', params: { id: String(id), ...(course === undefined ? {} : { course: String(course) }) } };
}

export interface CourseLesson {
  id?: number;
  /** The teacher's published course it is in; none for a class's lesson. */
  course?: number;
  title: string;
  kind: string;
  length: string;
  status: 'done' | 'current' | 'todo';
  thumb: Picture;
  domain?: Domain;
}

export interface CourseModule {
  n: number;
  title: string;
  progress: number;
  icon: Picture;
}

/** The course as the design draws it (the sample course has this shape too). */
export interface Course {
  id: string;
  subject: string;
  level: string;
  subjectIcon: Picture;
  title: string;
  sub: string;
  progress: number;
  /** Whether progress is the share of the lessons' time, where the lessons have videos. */
  byTime?: boolean;
  hero: Picture | null;
  heroPhone: Picture | null;
  stats: readonly { icon: Picture; value: string; label: string }[];
  modules: readonly CourseModule[];
  current: { title: string; sub: string; size: string; outcomes: readonly string[]; skills: readonly GenericSkill[]; lessons: readonly CourseLesson[] };
  /** url is where a teacher's own file or link opens; the others open in the Library. */
  resources: readonly { id?: string; url?: string; title: string; meta: string; icon: Picture }[];
  /** inProgress is null when Maple can't tell a lesson started from one not started. */
  progressBreakdown: { completed: number; inProgress: number | null; notStarted: number };
  /** faces is the sample's strip of faces, or a real squad's members' pictures in turn. */
  squad: { learners: number; faces: Picture | readonly Picture[]; more: number; slug?: string; joined?: boolean } | null;
  badges: readonly { title: string; detail: string; icon: Picture }[];
}

/** A course from the API: which module is open, and the lesson to continue (null when all are done). */
export interface ApiCourse extends Course {
  open: number;
  next: number | null;
}

const SUBJECT_ICONS: readonly (readonly [RegExp, IconName, Tone])[] = [
  [/math/i, 'calculator', 'blue'],
  [/english|literature|reading/i, 'book', 'green'],
  [/science|biology|chemistry|physics/i, 'flask', 'teal'],
  [/social|geography|history/i, 'globe', 'amber'],
  [/ict|computer/i, 'screen', 'blue'],
  [/religious/i, 'heart', 'slate'],
];

const subjectIcon = (subject: string): Picture => {
  const hit = SUBJECT_ICONS.find(([pattern]) => pattern.test(subject));
  return hit ? iconArt(hit[1], hit[2]) : iconArt('book', 'blue');
};

/** "P7" is Primary 7 and "S2" Senior 2; other class names stay as they are. */
export function levelName(level: string): string {
  const m = /^([PS])(\d+)$/.exec(level.trim());
  if (!m) return level;
  return `${m[1] === 'P' ? 'Primary' : 'Senior'} ${m[2]}`;
}

const minutes = (seconds: number) => Math.round(seconds / 60);

function duration(seconds: number): string {
  const total = minutes(seconds);
  const h = Math.floor(total / 60);
  return h > 0 ? `${h}h ${total % 60}m` : `${total}m`;
}

const share = (done: number, all: number) => (all > 0 ? done / all : 0);

/** How far through lessons the learner is: the share of their recordings watched, or of them done without any. */
function progressOf(lessons: readonly ApiLesson[]): number {
  const seconds = lessons.reduce((sum, l) => sum + l.seconds, 0);
  if (seconds > 0) return share(lessons.reduce((sum, l) => sum + l.watched, 0), seconds);
  return share(lessons.filter((l) => l.done).length, lessons.length);
}

const DAY_MS = 86_400_000;

/** The time left until the class ends, as the design writes it ("6 weeks", "3 days"). */
export function endsIn(endsOn: string, today: Date): string {
  const days = Math.max(0, Math.round((Date.parse(`${endsOn}T00:00:00`) - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / DAY_MS));
  if (days >= 14) return `${Math.round(days / 7)} weeks`;
  return days === 1 ? '1 day' : `${days} days`;
}

const FILE_TYPES: Readonly<Record<string, string>> = { 'application/pdf': 'PDF' };

/** How the design draws a file of each library kind. */
const FILE_ICONS: Readonly<Record<string, readonly [IconName, Tone]>> = {
  notes: ['doc', 'red'],
  textbook: ['notes', 'blue'],
  worksheet: ['clipboard', 'green'],
  mock_exam: ['clipboard', 'green'],
  document: ['bulb', 'amber'],
};

const isIcon = (name: string): name is IconName => (ICON_NAMES as readonly string[]).includes(name);

/** A stored icon as a tile, or the fallback when there is none (or the app doesn't know it). */
function artOf(icon: { name: string; tone: Tone } | null | undefined, fallback: IconName, tone: Tone = 'blue'): Picture {
  return icon && isIcon(icon.name) ? iconArt(icon.name, icon.tone) : iconArt(fallback, tone);
}

function fileIcon(kind: string): Picture {
  const [icon, tone] = FILE_ICONS[kind] ?? ['doc', 'blue'];
  return iconArt(icon, tone);
}

/** A file's line as the design writes it ("PDF • 2 MB"). */
export function fileMeta(contentType: string, bytes: number): string {
  const type = FILE_TYPES[contentType] ?? 'File';
  const size = bytes >= 1 << 20 ? `${Math.round(bytes / (1 << 20))} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${type} • ${size}`;
}

/** The course as the design draws it, with module open (1-based) shown; pictures are served from base. course is a teacher's published course. */
/** The module (from 1) a lesson is in. */
export function moduleOf(api: Api, lesson: number | undefined): number | undefined {
  const i = lesson === undefined ? -1 : api.modules.findIndex((m) => m.lessons.some((l) => l.id === lesson));
  return i < 0 ? undefined : i + 1;
}

export function courseFromApi(api: Api, base: string, open?: number, today: Date = new Date(), course?: number): ApiCourse {
  const pic = (url: string | null | undefined): Picture | null => (url ? { uri: `${base}${url}` } : null);
  const lessons = api.modules.flatMap((m) => m.lessons);
  const done = lessons.filter((l) => l.done).length;
  const started = lessons.filter((l) => l.started).length;
  const seconds = lessons.reduce((sum, l) => sum + l.seconds, 0);
  const next = lessons.find((l) => !l.done)?.id ?? null;
  const onNext = api.modules.findIndex((m) => m.lessons.some((l) => l.id === next));
  const chosen = open !== undefined && open >= 1 && open <= api.modules.length ? open : onNext >= 0 ? onNext + 1 : api.modules.length > 0 ? 1 : 0;
  const thumbs = api.photos.lessons.map((u) => pic(u) as Picture);
  const hero = pic(api.photos.hero) ?? pic(api.photos.hero_phone);
  const stats = [
    { icon: iconArt('play', 'blue'), value: String(lessons.length), label: 'Lessons' },
    ...(seconds > 0 ? [{ icon: iconArt('clock', 'blue'), value: duration(seconds), label: 'Total time' }] : []),
    ...(api.class_average === null ? [] : [{ icon: iconArt('trophy', 'amber'), value: `${api.class_average}%`, label: 'Class average' }]),
    ...(api.ends_on ? [{ icon: iconArt('calendar', 'blue'), value: 'Ends in', label: endsIn(api.ends_on, today) }] : []),
  ];
  const mod = api.modules[chosen - 1];
  const { cohort } = api;
  return {
    id: String(api.id),
    subject: api.subject,
    level: levelName(api.level),
    subjectIcon: subjectIcon(api.subject),
    title: api.title,
    sub: api.description,
    progress: progressOf(lessons),
    byTime: seconds > 0,
    hero,
    heroPhone: pic(api.photos.hero_phone) ?? hero,
    stats,
    modules: api.modules.map((m, i) => ({
      n: i + 1,
      title: m.name,
      progress: progressOf(m.lessons),
      icon: artOf(m.icon, 'layers'),
    })),
    current: current(mod, chosen, thumbs, next, course),
    resources: (mod?.resources ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      meta: r.url && !r.content_type ? 'Link' : fileMeta(r.content_type, r.size_bytes),
      ...(r.url ? { url: apiLink(r.url, base) } : {}),
      icon: fileIcon(r.kind),
    })),
    progressBreakdown: { completed: done, inProgress: started, notStarted: lessons.length - done - started },
    squad: cohort.squad
      ? {
          learners: cohort.learners,
          faces: cohort.faces.map((u) => pic(u) as Picture),
          more: Math.max(0, cohort.members - cohort.faces.length),
          slug: cohort.squad,
          joined: cohort.joined,
        }
      : null,
    badges: api.badges.map((b) => ({ title: b.title, detail: b.detail, icon: artOf(b.icon, 'award', 'amber') })),
    open: chosen,
    next,
  };
}

/** The open module; only the learner's next lesson in the whole course is current. */
function current(m: ApiModule | undefined, n: number, thumbs: readonly Picture[], next: number | null, course?: number): Course['current'] {
  if (!m) return { title: '', sub: '', size: '', outcomes: [], skills: [], lessons: [] };
  const lesson = (l: ApiLesson, i: number): CourseLesson => ({
    id: l.id,
    ...(course === undefined ? {} : { course }),
    title: `${i + 1}. ${l.title}`,
    kind: l.kind === 'practice' ? 'Practice' : l.seconds > 0 ? 'Video lesson' : 'Lesson',
    length: l.kind === 'practice' && l.questions ? `${l.questions} questions` : l.seconds > 0 ? `${minutes(l.seconds)} min` : '',
    status: l.done ? 'done' : l.id === next ? 'current' : 'todo',
    thumb: thumbs.length > 0 ? thumbs[i % thumbs.length] : iconArt('play', 'blue'),
    ...(l.domain ? { domain: l.domain } : {}),
  });
  return {
    title: `Module ${n}: ${m.name}`,
    sub: m.description,
    size: `${m.lessons.length} ${m.lessons.length === 1 ? 'lesson' : 'lessons'}`,
    outcomes: m.outcomes,
    skills: m.skills,
    lessons: m.lessons.map(lesson),
  };
}

/** "17% of the lesson time", or "17% complete" where the lessons have no videos. */
export const progressText = (c: Pick<Course, 'progress' | 'byTime'>) => `${Math.round(c.progress * 100)}% ${c.byTime ? 'of the lesson time' : 'complete'}`;

/** The progress card's count of finished lessons: "1 lesson completed", "4 lessons completed". */
export const completedText = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'} completed`;
