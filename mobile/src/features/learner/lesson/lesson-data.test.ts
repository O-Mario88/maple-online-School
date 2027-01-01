/**
 * A learner's lesson (GET /api/v1/learner/lesson/) as the lesson page's design draws it: the breadcrumb
 * (subject, strand and topic), its summary and level, its recording to play from where the learner left
 * off or the live class to join, its objectives, details, chapters, transcript and notes, the class's next
 * lesson, the quick check with the learner's last answer, and their progress through the lesson.
 */
import type { components } from '@/lib/api/schema';

import { clock, lessonFromApi, secondsNamed } from './lesson-data';

type LearnerLesson = components['schemas']['LearnerLesson'];

const lesson = (over: Partial<LearnerLesson> = {}): LearnerLesson => ({
  id: 3,
  title: 'Completing the square',
  summary: 'Learn how to complete the square.',
  subject: 'Mathematics',
  strand: 'Algebra',
  topic: 'Quadratic Expressions',
  level: 'Intermediate',
  updated: new Date(2026, 11, 10, 8, 0).toISOString(),
  recording: { url: 'https://video.example/3.mp4', seconds: 1080 },
  live: null,
  place: { seconds: 0, done: false },
  saved: false,
  objectives: ['Understand what completing the square means.', 'Use the method to solve quadratic equations.'],
  chapters: [
    { at: 0, title: 'Why complete the square' },
    { at: 100, title: 'Half and square' },
  ],
  transcript: [{ at: 12, text: 'Today we turn any quadratic into a perfect square.' }],
  prompts: [],
  notes: ['Halve the number in front of x, then square it.'],
  next: { id: 4, title: 'Solving Quadratic Equations', topic: 'Quadratic Expressions', seconds: 760 },
  in_course: { class: 12, title: 'Mathematics S3', n: 2, of: 3, previous: { id: 2, title: 'Expanding' }, next: { id: 4, title: 'Solving Quadratic Equations' } },
  check: { question: 'Complete the square: x² + 10x + ___', options: ['5', '10', '25', '100'], result: null },
  exercises: [
    { id: 7, title: 'Squares', subject_key: 'class-9', difficulty: 'foundation', questions: 1, attempts: 0, best: null, placed: true },
    { id: 8, title: 'Harder squares', subject_key: 'class-9', difficulty: 'advanced', questions: 5, attempts: 2, best: 80, placed: true },
  ],
  activities: [
    { key: 'watch', done: true },
    { key: 'notes', done: true },
    { key: 'check', done: false },
    { key: 'practice', done: false },
    { key: 'quiz', done: false },
  ],
  practice_paper: 9,
  quiz: 11,
  ...over,
});

describe('the lesson heading', () => {
  test('its title and summary, with subject, strand and topic as the breadcrumb and the subject as its icon', () => {
    const p = lessonFromApi(lesson());
    expect([p.title, p.summary]).toEqual(['Completing the square', 'Learn how to complete the square.']);
    expect([p.subject, p.strand, p.topic]).toEqual(['Mathematics', 'Algebra', 'Quadratic Expressions']);
    expect(p.icon).toBe('calculator');
    expect(p.level).toBe('Intermediate');
  });

  test('what the lesson lacks is left out', () => {
    const p = lessonFromApi(lesson({ summary: '', strand: '', topic: '', subject: 'Chemistry Club', level: '' }));
    expect([p.summary, p.strand, p.topic, p.level]).toEqual([null, null, null, null]);
    expect(p.icon).toBe('book');
  });

  test('the learner can save it, and it says whether they have', () => {
    expect(lessonFromApi(lesson()).saveable).toBe(true);
    expect(lessonFromApi(lesson()).saved).toBe(false);
    expect(lessonFromApi(lesson({ saved: true })).saved).toBe(true);
  });
});

describe('the video', () => {
  test('the recording plays in the page from where the learner left off, at its length', () => {
    const p = lessonFromApi(lesson({ place: { seconds: 300, done: false } }));
    expect(p.play).toEqual({ kind: 'recording', url: 'https://video.example/3.mp4', seconds: 1080, start: 300 });
    expect(p.length).toBe('18:00');
  });

  test('a lesson watched to the end starts again from the beginning', () => {
    expect(lessonFromApi(lesson({ place: { seconds: 1080, done: true } })).play).toMatchObject({ start: 0 });
  });

  it('goes on from where the learner stopped watching a finished lesson again', () => {
    expect(lessonFromApi(lesson({ place: { seconds: 300, done: true } })).play).toMatchObject({ start: 300 });
  });

  it('starts at the minute a link names, wherever the learner left it, and never past the end', () => {
    const left = lesson({ place: { seconds: 300, done: false } });
    expect(lessonFromApi(left, undefined, 540).play).toMatchObject({ start: 540 });
    expect(lessonFromApi(left, undefined, 9000).play).toMatchObject({ start: 1080 });
    expect(secondsNamed('540')).toBe(540);
    for (const wrong of [undefined, '', '-5', '1.5', 'abc', ['5']]) expect(secondsNamed(wrong)).toBeUndefined();
  });

  test("with no recording, the lesson's live class is joined instead, and there is no length", () => {
    const start = new Date(2026, 11, 3, 9, 0).toISOString();
    const p = lessonFromApi(lesson({ recording: null, live: { session: 7, start } }));
    expect(p.play).toEqual({ kind: 'live', sessionId: 7, start });
    expect(p.length).toBeNull();
  });

  test('with neither, there is nothing to play yet', () => {
    expect(lessonFromApi(lesson({ recording: null })).play).toEqual({ kind: 'none' });
  });

  test('chapters and transcript lines at their place in the video', () => {
    const p = lessonFromApi(lesson());
    expect(p.chapters).toEqual([
      { at: '00:00', text: 'Why complete the square' },
      { at: '01:40', text: 'Half and square' },
    ]);
    expect(p.transcript).toEqual([{ at: '00:12', text: 'Today we turn any quadratic into a perfect square.' }]);
  });
});

