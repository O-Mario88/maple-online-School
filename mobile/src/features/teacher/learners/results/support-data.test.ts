import { classResults as sample } from '@/mock/class-results';

import { NO_FILTERS } from './results-data';
import { datesLine, familyWords, learnerWords, nextWords, soFarWords, type Support, type SupportLearner, supportShown, supportTargets, topicChoices, whoWords } from './support-data';

const learner = (over: Partial<SupportLearner> = {}): SupportLearner => ({ id: 1, name: 'Mark Okot', stage: 'in_progress', reason: '', before: '', level: '', next_on: '', family: '', ...over });
const year = new Date().getFullYear();
const line = (over: Partial<Support> = {}): Support => ({
  key: 'support-1', subject: 'Mathematics', topic: 'Ratios', topic_id: 1, outcome: 'Share in a ratio', outcome_id: 2, purpose: 'support', class: '', squad: '', set_on: `${year}-02-20`,
  due_on: `${year}-02-26`, review_on: `${year}-03-02`, stage: 'in_progress', finished: 0, checked: 0, improved: 0, kept: 0, next_on: '', studies: [], learners: [learner(), learner({ id: 2, name: 'Joy Namono' })], ...over,
});

test('who it is for is a squad, a class, one learner by name or a number of them', () => {
  expect(whoWords(line({ squad: 'Algebra Aces' }))).toBe('Squad: Algebra Aces');
  expect(whoWords(line({ class: 'Senior 3 East' }))).toBe('Senior 3 East');
  expect(whoWords(line())).toBe('2 learners');
  expect(whoWords(line({ learners: [learner()] }))).toBe('Mark Okot');
});

test('each stage says how far it has come and what comes next', () => {
  const one = (l: Partial<SupportLearner>) => [learner(l)];
  for (const [s, soFar, next] of [
    [line({ finished: 1 }), '1 of 2 finished', 'Finish by 26 Feb'],
    [line({ due_on: '' }), '0 of 2 finished', 'No day to finish by'],
    [line({ stage: 'waiting', finished: 2 }), '2 of 2 finished', 'Check on 2 Mar'],
    [line({ stage: 'waiting', finished: 2, checked: 1 }), '1 of 2 checked', 'Check on 2 Mar'],
    [line({ stage: 'needs_you', learners: one({ stage: 'needs_you', reason: 'talk' }) }), 'Two rounds, no change', 'Talk with Mark'],
    [line({ stage: 'needs_you', learners: [learner({ stage: 'needs_you', reason: 'missed' }), learner({ id: 2, stage: 'kept' })] }), '1 of 2 need you', 'Talk with Mark'],
    [line({ stage: 'improved', learners: [learner({ stage: 'improved', level: 'demonstrating' }), learner({ id: 2, stage: 'finished' })], next_on: `${year}-03-09` }), '1 of 2 now show it', 'Show again on 9 Mar'],
    [line({ stage: 'improved', learners: [learner({ stage: 'improved', level: 'developing' }), learner({ id: 2, stage: 'kept', level: 'demonstrating' })] }), '2 of 2 did better', 'Nothing more to check'],
    [line({ stage: 'improved', learners: one({ stage: 'improved', before: 'further_practice', level: 'demonstrating' }) }), 'Needs practice to shown', 'Nothing more to check'],
    [line({ stage: 'kept', kept: 2, next_on: `${year}-04-05` }), '2 of 2 still show it', 'Next on 5 Apr'],
  ] as const) {
    expect([soFarWords(s), nextWords(s, `${year}-02-21`)]).toEqual([soFar, next]);
  }
});

test('a day gone by is said to be due', () => {
  const after = `${year}-03-10`;
  expect(nextWords(line({ stage: 'waiting' }), after)).toBe('Check was due 2 Mar');
  expect(nextWords(line({ stage: 'kept', next_on: `${year}-03-09` }), after)).toBe('Show again, due 9 Mar');
});

test('finishing the study is never said to be showing it', () => {
  expect(learnerWords(learner({ stage: 'finished' }))).toBe('No marked work on it since');
  expect(datesLine(line({ review_on: '' }))).toBe('Set 20 Feb. Finish by 26 Feb.');
});

test('the list is narrowed by stage and by topic', () => {
  const all = [line(), line({ key: 'support-2', topic: 'Graphs', stage: 'kept' })];
  expect(supportShown(all, { ...NO_FILTERS, stage: 'kept' }).map((s) => s.key)).toEqual(['support-2']);
  expect(supportShown(all, { ...NO_FILTERS, topic: 'Ratios' }).map((s) => s.key)).toEqual(['support-1']);
  expect(topicChoices(all).map((c) => c.label)).toEqual(['Every topic', 'Graphs', 'Ratios']);
});

test('new support starts on a topic to teach again, and an open topic is set by its outcomes', () => {
  const names = supportTargets(sample.topics, null).map((t) => t.label);
  expect(names.slice(0, 2)).toEqual(['Quadratic equations', 'Statistics']);
  const open = supportTargets(sample.topics, sample.topics[1]);
  expect(open[0].label).toBe('Solve an equation with the formula');
  expect(open.filter((t) => t.topic === sample.topics[1].id && t.outcome === null)).toHaveLength(1);
});

test('what a parent said is told beside the learner, and nothing where none did', () => {
  expect([familyWords(learner()), familyWords(learner({ family: 'seen' })), familyWords(learner({ family: 'helped' }))]).toEqual(['', 'A parent has seen this', 'A parent helped at home']);
});
