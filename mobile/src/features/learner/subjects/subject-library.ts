/**
 * The Subject Library's rules, kept apart from its screens: where everything opens (one rule for every card:
 * the main library's reader, the lesson player, the past papers' exam simulator and the Video Lessons page),
 * which shelf each kind of resource sits on, a subject's past papers (its exam board's papers in its subject),
 * the counts the page shows, and the class, subject, tab and topic the address holds, so Back from a reader or
 * lesson returns to the same place.
 */
import type { components } from '@/lib/api/schema';

export type SubjectLibrary = components['schemas']['LearnerSubjectLibrary'];
export type SubjectPage = components['schemas']['LearnerSubjectPage'];
export type LibrarySubject = components['schemas']['LearnerSubject'];
export type SubjectLevel = components['schemas']['LearnerSubjectLevel'];
export type SubjectResource = SubjectPage['resources'][number];
export type SubjectLesson = SubjectPage['lessons'][number];
export type PracticePaper = components['schemas']['PracticePaperList']['papers'][number];
type Topic = SubjectPage['topics'][number];

/** Something a learner opens from the Subject Library. */
export type ResourceTarget =
  | { kind: 'item'; id: string }
  | { kind: 'lesson'; id: number }
  | { kind: 'paper'; id: number }
  | { kind: 'papers' }
  | { kind: 'videos'; subject: string }
  | { kind: 'subject'; key: string };

export type ResourceHref =
  | { pathname: '/learn/library/[id]'; params: { id: string } }
  | { pathname: '/learn/lesson'; params: { id: string } }
  | { pathname: '/learn/paper'; params: { id: string } }
  | { pathname: '/learn/past-papers' }
  | { pathname: '/learn/lessons'; params: { subject: string } }
  | { pathname: '/learn/subjects/[key]'; params: { key: string } };

/**
 * Where something opens, always on the page Maple already has for it: catalogue items (books, notes, PDFs,
 * slides, worksheets and videos) in the library's reader, a class's recorded lessons in the lesson player,
 * a past paper in the exam simulator and every paper on the past papers page, a subject's videos on the
 * Video Lessons page, and a subject on its own page. Each one checks again on the server that the learner
 * may open it.
 */
export function resourceHref(target: ResourceTarget): ResourceHref {
  switch (target.kind) {
    case 'item':
      return { pathname: '/learn/library/[id]', params: { id: target.id } };
    case 'lesson':
      return { pathname: '/learn/lesson', params: { id: String(target.id) } };
    case 'paper':
      return { pathname: '/learn/paper', params: { id: String(target.id) } };
    case 'papers':
      return { pathname: '/learn/past-papers' };
    case 'videos':
      return { pathname: '/learn/lessons', params: { subject: target.subject } };
    case 'subject':
      return { pathname: '/learn/subjects/[key]', params: { key: target.key } };
  }
}

export const SHELVES = [
  { key: 'books', label: 'Books' },
  { key: 'papers', label: 'Past Papers' },
  { key: 'videos', label: 'Video Lessons' },
  { key: 'notes', label: 'Notes' },
  { key: 'worksheets', label: 'Worksheets' },
  { key: 'topics', label: 'Topic Explorer' },
  { key: 'exercises', label: 'Exercises' },
  { key: 'activities', label: 'Activities of Integration' },
  { key: 'practicals', label: 'Practicals' },
  { key: 'projects', label: 'Project Work' },
] as const;
export type ShelfKey = (typeof SHELVES)[number]['key'];
type Shelf = (typeof SHELVES)[number];

/** How many exercises, Activities of Integration, practicals and projects a subject's class has. */
export interface WorkCounts {
  exercises?: number;
  activities?: number;
  practicals?: number;
  projects?: number;
}

/** Tabs a subject has only once it has some of that work (docs/curriculum-cbc.md §9, 5a to 5d). */
const ONLY_WITH_WORK: Readonly<Partial<Record<ShelfKey, keyof WorkCounts>>> = { exercises: 'exercises', activities: 'activities', practicals: 'practicals', projects: 'projects' };