describe('what the lesson is about', () => {
  test('its objectives and notes', () => {
    const p = lessonFromApi(lesson());
    expect(p.objectives).toHaveLength(2);
    expect(p.notes).toEqual(['Halve the number in front of x, then square it.']);
  });

  test('its details: subject, topic, level, duration and when it was last updated', () => {
    expect(lessonFromApi(lesson()).facts).toEqual([
      { icon: 'book', label: 'Subject', value: 'Mathematics' },
      { icon: 'layers', label: 'Topic', value: 'Quadratic Expressions' },
      { icon: 'chart', label: 'Level', value: 'Intermediate' },
      { icon: 'clock', label: 'Duration', value: '18:00 min' },
      { icon: 'calendar', label: 'Last updated', value: '10 Dec 2026' },
    ]);
  });

  test('details it has no record of are left out', () => {
    const labels = lessonFromApi(lesson({ topic: '', level: '', recording: null })).facts.map((f) => f.label);
    expect(labels).toEqual(['Subject', 'Last updated']);
  });
});

describe('continue learning', () => {
  test("the class's next lesson, opening its own page, with its length", () => {
    expect(lessonFromApi(lesson()).next).toEqual({
      title: 'Solving Quadratic Equations',
      detail: 'Next in: Quadratic Expressions',
      href: { pathname: '/learn/lesson', params: { id: '4' } },
      length: '12:40',
    });
  });

  test('its place in the course, with the lessons either side and the course to go back to', () => {
    expect(lessonFromApi(lesson()).course).toEqual({
      title: 'Mathematics S3', n: 2, of: 3, href: { pathname: '/learn/course', params: { id: '12', lesson: '3' } },
      previous: { title: 'Expanding', href: { pathname: '/learn/lesson', params: { id: '2' } } },
      next: { title: 'Solving Quadratic Equations', href: { pathname: '/learn/lesson', params: { id: '4' } } },
    });
  });
  test('no length for a next lesson not yet recorded, and none after the last lesson', () => {
    expect(lessonFromApi(lesson({ next: { id: 4, title: 'Solving', topic: 'S3 Maths', seconds: null } })).next?.length).toBeUndefined();
    expect(lessonFromApi(lesson({ next: null })).next).toBeNull();
  });
});

describe('the quick check and progress', () => {
  test('the question and its options, unanswered as the design draws it even after an earlier answer', () => {
    const answered = lessonFromApi(lesson({ check: { question: 'Q', options: ['a', 'b'], result: { choice: 1, correct: true, note: 'Yes.' } } }));
    expect(answered.check).toEqual({ question: 'Q', options: ['a', 'b'] });
    expect(lessonFromApi(lesson({ check: null })).check).toBeNull();
  });

  test("the learner's activities in the lesson, in the design's words", () => {
    expect(lessonFromApi(lesson()).progress).toEqual([
      { label: 'Watch the lesson', done: true },
      { label: 'Review key notes', done: true },
      { label: 'Complete quick check', done: false },
      { label: 'Try practice questions', done: false },
      { label: 'Take lesson quiz', done: false },
    ]);
  });
});

describe('clock', () => {
  test('minutes and seconds, with hours past an hour', () => {
    expect([clock(0), clock(760), clock(3900)]).toEqual(['0:00', '12:40', '1:05:00']);
  });

  it('lists the exercises after the lesson, each opening in its subject', () => {
    const page = lessonFromApi(lesson());
    expect(page.exercises?.map((e) => [e.title, e.detail, e.standing])).toEqual([
      ['Squares', '1 question · Foundation', 'Not tried yet'],
      ['Harder squares', '5 questions · Advanced', 'Best 80%'],
    ]);
    expect(page.exercises?.[0].href).toEqual({ pathname: '/learn/subjects/[key]', params: { key: 'class-9', tab: 'exercises', exercise: '7' } });
  });
});
