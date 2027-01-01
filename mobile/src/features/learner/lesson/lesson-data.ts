/**
 * The lesson page as its design draws it, from the learner's lesson (GET /api/v1/learner/lesson/): its
 * breadcrumb, summary and level, its recording (played in the page from where the learner left off) or
 * live class, objectives, details, chapters, transcript and notes, the class's next lesson, the quick check
 * with the learner's last answer, and their progress. What a lesson lacks is left out and the page hides it.
 * Sample builds fill the page from the design's sample data.
 */
import type { Href } from 'expo-router';

import type { components } from '@/lib/api/schema';
import { dayMonthYear } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';

type LearnerLesson = components['schemas']['LearnerLesson'];
/** A question the teacher put at a moment of the video, with the learner's reply once they have met it. */
export type LessonPrompt = components['schemas']['LearnerVideoPrompt'];
type ActivityKey = LearnerLesson['activities'][number]['key'];

/** A point in the video: its label ("01:40") and what is there. */
export interface LessonMoment {
  at: string;
  text: string;
}

/** How the learner's pick in the quick check was marked. */
export interface LessonMark {
  choice: number;
  correct: boolean;
  note: string;
}

/** The quick check; a sample carries its answer and notes, a real one is marked by the API. */
export interface LessonCheck {
  /** Its number, where a lesson has several. */
  id?: number;
  /** How the learner's last pick was marked, where the card shows it from the start. */
  mine?: LessonMark | null;
  question: string;
  options: readonly string[];
  answer?: number;
  right?: string;
  wrong?: string;
}

/** What the page's controls do in a real build; a sample build keeps their state on the page. */
export interface LessonActions {
  /** Save the lesson to Watch Later, or take it off. */
  save(on: boolean): Promise<void>;
  /** Mark a pick in the quick check, or in the question named where a lesson has several. */
  mark(choice: number, question?: number): Promise<LessonMark>;
  /** The learner opened the notes. */
  readNotes(): void;
  /** Keep an answer to one of the video's questions, or that they left it; gives the question back with the teacher's note. */
  answer(prompt: number, text: string, skipped: boolean): Promise<LessonPrompt>;
  /** Where the learner is in the video, in seconds, and whether they reached its end. */
  place(seconds: number, finished: boolean): void;
  /** Tell the teacher the video won't play, and how far in it stopped. */
  tellFault(seconds: number): Promise<void>;
  /** Read the lesson again for a new link to its video, where links run out. */
  renew?(): void;
}

/** What the player does: play a recording, join the lesson's live class, play the sample video, or nothing yet. */
export type LessonPlay =
  | { kind: 'recording'; url: string; seconds: number; start: number }
  | { kind: 'live'; sessionId: number; start: string }
  | { kind: 'sample'; seconds: number }
  | { kind: 'link'; url: string }
  /** caption says what the lesson is instead of a video. */
  | { kind: 'none'; caption?: string };

/** One line of the Lesson Details card. */
export interface LessonFact {
  icon: IconName;
  label: string;
  value: string;
}

/** An exercise to do after the lesson. */
export interface LessonExercise {
  id: number;
  title: string;
  /** "5 questions · Foundation". */
  detail: string;
  /** "Not tried yet", "Best 80%", or "Tried" where nothing of it is checked yet. */
  standing: string;
  tried: boolean;
  href: Href;
}

export interface LessonActivity {
  label: string;
  done: boolean;
}

/** The next lesson to continue with. */
export interface LessonNext {
  title: string;
  detail: string;
  href: Href;
  /** Its length ("12:40"), where known. */
  length?: string;
}

/** A lesson either side of this one. */
export interface LessonStep {
  title: string;
  href: Href;
}

/** Where the lesson is in its course. */
export interface LessonInCourse {
  title: string;
  n: number;
  of: number;
  previous: LessonStep | null;
  next: LessonStep | null;
  /** The course page it goes back to. */
  href: Href;
}

export interface LessonPage {
  title: string;
  /** A line under the title; none hides it. */
  summary: string | null;
  /** The breadcrumb: subject, strand and topic, each where known. */
  subject: string | null;
  strand: string | null;
  topic: string | null;
  icon: IconName;
  level: string | null;
  /** Whether the learner can save the lesson for later, and whether they have. */
  saveable: boolean;
  saved?: boolean;
  play: LessonPlay;
  /** The video's length as a clock ("18:00"), where known. */
  length: string | null;
  objectives: readonly string[];
  facts: readonly LessonFact[];
  /** The learner's activities in the lesson; none hides the progress card. */
  progress: readonly LessonActivity[];
  next: LessonNext | null;
  /** Its place in the course; none leaves the page going back to the videos. */
  course?: LessonInCourse;
  chapters: readonly LessonMoment[];
  transcript: readonly LessonMoment[];
  /** The teacher's questions in the video. */
  prompts?: readonly LessonPrompt[];
  notes: readonly string[];
  check: LessonCheck | null;
  /** The exercises to do after the lesson; none hides the card. */
  exercises?: readonly LessonExercise[];
  /** Every question of a teacher's course lesson, a card each. */
  checks?: readonly LessonCheck[];
  actions?: LessonActions;
}

const SUBJECT_ICONS: Readonly<Record<string, IconName>> = {
  Mathematics: 'calculator',
  English: 'book',
  Biology: 'sparkle',
  Chemistry: 'layers',
  Physics: 'live',
  History: 'clock',
};
const OTHER_SUBJECT: IconName = 'book';
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

const pad = (n: number) => String(n).padStart(2, '0');

