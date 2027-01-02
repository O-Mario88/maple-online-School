/**
 * The learner's video lessons from the API (GET /api/v1/learner/video-lessons/) as the Video Lessons
 * page draws them: how far the learner watched each (attending counts as all of it), who uploaded it,
 * its figures, what its chalkboard writes, the learner's saved lists and each subject's topic quiz.
 */
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';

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
    watched: l.done ? l.seconds : Math.min(l.watched, l.seconds),
    added: schoolDay(l.added),
    ...(l.last_watched ? { lastWatched: schoolDay(l.last_watched) } : {}),
    mine: true,
    // What the recording writes on the chalkboard, else the lesson's topic, else its subject.
    board: l.board || l.topic || l.subject,
    uploader: l.uploader,
    views: l.views,
    likes: l.likes,
    comments: l.comments,
    ...(l.rating === null ? {} : { rating: l.rating }),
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
    saved: { later: api.saved.later.map(String), downloaded: api.saved.downloaded.map(String) },
    quiz: api.quizzes.length > 0,
    quizPapers: Object.fromEntries(api.quizzes.map((q) => [q.subject, String(q.paper)])),
  };
}