/** The subject's tabs: Exercises, Activities of Integration, Practicals and Project Work only once it has some. */
export function shelvesFor(work: WorkCounts = {}): readonly Shelf[] {
  return SHELVES.filter((s) => {
    const needs = ONLY_WITH_WORK[s.key];
    return !needs || (work[needs] ?? 0) > 0;
  });
}

const SHELF_OF: Readonly<Record<string, ShelfKey>> = { video: 'videos', notes: 'notes', worksheet: 'worksheets', assignment: 'worksheets' };

/** The shelf a catalogue item sits on: books, PDFs, slides and anything else go with the books. */
export const shelfOf = (contentType: string): ShelfKey => SHELF_OF[contentType] ?? 'books';

/** A digital book: a textbook, which the reader pages through. Other items on the books shelf are files. */
export const isDigitalBook = (contentType: string) => contentType === 'textbook';

type Param = string | string[] | undefined;
const one = (p: Param) => (typeof p === 'string' ? p : undefined);

/** The tab in the address, when it is one of the subject's shelves (its work's tabs only once it has some). */
export function parseShelf(param: Param, work: WorkCounts = {}): ShelfKey | null {
  const key = one(param);
  return shelvesFor(work).find((s) => s.key === key)?.key ?? null;
}

/** The topic in the address, when it is one of the subject's. */
export function parseTopic(param: Param, topics: readonly Topic[]): number | null {
  const raw = one(param);
  if (!raw || !/^\d{1,18}$/.test(raw)) return null;
  const id = Number(raw);
  return topics.some((t) => t.id === id) ? id : null;
}

/** The class level in the address, when it is one of the learner's; otherwise their first (their set-up's). */
export function pickLevel(param: Param, levels: readonly SubjectLevel[]): SubjectLevel | null {
  const raw = one(param);
  return levels.find((l) => raw !== undefined && String(l.id) === raw) ?? levels[0] ?? null;
}

/** The subject in the address, when it is one at the level; otherwise the level's first. */
export function pickSubject(param: Param, subjects: readonly LibrarySubject[], level: SubjectLevel | null): LibrarySubject | null {
  if (!level) return null;
  const at = subjects.filter((s) => s.level.id === level.id);
  const key = one(param);
  return at.find((s) => s.key === key) ?? at[0] ?? null;
}

/** A subject's past papers: those of its class level's exam in its curriculum subject, as the past papers page lists them. */
export function papersFor(subject: Pick<LibrarySubject, 'slug' | 'level'>, papers: readonly PracticePaper[]): PracticePaper[] {
  if (!subject.slug || !subject.level.board) return [];
  return papers.filter((p) => p.board === subject.level.board && p.subject === subject.slug);
}

export interface ChipCounts {
  books: number;
  videos: number;
  papers: number;
  notes: number;
  worksheets: number;
  other: number;
}

const count = (kinds: Readonly<Record<string, number>>, type: string) => kinds[type] ?? 0;
const COUNTED = new Set(['textbook', 'video', 'notes', 'worksheet', 'assignment']);

/** The counts on a subject's chips: digital books, videos (the catalogue's and the class's recorded lessons), past papers, notes, worksheets and the rest. */
export function chipCounts(s: Pick<LibrarySubject, 'kinds' | 'lessons'>, papers: number): ChipCounts {
  const other = Object.entries(s.kinds).reduce((n, [type, k]) => (COUNTED.has(type) ? n : n + k), 0);
  return {
    books: count(s.kinds, 'textbook'),
    videos: count(s.kinds, 'video') + s.lessons,
    papers,
    notes: count(s.kinds, 'notes'),
    worksheets: count(s.kinds, 'worksheet') + count(s.kinds, 'assignment'),
    other,
  };
}

/** The first shelf with something on it (the books shelf holds the "other" items too); Books when none has. */
export function defaultShelf(c: ChipCounts): ShelfKey {
  if (c.books + c.other > 0) return 'books';
  if (c.papers > 0) return 'papers';
  if (c.videos > 0) return 'videos';
  if (c.notes > 0) return 'notes';
  if (c.worksheets > 0) return 'worksheets';
  return 'books';
}

/** Everything a subject holds: its catalogue items, recorded lessons and past papers. */
export const subjectTotal = (s: Pick<LibrarySubject, 'resources' | 'lessons'>, papers: number) => s.resources + s.lessons + papers;

