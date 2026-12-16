import type { TopicProgress } from '@/lib/curriculum/progress';

import { journeyProgress, learningJourney, type JourneyStep } from './learning-journey';
import type { TopicPage } from './topic-workspace';

type Activity = TopicPage['activities'][number];

const activity = (id: number, attempt_status: Activity['attempt_status'] = ''): Activity => ({
  id,
  title: `Activity ${id}`,
  framing: '',
  origin: 'maple',
  status: 'published',
  steps: 3,
  due_at: null,
  attempt_status,
  outcomes_verified: true,
});

const page = (over: Partial<TopicPage> = {}): TopicPage =>
  ({
    subject: { key: 'class-7', name: 'Mathematics' },
    topic: { id: 3, name: 'Fractions' },
    outcomes: [
      { id: 1, description: 'Adds fractions', code: '' },
      { id: 2, description: 'Compares fractions', code: '' },
    ],
    verified: true,
    syllabus: null,
    lessons: [],
    chapter: null,
    resources: [],
    questions: [],
    exercises: [],
    activities: [],
    projects: [],
    practicals: [],
    ...over,
  }) as TopicPage;

const measures = (over: Partial<TopicProgress> = {}): TopicProgress =>
  ({
    id: 3,
    name: 'Fractions',
    coverage: { done: 0, of: 0 },
    activities: { done: 1, of: 4 },
    practice: { of: 0, tried: 0, secure: 0, developing: 0, gap: 0 },
    outcomes: { of: 2, demonstrating: 1, developing: 0, further_practice: 0 },
    learning_outcomes: [],
    ...over,
  }) as TopicProgress;

const step = (steps: JourneyStep[], key: JourneyStep['key']) => steps.find((s) => s.key === key)!;

describe('a topic’s learning journey', () => {
  it('always has the seven steps in order, each with its action', () => {
    const steps = learningJourney(page(), new Map(), undefined);
    expect(steps.map((s) => [s.number, s.key, s.action])).toEqual([
      [1, 'read', 'Read'],
      [2, 'watch', 'Watch'],
      [3, 'practise', 'Practise'],
      [4, 'explore', 'Explore'],
      [5, 'investigate', 'Start'],
      [6, 'assess', 'Assess'],
      [7, 'review', 'Review'],
    ]);
  });

  it('opens nothing for a step with nothing on the topic yet, and says so', () => {
    const steps = learningJourney(page(), new Map(), undefined);
    expect(step(steps, 'read')).toMatchObject({ target: null, status: 'Nothing to read on this topic yet', complete: false });
    expect(step(steps, 'review')).toMatchObject({ target: null, status: 'Feedback appears here once a teacher assesses your work' });
  });

  it('counts the reading done and opens the first one not finished', () => {
    const resources = [
      { id: 'a', content_type: 'textbook' },
      { id: 'b', content_type: 'notes' },
      { id: 'v', content_type: 'video' },
    ] as TopicPage['resources'];
    const read = step(learningJourney(page({ resources }), new Map([['a', 100]]), undefined), 'read');
    expect(read).toMatchObject({ status: '1 of 2 read', complete: false, target: { kind: 'resource', id: 'b' } });
  });

  it('reads the topic’s chapter of Maple’s learner’s book first, counted once', () => {
    const chapter = { id: 'c', title: 'Fractions: learner’s book chapter' };
    const resources = [
      { id: 'b', content_type: 'notes' },
      { id: 'c', content_type: 'textbook' },
    ] as TopicPage['resources'];
    const read = step(learningJourney(page({ chapter, resources }), new Map(), undefined), 'read');
    expect(read).toMatchObject({ status: '0 of 2 read', target: { kind: 'resource', id: 'c' } });
    const alone = step(learningJourney(page({ chapter }), new Map([['c', 100]]), undefined), 'read');
    expect(alone).toMatchObject({ status: '1 of 1 read', complete: true, target: { kind: 'resource', id: 'c' } });
  });

  it('watches recorded lessons and videos, and a step is complete when everything is done', () => {
    const lessons = [{ id: 5, title: 'Halves', topic: 3, seconds: 60, done: true }];
    const resources = [{ id: 'v', content_type: 'video' }] as TopicPage['resources'];
    const watch = step(learningJourney(page({ lessons, resources }), new Map([['v', 100]]), undefined), 'watch');
    expect(watch).toMatchObject({ status: '2 of 2 watched', complete: true, target: { kind: 'lesson', id: 5 } });
  });

  it('practises the first exercise not yet tried', () => {
    const exercises = [
      { id: 8, attempts: 2 },
      { id: 9, attempts: 0 },
    ] as TopicPage['exercises'];
    expect(step(learningJourney(page({ exercises }), new Map(), undefined), 'practise')).toMatchObject({
      status: '1 of 2 tried',
      target: { kind: 'exercise', id: 9 },
    });
  });

  it('applies through Activities of Integration, handed in counting as done', () => {
    const explore = step(learningJourney(page({ activities: [activity(4, 'submitted'), activity(6, 'in_progress')] }), new Map(), undefined), 'explore');
    expect(explore).toMatchObject({ status: '1 of 2 handed in', target: { kind: 'activity', id: 6 } });
  });

  it('investigates through practicals and projects', () => {
    const projects = [{ id: 11, team_status: 'completed' }] as TopicPage['projects'];
    const investigate = step(learningJourney(page({ practicals: [activity(12)], projects }), new Map(), undefined), 'investigate');
    expect(investigate).toMatchObject({ status: '1 of 2 handed in', target: { kind: 'practical', id: 12 } });
  });

  it('assesses with the topic’s past paper questions and counts the outcomes a teacher has assessed', () => {
    const questions = [{ id: 1, paper: { board: 'uneb-ple', subject: 'mathematics', year: 2019 } }] as TopicPage['questions'];
    const assess = step(learningJourney(page({ questions }), new Map(), measures()), 'assess');
    expect(assess).toMatchObject({ status: '1 of 2 outcomes assessed · 1 past paper question', target: { kind: 'question', index: 0 } });
    expect(step(learningJourney(page(), new Map(), measures()), 'assess').target).toEqual({ kind: 'progress' });
  });

  it('reviews feedback on returned or assessed work and recommended practice', () => {
    const steps = learningJourney(page({ activities: [activity(4, 'returned'), activity(5, 'assessed')] }), new Map(), measures({ outcomes: { of: 2, demonstrating: 0, developing: 0, further_practice: 1 } }));
    expect(step(steps, 'review')).toMatchObject({ status: '2 pieces of work with feedback · 1 outcome to practise further', target: { kind: 'progress' } });
  });
});

describe('the topic’s progress bar', () => {
  it('is the share of the topic’s planned learning activities handed in, and absent with none planned', () => {
    expect(journeyProgress(measures())).toEqual({ share: 0.25, line: '25% of planned learning activities completed' });
    expect(journeyProgress(measures({ activities: { done: 0, of: 0 } }))).toBeNull();
    expect(journeyProgress(undefined)).toBeNull();
  });
});
