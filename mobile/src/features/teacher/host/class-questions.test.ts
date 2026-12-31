import { emptyDraft, inputFrom, onTheCard, type QuestionDraft } from './class-questions';
import type { ClassQuestion } from './class-questions-api';

const vote = (over: Partial<QuestionDraft> = {}): QuestionDraft => ({ ...emptyDraft(), question: ' Which? ', options: ['Red', '', ' Blue ', ''], ...over });
const q = (id: number, over: Partial<ClassQuestion>): ClassQuestion => ({
  id, kind: 'vote', question: 'Which?', options: [], correct: null, state: 'draft', closes_in: null, answered: 0, totals: [], answers: [], ...over,
});

describe('what a teacher writes for a live class', () => {
  it('leaves out empty options and keeps the right one in its place', () => {
    expect(inputFrom(vote({ correct: 2 }))).toEqual({ kind: 'vote', question: 'Which?', options: ['Red', 'Blue'], correct: 1 });
    expect(inputFrom(vote())).toEqual({ kind: 'vote', question: 'Which?', options: ['Red', 'Blue'] });
  });
  it('sends no options with a problem or an end task', () => {
    expect(inputFrom(vote({ kind: 'exit', correct: 0 }))).toEqual({ kind: 'exit', question: 'Which?' });
  });
  it.each([
    ['Write the question.', { question: ' ' }],
    ['Write at least two options.', { options: ['Red', '', '', ''] }],
    ['Two options are the same.', { options: ['Red', 'Red ', '', ''] }],
    ['The option marked as right is empty.', { correct: 1 }],
  ])('says "%s"', (problem, over) => {
    expect(inputFrom(vote(over))).toBe(problem);
  });
});

it('puts the question the class has on the card, then the next to ask, then the last asked', () => {
  const closed = q(1, { state: 'closed' });
  const next = q(2, {});
  const open = q(3, { state: 'open' });
  const end = q(4, { kind: 'exit', state: 'open' });
  expect(onTheCard([closed, next, open, end])).toBe(open);
  expect(onTheCard([closed, next, end])).toBe(next);
  expect(onTheCard([closed, end])).toBe(closed);
  expect(onTheCard([end])).toBeNull();
  expect(onTheCard([closed, next], 1)).toBe(closed);
  expect(onTheCard([closed, next, open], 1)).toBe(open);
});
