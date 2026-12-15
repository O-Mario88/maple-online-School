/**
 * A learner's course from the API (GET /api/v1/learner/course/) in the shape the design draws: the
 * class's curriculum topics as its modules, the lessons the class has run on each, and the learner's
 * progress (the lessons they attended). What Maple can't count yet (class average, end date, files,
 * squad, badges, skills, offline downloads) comes back empty, and the page hides it.
 */
import { iconArt, type Picture, type Tone } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import type { Domain, GenericSkill } from '@/lib/cbc';
import type { IconName } from '@/lib/icons';

type Api = components['schemas']['LearnerCourse'];
type ApiModule = Api['modules'][number];
type ApiLesson = ApiModule['lessons'][number];

export interface CourseLesson {
  id?: number;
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
  hero: Picture | null;
  heroPhone: Picture | null;
  stats: readonly { icon: Picture; value: string; label: string }[];
  modules: readonly CourseModule[];
  current: { title: string; sub: string; size: string; outcomes: readonly string[]; skills: readonly GenericSkill[]; lessons: readonly CourseLesson[] };
  resources: readonly { title: string; meta: string; icon: Picture }[];
  /** inProgress is null when Maple can't tell a lesson started from one not started. */
  progressBreakdown: { completed: number; inProgress: number | null; notStarted: number };
  squad: { learners: number; faces: Picture; more: number } | null;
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

/** The course as the design draws it, with module open (1-based) shown; pictures are served from base. */
export function courseFromApi(api: Api, base: string, open?: number): ApiCourse {
  const pic = (url: string | null | undefined): Picture | null => (url ? { uri: `${base}${url}` } : null);
  const lessons = api.modules.flatMap((m) => m.lessons);
  const done = lessons.filter((l) => l.done).length;
  const seconds = lessons.reduce((sum, l) => sum + l.seconds, 0);
  const next = lessons.find((l) => !l.done)?.id ?? null;
  const onNext = api.modules.findIndex((m) => m.lessons.some((l) => l.id === next));
  const chosen = open !== undefined && open >= 1 && open <= api.modules.length ? open : onNext >= 0 ? onNext + 1 : api.modules.length > 0 ? 1 : 0;
  const thumbs = api.photos.lessons.map((u) => pic(u) as Picture);
  const hero = pic(api.photos.hero) ?? pic(api.photos.hero_phone);
  const stats = [
    { icon: iconArt('play', 'blue'), value: String(lessons.length), label: 'Lessons' },
    ...(seconds > 0 ? [{ icon: iconArt('clock', 'blue'), value: duration(seconds), label: 'Total time' }] : []),
  ];
  return {
    id: String(api.id),
    subject: api.subject,
    level: levelName(api.level),
    subjectIcon: subjectIcon(api.subject),
    title: api.title,
    sub: '',
    progress: share(done, lessons.length),
    hero,
    heroPhone: pic(api.photos.hero_phone) ?? hero,
    stats,
    modules: api.modules.map((m, i) => ({
      n: i + 1,
      title: m.name,
      progress: share(m.lessons.filter((l) => l.done).length, m.lessons.length),
      icon: iconArt('layers', 'blue'),
    })),
    current: current(api.modules[chosen - 1], chosen, thumbs, next),
    resources: [],
    progressBreakdown: { completed: done, inProgress: null, notStarted: lessons.length - done },
    squad: null,
    badges: [],
    open: chosen,
    next,
  };
}

/** The open module; only the learner's next lesson in the whole course is current. */
function current(m: ApiModule | undefined, n: number, thumbs: readonly Picture[], next: number | null): Course['current'] {
  if (!m) return { title: '', sub: '', size: '', outcomes: [], skills: [], lessons: [] };
  const lesson = (l: ApiLesson, i: number): CourseLesson => ({
    id: l.id,
    title: `${i + 1}. ${l.title}`,
    kind: l.seconds > 0 ? 'Video lesson' : 'Lesson',
    length: l.seconds > 0 ? `${minutes(l.seconds)} min` : '',
    status: l.done ? 'done' : l.id === next ? 'current' : 'todo',
    thumb: thumbs.length > 0 ? thumbs[i % thumbs.length] : iconArt('play', 'blue'),
  });
  return {
    title: `Module ${n}: ${m.name}`,
    sub: '',
    size: `${m.lessons.length} ${m.lessons.length === 1 ? 'lesson' : 'lessons'}`,
    outcomes: m.outcomes,
    skills: [],
    lessons: m.lessons.map(lesson),
  };
}
