/** "Preview as learner": the learner's own activity page, drawn from the draft, with nothing of the teacher's in it. */
import { mock } from '@/mock';

import type { Draft, FormLists } from './form-page';
import { previewOf } from './preview';

const sample = mock.teacher.activityForm.draft as Draft;
const lists = mock.teacher.activityForm.lists as FormLists;

const view = (draft: Draft = sample, partOneIn = false) => previewOf(draft, lists, null, partOneIn);

it('shows the learner the title, situation, tasks and marks as written', () => {
  const v = view();
  expect([v.title, v.kind, v.level, v.topic, v.minutes, v.marks]).toEqual(['Starting a School Business', 'Activity of Integration', 'Senior 1 East Mathematics', 'Business Arithmetic', 45, 20]);
  expect(v.tasks).toEqual(sample.tasks.map((t) => t.text));
  expect(v.outcomes).toEqual(['Identify business expenditure', 'Calculate total business costs', 'Calculate percentage profit', 'Compare alternative investments']);
  expect(v.dueAt).toBe('2026-12-28');
});

it('never carries what is for the teacher alone', () => {
  const sent = JSON.stringify([view(), view(sample, true)]);
  for (const secret of [sample.guidance.steps.understand.expected, sample.guidance.steps.solve.expected, sample.partTwo.conclusions, 'UGX 345,000', '13.04%', 'Ignoring transport expenses']) expect(sent).not.toContain(secret);
});

it('offers the strategies, checks and task prompts the teacher chose, and holds hand-in for the steps marked', () => {
  const { support } = view();
  expect(support).toMatchObject({ folded: false, strategies: ['table', 'parts', 'compare', 'own'], explainStrategy: true, required: ['understand', 'plan', 'solve'] });
  expect(support.taskPrompts).toHaveLength(5);
  expect(support.files).toEqual(['information', 'answers']);
  const written = { ...sample.guidance.steps, solve: { ...sample.guidance.steps.solve, photos: false } };
  expect(view({ ...sample, guidance: { ...sample.guidance, steps: written } }).support.files).toEqual(['information']);
  const light = view({ ...sample, guidance: { ...sample.guidance, mode: 'light' } }).support;
  expect(light.folded).toBe(true);
  expect(view({ ...sample, guidance: { ...sample.guidance, mode: 'exam' } }).support.taskPrompts).toEqual([]);
});

it('keeps Part 2 back until Part 1 is in, as the real page does', () => {
  expect(view().hasPartTwo).toBe(true);
  expect(view().partTwo).toBeNull();
  expect(view(sample, true).partTwo?.questions.map((q) => q.kind)).toEqual(['text', 'figures', 'choice']);
  expect(view(sample, true).partTwo?.change).toMatchObject({ from: 10000, to: 15000 });
  expect(view({ ...sample, partTwo: { ...sample.partTwo, on: false } }).hasPartTwo).toBe(false);
});

it('shows a step’s prompts in the modes that show them, and none in None and Exam', () => {
  const prompt = (mode: Draft['guidance']['mode']) => view({ ...sample, guidance: { ...sample.guidance, mode } }).steps[0].prompt;
  expect(prompt('guided')).toBe('Which costs and limits matter?');
  expect(prompt('structured')).toBe(prompt('guided'));
  expect(prompt('none')).toBe('');
  expect(prompt('exam')).toBe('');
});
