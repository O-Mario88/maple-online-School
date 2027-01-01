/**
 * Rules behind the Video Lessons page: what each lesson's status is, the tabs, filters and
 * sorting, progress in a subject, what to continue watching, and a topic's learning path.
 */
import type { Picture } from '@/components/picture';
import type { Engagement } from '@/lib/engagement';

/** A video lesson. Its uploader, views, rating, likes and comments are there only where something records them. */
export interface VideoLessonItem extends Partial<Engagement> {
  id: string;
  title: string;
  subject: string;
  /** "UACE" or "UCE". */
  level: string;
  topic: string;
  /** Its number in the subject. */
  n: number;
  seconds: number;
  /** Seconds watched so far. */
  watched: number;
  /** The day it was added, YYYY-MM-DD. */
  added: string;
  /** The day it was last watched, if ever. */
  lastWatched?: string;
  /** In one of the learner's own subjects. */
  mine: boolean;
  /** What its chalkboard thumbnail shows. */
  board: string;
}

export type LessonStatus = 'done' | 'progress' | 'new';
export type LessonTab = 'all' | 'mine' | 'downloaded' | 'later' | 'completed';
export type LessonSort = 'latest' | 'popular' | 'rating' | 'order';

/** What the Video Lessons page draws: the sample's, or the learner's own from the API. */
export interface VideoHub {
  hero: Picture | null;
  lessons: readonly VideoLessonItem[];
  subjects: readonly string[];
  levels: readonly { value: string; label: string }[];
  /** What the learner downloaded or saved to watch later; null where Maple keeps no such lists. */
  saved: { downloaded: readonly string[]; later: readonly string[] } | null;
  /** Whether a topic has a quiz to take after its lessons. */
  quiz: boolean;
  /** A real hub's topic quiz in each subject: the practice paper it opens. The sample's quiz opens the newest paper. */
  quizPapers?: Readonly<Record<string, string>>;
  /** Where a real hub keeps what the learner saves and where they are; the sample keeps them on the page only. */
  keep?: LessonKeeper;
}

export type SavedList = 'later' | 'downloaded';

export interface LessonKeeper {
  save(id: string, list: SavedList, on: boolean): Promise<void>;
  /** Where the learner is in the lesson, in seconds from the start. */
  place(id: string, seconds: number): Promise<void>;
  /** False while the learner keeps downloads to Wi-Fi and is on mobile data; a hub without it always downloads. */
  canDownload?(): Promise<boolean>;
}

/** The tabs with something behind them: My Subjects only when some lesson is from elsewhere, saves only where they're kept. */
export function lessonTabs(hub: Pick<VideoHub, 'lessons' | 'saved'>): LessonTab[] {
  const someNotMine = hub.lessons.some((l) => !l.mine);
  return (['all', 'mine', 'downloaded', 'later', 'completed'] as const).filter((t) =>
    t === 'mine' ? someNotMine : t === 'downloaded' || t === 'later' ? hub.saved !== null : true,
  );
}

/** The sorts the lessons can be put in: by views and rating only when every lesson has them. */
export function lessonSorts(lessons: readonly VideoLessonItem[]): LessonSort[] {
  const rated = lessons.length > 0 && lessons.every((l) => l.views !== undefined && l.rating !== undefined);
  return rated ? ['order', 'latest', 'popular', 'rating'] : ['order', 'latest'];
}

export const lessonStatus = (l: VideoLessonItem): LessonStatus => (l.watched >= l.seconds ? 'done' : l.watched > 0 ? 'progress' : 'new');

export interface LessonFilter {
  tab: LessonTab;
  subject?: string;
  level?: string;
  topic?: string;
  sort: LessonSort;
  /** Words in its title, topic or teacher's name. */
  words?: string;
  /** The lesson ids the learner downloaded or saved to watch later. */
  saved: { downloaded: readonly string[]; later: readonly string[] };
}

const SORTS: Readonly<Record<LessonSort, (a: VideoLessonItem, b: VideoLessonItem) => number>> = {
  latest: (a, b) => b.added.localeCompare(a.added),
  popular: (a, b) => (b.views ?? 0) - (a.views ?? 0),
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.views ?? 0) - (a.views ?? 0),
  // Each level's lessons together, so two classes of a subject at different levels don't interleave.
  order: (a, b) => a.level.localeCompare(b.level) || a.n - b.n,
};

export function filterLessons(list: readonly VideoLessonItem[], f: LessonFilter): readonly VideoLessonItem[] {
  const onTab = (l: VideoLessonItem) =>
    f.tab === 'mine' ? l.mine : f.tab === 'downloaded' ? f.saved.downloaded.includes(l.id) : f.tab === 'later' ? f.saved.later.includes(l.id) : f.tab === 'completed' ? lessonStatus(l) === 'done' : true;
  const words = f.words?.trim().toLowerCase();
  const said = (l: VideoLessonItem) => !words || [l.title, l.topic, l.uploader ?? ''].some((t) => t.toLowerCase().includes(words));
  return list.filter((l) => onTab(l) && said(l) && (!f.subject || l.subject === f.subject) && (!f.level || l.level === f.level) && (!f.topic || l.topic === f.topic)).sort(SORTS[f.sort]);
}

export function subjectProgress(list: readonly VideoLessonItem[], subject: string): { completed: number; inProgress: number; notStarted: number; pct: number } {
  const mine = list.filter((l) => l.subject === subject);
  const count = (s: LessonStatus) => mine.filter((l) => lessonStatus(l) === s).length;
  const total = mine.reduce((n, l) => n + l.seconds, 0);
  const watched = mine.reduce((n, l) => n + Math.min(l.watched, l.seconds), 0);
  return { completed: count('done'), inProgress: count('progress'), notStarted: count('new'), pct: total ? Math.round((watched / total) * 100) : 0 };
}

/** The lesson in progress in a subject that was watched most recently. */
export function continueWatching(list: readonly VideoLessonItem[], subject: string): VideoLessonItem | undefined {
  return list.filter((l) => l.subject === subject && lessonStatus(l) === 'progress').sort((a, b) => (b.lastWatched ?? '').localeCompare(a.lastWatched ?? ''))[0];
}

export const learningPath = (list: readonly VideoLessonItem[], subject: string, topic: string) => list.filter((l) => l.subject === subject && l.topic === topic).sort(SORTS.order);

export const topicsOf = (list: readonly VideoLessonItem[], subject: string) => [...new Set(list.filter((l) => l.subject === subject).map((l) => l.topic))];

/** "24:18" for 1458 seconds. */
export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
