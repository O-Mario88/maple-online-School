/**
 * A lesson of a course a teacher published (GET /api/v1/learner/teacher-courses/lessons/{id}/), as the lesson page
 * draws it: a class lesson's page, with a card for each of its questions, its next lesson in the same course, and,
 * where it has no video of its own, the one it links to or what it is instead.
 */
import type { components } from '@/lib/api/schema';

import { type LessonActions, type LessonPage, type LessonPlay, lessonFromApi } from './lesson-data';

export type TeacherLesson = components['schemas']['LearnerTeacherLesson'];

function playOf(l: TeacherLesson, play: LessonPlay): LessonPlay {
  if (play.kind !== 'none') return play;
  if (l.link) return { kind: 'link', url: l.link.url };
  if (l.checks.length > 0) return { kind: 'none', caption: 'No video in this lesson · answer its questions on this page' };
  return { kind: 'none', caption: l.notes.length > 0 ? 'No video in this lesson · read its notes on this page' : 'No video in this lesson' };
}

export function teacherLessonPage(l: TeacherLesson, actions?: LessonActions, startAt?: number): LessonPage {
  const page = lessonFromApi(l, actions, startAt, l.course);
  return {
    ...page,
    play: playOf(l, page.play),
    // Watch Later keeps class lessons only.
    saveable: false,
    next: page.next && l.next ? { ...page.next, href: { pathname: '/learn/lesson', params: { id: String(l.next.id), course: String(l.course) } } } : null,
    checks: l.checks.map((c) => ({ id: c.id, question: c.question, options: c.options, mine: c.result })),
  };
}

const file = (url: string) => url.split('?')[0];

/** The lesson read again, keeping the video's first link: each answer signs a new one, which would start it over. */
export function sameVideo(before: TeacherLesson | undefined, now: TeacherLesson): TeacherLesson {
  if (!before?.recording || !now.recording || file(before.recording.url) !== file(now.recording.url)) return now;
  return { ...now, recording: { ...now.recording, url: before.recording.url } };
}