export interface ClassStats {
  subjects: number;
  resources: number;
  videos: number;
  papers: number;
  books: number;
}

/** The stats strip for a class level: its subjects and, across them, every resource, video, past paper and digital book. */
export function classStats(subjects: readonly LibrarySubject[], papers: readonly PracticePaper[]): ClassStats {
  return subjects.reduce<ClassStats>(
    (t, s) => {
      const c = chipCounts(s, papersFor(s, papers).length);
      return {
        subjects: t.subjects + 1,
        resources: t.resources + subjectTotal(s, c.papers),
        videos: t.videos + c.videos,
        papers: t.papers + c.papers,
        books: t.books + c.books,
      };
    },
    { subjects: 0, resources: 0, videos: 0, papers: 0, books: 0 },
  );
}

/** A topic's catalogue items and recorded lessons. */
export function onTopic(page: SubjectPage, topic: number): { resources: SubjectResource[]; lessons: SubjectLesson[] } {
  return { resources: page.resources.filter((r) => r.topic === topic), lessons: page.lessons.filter((l) => l.topic === topic) };
}

/** A strand of a subject (such as Christian Religious Education or Physical Education) and its topics, numbered from 1. */
export interface StrandGroup {
  strand: string;
  topics: { topic: Topic; number: number }[];
}

/**
 * A subject's topics grouped by strand where they first appear, keeping the curriculum's order inside each and
 * numbering each strand from 1, as the books do (docs/curriculum-primary.md, PR1 and PR3). A subject with no strands
 * is one unnamed group.
 */
export function strandGroups(topics: readonly Topic[]): StrandGroup[] {
  const groups = new Map<string, StrandGroup>();
  for (const topic of topics) {
    const group = groups.get(topic.strand) ?? { strand: topic.strand, topics: [] };
    groups.set(topic.strand, { ...group, topics: [...group.topics, { topic, number: group.topics.length + 1 }] });
  }
  return [...groups.values()];
}

export type TopicStatus = 'done' | 'partial' | 'none';

/** Where the learner is on a topic, from the recorded lessons on it they attended and the work they did on it. */
export function topicStatus(page: SubjectPage, topic: number): TopicStatus {
  const lessons = page.lessons.filter((l) => l.topic === topic);
  const done = lessons.filter((l) => l.done).length;
  if (lessons.length > 0 && done === lessons.length) return 'done';
  return done > 0 || page.topics.some((t) => t.id === topic && t.started) ? 'partial' : 'none';
}

export type ContinueTarget = { kind: 'item'; resource: SubjectResource; percent: number } | { kind: 'lesson'; lesson: SubjectLesson };

/** What to pick up in a subject: the item the learner is furthest into short of finished, else the next recorded lesson they missed. */
export function continueFor(page: SubjectPage, progress: ReadonlyMap<string, number>): ContinueTarget | null {
  let best: ContinueTarget | null = null;
  for (const r of page.resources) {
    const percent = progress.get(r.id);
    if (percent === undefined || percent <= 0 || percent >= 100) continue;
    if (!best || (best.kind === 'item' && percent > best.percent)) best = { kind: 'item', resource: r, percent };
  }
  if (best) return best;
  const next = page.lessons.find((l) => !l.done);
  return next ? { kind: 'lesson', lesson: next } : null;
}

/** The share of a class's recorded lessons the learner attended, or null when it has none. */
export function lessonShare(s: Pick<LibrarySubject, 'lessons' | 'done'>): number | null {
  return s.lessons > 0 ? s.done / s.lessons : null;
}

/** "12 min" for a lesson's recordings; empty when it has none. */
export function minutes(seconds: number): string {
  return seconds > 0 ? `${Math.max(1, Math.round(seconds / 60))} min` : '';
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const LEVEL_PREFIX: Readonly<Record<string, string>> = { P: 'Primary', S: 'Senior' };

/** A class level spelled out, as Ugandan schools say it: "P6" is "Primary 6" and "S3" is "Senior 3"; any other name stays. */
export function levelLabel(name: string): string {
  const m = /^([PS])(\d{1,2})$/.exec(name.trim());
  return m ? `${LEVEL_PREFIX[m[1]]} ${m[2]}` : name;
}
