/**
 * The library's recommendations (Edwin's audit, P2): each says why to study it, what to do and how the learner will
 * know they have improved. Teachers' study tasks come first, then the topics the learner's marked work shows as weak.
 */
import type { components } from '@/lib/api/schema';
import type { StudyTopic } from '@/lib/ops/queries';

import { studyCards } from './recommend';

type StudyPlan = components['schemas']['StudyPlan'];
type StudyItem = components['schemas']['StudyPlanItem'];

const task = (over: Partial<StudyItem> = {}): StudyItem => ({
  id: 'rec-12',
  source: 'teacher',
  outcome: '',
  answers: '',
  check: null,
  recommendations: [12],
  subject: 'Mathematics',
  skill: 'Completing the square',
  goal: 'Solve quadratics by completing the square',
  criterion: 'Score 4 of 5 on the follow-up check',
  purpose: 'remediation',
  required: false,
  resource: { kind: 'library_item', title: 'Quadratic Equations', content_item: 'b1', link: '/learn/library/b1/read?page=82', pages: '82-90' },
  steps: ['Read Chapter 4', 'Watch the worked example', 'Answer the practice questions'],
  effort_minutes: 30,
  due_on: '',
  fallback: '',
  state: 'assigned',
  why: 'Your last assessment showed difficulty completing the square.',
  teachers: [{ id: 3, name: 'Ms. Achieng', note: '' }],
  ...over,
});

const plan = (items: StudyItem[]): StudyPlan => ({
  next_action: items[0] ?? null,
  alternatives: items.slice(1),
  week: items,
  deferred: [],
  conflicts: [],
  ranking: 'rules-fallback',
  rule_version: 'x',
  weekly_minutes: 0, not_assessed: [],
});

const weak: StudyTopic = { topic: 'Respiration', subject: 'Biology', items: [{ id: 'b7', title: 'Respiration and Gaseous Exchange', type: 'textbook' }, { id: 'v2', title: 'How cells release energy', type: 'video' }] };

describe('the library recommendations', () => {
  test('a teacher’s task says who set it, why, what to do and how the learner will know', () => {
    const [card] = studyCards(plan([task()]), [], new Set(['b1']));
    expect(card).toMatchObject({
      id: 'rec-12',
      label: 'Recommended by Ms. Achieng',
      title: 'Quadratic Equations, pages 82-90',
      context: 'Mathematics · Completing the square',
      why: 'Your last assessment showed difficulty completing the square.',
      steps: ['Read Chapter 4', 'Watch the worked example', 'Answer the practice questions'],
      check: 'Score 4 of 5 on the follow-up check',
      minutes: 30,
      link: '/learn/library/b1/read?page=82',
      bookId: 'b1',
    });
  });

  test('the teacher’s note comes before the reason the API writes, and the goal when there is neither', () => {
    const noted = studyCards(plan([task({ teachers: [{ id: 3, name: 'Ms. Achieng', note: 'Start with example 4.2.' }] })]), [], new Set())[0];
    expect(noted.why).toBe('Start with example 4.2.');
    const bare = studyCards(plan([task({ why: '', teachers: [] })]), [], new Set())[0];
    expect(bare.why).toBe('Solve quadratics by completing the square');
    expect(bare.label).toBe('Recommended by your teacher');
  });

  test('two teachers who set the same work are both named, and a task listed twice is shown once', () => {
    const both = task({ teachers: [{ id: 3, name: 'Ms. Achieng', note: '' }, { id: 4, name: 'Mr. Okello', note: '' }] });
    const cards = studyCards(plan([both, both]), [], new Set());
    expect(cards).toHaveLength(1);
    expect(cards[0].label).toBe('Recommended by Ms. Achieng and Mr. Okello');
  });

  test('a weak topic comes after the teachers’ tasks, with the library’s books for it and no mark shown', () => {
    const cards = studyCards(plan([task()]), [weak], new Set(['b1', 'b7']));
    expect(cards.map((c) => c.id)).toEqual(['rec-12', 'weak-Biology-Respiration']);
    expect(cards[1]).toMatchObject({
      label: 'Practise a weak topic',
      title: 'Respiration',
      context: 'Biology',
      why: 'Your recent marked work shows Respiration needs more practice.',
      steps: ['Read Respiration and Gaseous Exchange', 'Watch How cells release energy'],
      bookId: 'b7',
    });
    expect(cards[1].why).not.toMatch(/\d/);
  });

  test('a weak topic whose only book a teacher already set is not repeated', () => {
    const one: StudyTopic = { topic: 'Quadratics', subject: 'Mathematics', items: [{ id: 'b1', title: 'Quadratic Equations', type: 'textbook' }] };
    expect(studyCards(plan([task()]), [one], new Set(['b1'])).map((c) => c.id)).toEqual(['rec-12']);
  });

  test('nothing to recommend draws no cards, and there are never more than six', () => {
    expect(studyCards(undefined, undefined, new Set())).toEqual([]);
    const many = Array.from({ length: 9 }, (_, i) => task({ id: `rec-${i}`, recommendations: [i] }));
    expect(studyCards(plan(many), [], new Set())).toHaveLength(6);
  });
});
