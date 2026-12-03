/**
 * The learner's video lessons from the API (GET /api/v1/learner/video-lessons/) as the Video Lessons
 * page draws them. A lesson the learner attended counts as watched; Maple keeps no watch progress, views,
 * ratings, saves or topic quizzes, so those stay out and the page hides what needs them.
 */
import type { components } from '@/lib/api/schema';

import type { VideoHub, VideoLessonItem } from './videoLessons';

type Api = components['schemas']['LearnerVideoLessons'];
type ApiLesson = Api['lessons'][number];

/** Where a lesson on none of the curriculum's topics goes, as on the course page. */
const MORE_LESSONS = 'More lessons';

const unique = (xs: readonly string[]) => [...new Set(xs)];

/** The subjects, the one with the newest lesson first, so the page opens on what's new. */
function subjectsByNewest(lessons: readonly VideoLessonItem[]): string[] {
  const newest = [...lessons].sort((a, b) => b.added.localeCompare(a.added) || a.subject.localeCompare(b.subject));
  return unique(newest.map((l) => l.subject));
}

function lessonFromApi(l: ApiLesson): VideoLessonItem {
  return {
    id: String(l.id),
    n: l.number,
    title: l.title,
    subject: l.subject,
    level: l.level,
    topic: l.topic || MORE_LESSONS,
    seconds: l.seconds,
    watched: l.done ? l.seconds : 0,
    added: l.added.slice(0, 10),
    mine: true,
    // The chalkboard shows the lesson's topic, or its subject when it has none.
    board: l.topic || l.subject,
  };
}

/** The page's hub; pictures are served from base. */
export function videoHubFromApi(api: Api, base: string): VideoHub {
  const lessons = api.lessons.map(lessonFromApi);
  return {
    hero: api.hero ? { uri: `${base}${api.hero}` } : null,
    lessons,
    subjects: subjectsByNewest(lessons),
    levels: unique(lessons.map((l) => l.level)).map((v) => ({ value: v, label: v })),
    saved: null,
    quiz: false,
  };
}
