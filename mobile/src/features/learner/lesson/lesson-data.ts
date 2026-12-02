/**
 * The lesson page as its design draws it, from the API: a class lesson (GET /api/v1/lessons/lesson/{id}/),
 * its recordings and notes, its classes' live sessions and lessons, and its curriculum topic (the topic,
 * its subject and the topic's competencies). Progress, chapters, a transcript, a quick check, a summary and
 * a strand have no record in Maple yet; a real build has none of them and the page hides them. Sample
 * builds fill them from the design's sample data.
 */
import type { Href } from 'expo-router';

import type { components } from '@/lib/api/schema';
import { dayMonthYear } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';

type Lesson = components['schemas']['Lesson'];
type Recording = components['schemas']['LessonRecording'];
type LiveSession = components['schemas']['LiveSession'];
type Note = components['schemas']['LessonNote'];

/** A point in the video: its label ("01:40") and what is there. */
export interface LessonMoment {
  at: string;
  text: string;
}

export interface LessonCheck {
  question: string;
  options: readonly string[];
  answer: number;
  right: string;
  wrong: string;
}

/** What the player does: play a recording, join the lesson's live class, play the sample video, or nothing yet. */
export type LessonPlay =
  | { kind: 'recording'; url: string; seconds: number }
  | { kind: 'live'; sessionId: number; start: string }
  | { kind: 'sample'; seconds: number }
  | { kind: 'none' };

/** One line of the Lesson Details card. */
export interface LessonFact {
  icon: IconName;
  label: string;
  value: string;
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
  /** Whether the learner can save the lesson for later; Maple keeps no saved lessons yet. */
  saveable: boolean;
  play: LessonPlay;
  /** The video's length as a clock ("18:00"), where known. */
  length: string | null;
  objectives: readonly string[];
  facts: readonly LessonFact[];
  /** The learner's activities in the lesson; none hides the progress card. */
  progress: readonly LessonActivity[];
  next: LessonNext | null;
  chapters: readonly LessonMoment[];
  transcript: readonly LessonMoment[];
  notes: readonly string[];
  check: LessonCheck | null;
}

export interface LessonSources {
  lesson: Lesson;
  recordings: readonly Recording[];
  sessions: readonly LiveSession[];
  /** The lesson's curriculum topic, if it has one. */
  topic: { name: string; class_level_name: string } | null;
  /** The topic's subject. */
  subject: string | null;
  competencies: readonly { description: string }[];
  notes: readonly Note[];
  /** The lessons the learner can see, for the next one in the class. */
  lessons: readonly Lesson[];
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

/** A note's paragraphs: the strings (or {text} blocks) of a list, or of {blocks: [...]}. */
export function notesText(blocks: unknown): string[] {
  const list = Array.isArray(blocks) ? blocks : blocks && typeof blocks === 'object' && Array.isArray((blocks as { blocks?: unknown }).blocks) ? (blocks as { blocks: unknown[] }).blocks : [];
  return list
    .map((b) => (typeof b === 'string' ? b : b && typeof b === 'object' && typeof (b as { text?: unknown }).text === 'string' ? (b as { text: string }).text : ''))
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function playFrom({ lesson, recordings, sessions }: LessonSources): LessonPlay {
  const newest = [...recordings].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (newest) return { kind: 'recording', url: newest.url, seconds: newest.duration };
  const live = sessions.find((s) => s.lesson === lesson.id && s.status === 'scheduled' && s.scheduled_start);
  return live?.scheduled_start ? { kind: 'live', sessionId: live.id, start: live.scheduled_start } : { kind: 'none' };
}

const at = (l: Lesson) => new Date(l.scheduled_at).getTime();

/** The class's next lesson after this one. */
function nextLesson(lesson: Lesson, lessons: readonly Lesson[]): LessonNext | null {
  const later = lessons
    .filter((l) => l.parent_class === lesson.parent_class && l.id !== lesson.id && (at(l) > at(lesson) || (at(l) === at(lesson) && l.id > lesson.id)))
    .sort((a, b) => at(a) - at(b) || a.id - b.id)[0];
  if (!later) return null;
  return { title: later.title, detail: `Next in: ${later.topic_name || later.class_title}`, href: { pathname: '/learn/lesson', params: { id: String(later.id) } } };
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

export function lessonFromApi(src: LessonSources): LessonPage {
  const { lesson } = src;
  const play = playFrom(src);
  const length = play.kind === 'recording' ? clock(play.seconds) : null;
  const topic = src.topic?.name || lesson.topic_name || null;
  const level = src.topic?.class_level_name || null;
  return {
    title: lesson.title,
    summary: null,
    subject: src.subject,
    strand: null,
    topic,
    icon: (src.subject && SUBJECT_ICONS[src.subject]) || OTHER_SUBJECT,
    level,
    saveable: false,
    play,
    length,
    objectives: src.competencies.map((c) => c.description.trim()).filter(Boolean),
    facts: factsOf(src.subject, topic, level, length, lesson.published_at ?? lesson.created_at),
    progress: [],
    next: nextLesson(lesson, src.lessons),
    chapters: [],
    transcript: [],
    notes: src.notes.flatMap((n) => notesText(n.content_blocks)),
    check: null,
  };
}

/** With no lesson named: the most recent that has happened, else the next one. */
export function pickLesson(lessons: readonly Lesson[], now: Date): Lesson | undefined {
  const sorted = [...lessons].sort((a, b) => at(a) - at(b));
  const past = sorted.filter((l) => at(l) <= now.getTime());
  return past[past.length - 1] ?? sorted[0];
}