/** A length in seconds as a clock: "18:00", or "1:05:00" past an hour. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(s / SECONDS_PER_MINUTE);
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = `${pad(minutes % MINUTES_PER_HOUR)}:${pad(s % SECONDS_PER_MINUTE)}`;
  return hours > 0 ? `${hours}:${rest}` : `${minutes}:${pad(s % SECONDS_PER_MINUTE)}`;
}

const ACTIVITIES: Readonly<Record<ActivityKey, string>> = {
  watch: 'Watch the lesson',
  notes: 'Review key notes',
  check: 'Complete quick check',
  exercise: 'Do the exercise',
  practice: 'Try practice questions',
  quiz: 'Take lesson quiz',
};

/** A place in the video as its chapters and transcript show it: "01:40". */
const stamp = (seconds: number) => `${pad(Math.floor(seconds / SECONDS_PER_MINUTE))}:${pad(seconds % SECONDS_PER_MINUTE)}`;

/** The second a link to a lesson starts at (its t), if it names one. */
export function secondsNamed(t: string | string[] | undefined): number | undefined {
  return typeof t === 'string' && /^\d+$/.test(t) ? Number(t) : undefined;
}

/** Where the learner goes on from: the place they stopped at, watching a finished lesson again included, or the start once they are at the end. */
const goesOnFrom = (place: number, length: number) => (place >= length ? 0 : place);

function playFrom(l: LearnerLesson, named?: number): LessonPlay {
  if (l.recording) {
    const { url, seconds } = l.recording;
    return { kind: 'recording', url, seconds, start: Math.min(named ?? goesOnFrom(l.place.seconds, seconds), seconds) };
  }
  if (l.live) return { kind: 'live', sessionId: l.live.session, start: l.live.start };
  return { kind: 'none' };
}

/** The lesson's place in its class, or in the teacher's course named. */
function inCourseFrom(c: LearnerLesson['in_course'], lesson: number, teacherCourse?: number): LessonInCourse {
  const step = (s: { id: number; title: string } | null): LessonStep | null =>
    s ? { title: s.title, href: { pathname: '/learn/lesson', params: { id: String(s.id), ...(teacherCourse === undefined ? {} : { course: String(teacherCourse) }) } } } : null;
  const params = { ...(teacherCourse === undefined ? { id: String(c.class) } : { course: String(teacherCourse) }), lesson: String(lesson) };
  return { title: c.title, n: c.n, of: c.of, previous: step(c.previous), next: step(c.next), href: { pathname: '/learn/course', params } };
}

function nextFrom(next: LearnerLesson['next']): LessonNext | null {
  if (!next) return null;
  const href: Href = { pathname: '/learn/lesson', params: { id: String(next.id) } };
  return { title: next.title, detail: `Next in: ${next.topic}`, href, ...(next.seconds != null ? { length: clock(next.seconds) } : {}) };
}

const DIFFICULTY: Readonly<Record<LearnerLesson['exercises'][number]['difficulty'], string>> = { foundation: 'Foundation', standard: 'Standard', advanced: 'Advanced' };

function exerciseFrom(e: LearnerLesson['exercises'][number]): LessonExercise {
  return {
    id: e.id,
    title: e.title,
    detail: `${e.questions} question${e.questions === 1 ? '' : 's'} · ${DIFFICULTY[e.difficulty]}`,
    standing: e.attempts === 0 ? 'Not tried yet' : e.best === null ? 'Tried' : `Best ${e.best}%`,
    tried: e.attempts > 0,
    href: { pathname: '/learn/subjects/[key]', params: { key: e.subject_key, tab: 'exercises', exercise: String(e.id) } },
  };
}

function factsOf(subject: string | null, topic: string | null, level: string | null, length: string | null, updated: string): LessonFact[] {
  const facts: (LessonFact | null)[] = [
    subject ? { icon: 'book', label: 'Subject', value: subject } : null,
    topic ? { icon: 'layers', label: 'Topic', value: topic } : null,
    level ? { icon: 'chart', label: 'Level', value: level } : null,
    length ? { icon: 'clock', label: 'Duration', value: `${length} min` } : null,
    { icon: 'calendar', label: 'Last updated', value: dayMonthYear(updated) },
  ];
  return facts.filter((f): f is LessonFact => f !== null);
}

export function lessonFromApi(l: LearnerLesson, actions?: LessonActions, startAt?: number, teacherCourse?: number): LessonPage {
  const play = playFrom(l, startAt);
  const length = play.kind === 'recording' ? clock(play.seconds) : null;
  const subject = l.subject || null;
  const topic = l.topic || null;
  const level = l.level || null;
  return {
    title: l.title,
    summary: l.summary || null,
    subject,
    strand: l.strand || null,
    topic,
    icon: (subject && SUBJECT_ICONS[subject]) || OTHER_SUBJECT,
    level,
    saveable: true,
    saved: l.saved,
    play,
    length,
    objectives: l.objectives,
    facts: factsOf(subject, topic, level, length, l.updated),
    progress: l.activities.map((a) => ({ label: ACTIVITIES[a.key], done: a.done })),
    next: nextFrom(l.next),
    course: inCourseFrom(l.in_course, l.id, teacherCourse),
    chapters: l.chapters.map((c) => ({ at: stamp(c.at), text: c.title })),
    transcript: l.transcript.map((t) => ({ at: stamp(t.at), text: t.text })),
    prompts: l.prompts,
    notes: l.notes,
    // The card starts unanswered, as the design draws it; an earlier answer counts in the learner's progress.
    check: l.check ? { question: l.check.question, options: l.check.options } : null,
    exercises: l.exercises.map(exerciseFrom),
    ...(actions ? { actions } : {}),
  };
}
