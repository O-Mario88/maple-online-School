/** The lesson page's sample: a quadratics lesson with chapters, a transcript and a quick check. */
import type { LessonPage } from '@/features/learner/lesson/lesson-data';

import type { MockData } from './index';

const QUALITIES = ['144p', '360p', '720p', '1080p'];
const TRANSCRIPT = [
  { at: '00:12', text: 'Today we turn any quadratic into a perfect square.' },
  { at: '01:40', text: 'Take x² + 6x. Half of 6 is 3, and 3 squared is 9.' },
  { at: '03:05', text: 'So x² + 6x + 9 is (x + 3)². That is the whole trick.' },
  { at: '05:30', text: 'Now solve x² + 6x − 7 = 0 by completing the square.' },
];
const CHAPTERS = [
  { text: 'Why complete the square', at: '00:00' },
  { text: 'Half and square', at: '01:40' },
  { text: 'Solving equations', at: '05:30' },
  { text: 'Market problem', at: '11:20' },
];
const CHECK = {
  question: 'Complete the square: x² + 10x + ___',
  options: ['5', '10', '25', '100'],
  answer: 2,
  right: 'Half of 10 is 5, and 5² = 25.',
  wrong: 'Halve the 10 first, then square it.',
};
const FALLBACK_MINUTES = 18;

/** The sample lesson with this id (a video or a course lesson), else the learner's next lesson. */
export function sampleLessonPage(learner: MockData['learner'], id: string | undefined): LessonPage {
  const video = learner.videoHub.lessons.find((l) => l.id === id);
  const lesson = (video && { title: video.title, minutes: video.seconds / 60 }) ??
    learner.courses.flatMap((c) => c.modules.flatMap((m) => m.lessons)).find((l) => l.id === id) ?? { title: learner.nextUp.title, minutes: FALLBACK_MINUTES };
  return {
    title: lesson.title,
    detail: '',
    play: { kind: 'sample', seconds: lesson.minutes * 60 },
    qualities: QUALITIES,
    chapters: CHAPTERS,
    transcript: TRANSCRIPT,
    check: CHECK,
  };
}
