/** The lesson page's sample: "Completing the square", with its progress, chapters, notes and quick check. */
import type { LessonPage } from '@/features/learner/lesson/lesson-data';

import type { MockData } from './index';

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
const NOTES = [
  'Halve the number in front of x, then square it.',
  'Add and take away that square, so the expression keeps its value.',
  'The first three terms are now a perfect square: x² + bx + (b/2)² = (x + b/2)².',
];
const OBJECTIVES = ['Understand what completing the square means.', 'Rewrite quadratic expressions in the form (x + a)² + b.', 'Use the method to solve quadratic equations.'];
const PROGRESS = [
  { label: 'Watch the lesson', done: true },
  { label: 'Review key notes', done: true },
  { label: 'Complete quick check', done: true },
  { label: 'Do the exercise', done: false },
  { label: 'Try practice questions', done: false },
];
/** The sub-topic's first exercises, which follow a lesson its teacher placed none after. */
const EXERCISES = [1, 2, 3].map((n) => ({
  id: n,
  title: `Quadratic Equations: practice ${n}`,
  detail: '5 questions · Foundation',
  standing: 'Not tried yet',
  tried: false,
  href: { pathname: '/learn/subjects/[key]' as const, params: { key: 'mathematics', tab: 'exercises' } },
}));
const CHECK = {
  question: 'Complete the square: x² + 10x + ___',
  options: ['5', '10', '25', '100'],
  answer: 2,
  right: 'Half of 10 is 5, and 5² = 25.',
  wrong: 'Halve the 10 first, then square it.',
};
const SECONDS = 18 * 60;

/** The sample lesson; a video or course lesson's id gives that lesson's title and length. */
export function sampleLessonPage(learner: MockData['learner'], id: string | undefined): LessonPage {
  const video = learner.videoHub.lessons.find((l) => l.id === id);
  const course = learner.courses.flatMap((c) => c.modules.flatMap((m) => m.lessons)).find((l) => l.id === id);
  const title = video?.title ?? course?.title ?? 'Completing the square';
  const seconds = video?.seconds ?? (course ? course.minutes * 60 : SECONDS);
  const length = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return {
    title,
    summary: 'Learn how to complete the square, with step-by-step examples and practice questions.',
    subject: 'Mathematics',
    strand: 'Patterns and Algebra',
    topic: 'Quadratic Equations',
    icon: 'calculator',
    level: 'Intermediate',
    saveable: true,
    play: { kind: 'sample', seconds },
    length,
    objectives: OBJECTIVES,
    facts: [
      { icon: 'book', label: 'Subject', value: 'Mathematics' },
      { icon: 'layers', label: 'Topic', value: 'Quadratic Equations' },
      { icon: 'chart', label: 'Level', value: 'Intermediate' },
      { icon: 'clock', label: 'Duration', value: `${length} min` },
      { icon: 'calendar', label: 'Last updated', value: '10 Dec 2026' },
    ],
    progress: PROGRESS,
    next: { title: 'Solving Quadratic Equations', detail: 'Next in: Quadratic Equations', href: '/learn/lesson', length: '12:40' },
    course: { title: 'Mathematics', n: 7, of: 19, previous: { title: 'Factorising quadratics', href: '/learn/lesson' }, next: { title: 'Solving Quadratic Equations', href: '/learn/lesson' }, href: '/learn/course' },
    chapters: CHAPTERS,
    transcript: TRANSCRIPT,
    notes: NOTES,
    exercises: EXERCISES,
    check: CHECK,
  };
}
