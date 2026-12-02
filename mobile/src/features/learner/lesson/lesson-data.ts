/**
 * The lesson page as its design draws it, from the API: a class lesson (GET /api/v1/lessons/lesson/{id}/),
 * its recordings (GET /api/v1/lessons/lesson-recording/) and its classes' live sessions. Chapters, a
 * transcript, video qualities and a quick check have no record in Maple yet; a real build has none of them
 * and the page hides them. Sample builds fill them from the design's sample data.
 */
import type { components } from '@/lib/api/schema';

type Lesson = components['schemas']['Lesson'];
type Recording = components['schemas']['LessonRecording'];
type LiveSession = components['schemas']['LiveSession'];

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

export interface LessonPage {
  title: string;
  /** The class and topic; empty in the sample. */
  detail: string;
  play: LessonPlay;
  /** Video qualities to choose from; none hides the choice. */
  qualities: readonly string[];
  chapters: readonly LessonMoment[];
  transcript: readonly LessonMoment[];
  check: LessonCheck | null;
}

export interface LessonSources {
  lesson: Lesson;
  recordings: readonly Recording[];
  sessions: readonly LiveSession[];
}

function playFrom({ lesson, recordings, sessions }: LessonSources): LessonPlay {
  const newest = [...recordings].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (newest) return { kind: 'recording', url: newest.url, seconds: newest.duration };
  const live = sessions.find((s) => s.lesson === lesson.id && s.status === 'scheduled' && s.scheduled_start);
  return live?.scheduled_start ? { kind: 'live', sessionId: live.id, start: live.scheduled_start } : { kind: 'none' };
}

export function lessonFromApi(src: LessonSources): LessonPage {
  const { lesson } = src;
  return {
    title: lesson.title,
    detail: [lesson.class_title, lesson.topic_name].filter(Boolean).join(' · '),
    play: playFrom(src),
    qualities: [],
    chapters: [],
    transcript: [],
    check: null,
  };
}

/** With no lesson named: the most recent that has happened, else the next one. */
export function pickLesson(lessons: readonly Lesson[], now: Date): Lesson | undefined {
  const at = (l: Lesson) => new Date(l.scheduled_at).getTime();
  const sorted = [...lessons].sort((a, b) => at(a) - at(b));
  const past = sorted.filter((l) => at(l) <= now.getTime());
  return past[past.length - 1] ?? sorted[0];
}
