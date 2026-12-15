import type { ApiNetPost } from './from-api';
import { type ApiNetAnswer, reviewFrom, reviewHref } from './review';

const NOW = new Date('2026-11-08T10:00:00Z');

const question = {
  id: 1,
  kind: 'question',
  title: 'Why do plants need sunlight to grow?',
  body: 'Write a short explanation in 3–5 sentences.',
  subject: 'Science',
  level_name: 'S3',
  answers: 2,
  due_at: '2026-11-08T15:00:00Z',
} as ApiNetPost;

const answer = (over: Partial<ApiNetAnswer>): ApiNetAnswer => ({
  id: 5,
  learner_name: 'Grace N.',
  mine: false,
  body: 'Plants use sunlight to make food.',
  helpful: false,
  feedback: '',
  feedback_at: null,
  created_at: '2026-11-08T09:30:00Z',
  ...over,
});

describe("a teacher's review of answers to their question", () => {
  it('shows the question as the learners saw it, and each answer with its feedback', () => {
    const r = reviewFrom(question, [answer({}), answer({ id: 6, learner_name: 'Samuel N.', helpful: true, feedback: 'Well explained.' })], NOW);
    expect(r).toMatchObject({ id: '1', tag: 'Question (S3 Science)', title: 'Why do plants need sunlight to grow?', prompt: 'Write a short explanation in 3–5 sentences.', answered: 2 });
    expect(r.answers).toEqual([
      { id: '5', name: 'Grace N.', ago: '30m ago', body: 'Plants use sunlight to make food.', helpful: false, feedback: '' },
      { id: '6', name: 'Samuel N.', ago: '30m ago', body: 'Plants use sunlight to make food.', helpful: true, feedback: 'Well explained.' },
    ]);
  });

  it('links each question to its review page', () => {
    expect(reviewHref('42')).toBe('/network/questions/42');
  });
});
