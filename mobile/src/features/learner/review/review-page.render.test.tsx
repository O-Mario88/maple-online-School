/** Reviewing a classmate's work: nobody is named, no mark is given, and the learner is told what opening it costs. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ReviewPageData } from './review-live';
import { type ReviewActions, ReviewPage } from './ReviewPage';
import { reviewWords } from './ReviewCard';

jest.mock('expo-router/head', () => () => null);
jest.mock('@/features/learner/work/editor/SolutionEditor', () => {
  const { createElement } = jest.requireActual('react');
  return { SolutionEditor: ({ solution }: { solution: string }) => createElement(jest.requireActual('react-native').Text, null, solution) };
});

const page = (over: Partial<ReviewPageData> = {}): ReviewPageData => ({
  title: 'The garden', instructions: 'Which garden is largest?', opens_at: '2027-01-02T09:00:00Z', wait: '', given: 0, wanted: 2,
  criteria: [{ key: 'c1', name: 'Explains why', description: '' }], work: null, ...over,
});
const work = { review_id: 9, solution: 'The square is largest.', final_answer: '', code: '', code_language: '' };
const show = async (data: ReviewPageData, over: Partial<ReviewActions> = {}) => {
  const actions = { open: jest.fn(), give: jest.fn(), busy: false, error: null, ...over };
  await render(<ReviewPage page={data} assignment="5" actions={actions} />);
  return actions;
};

it('warns that the learner’s own work closes before a classmate’s is opened', async () => {
  const actions = await show(page());
  expect(screen.getByText(/you can’t hand your own work in again/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Open a classmate’s work' }));
  expect(actions.open).toHaveBeenCalledTimes(1);
});

it('sends an answer for each criterion with both comments', async () => {
  const actions = await show(page({ work }));
  expect(screen.getByText('The square is largest.')).toBeTruthy();
  expect(screen.getByText('The garden · 1 of 2')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Explains why: Partly' }));
  await fireEvent.changeText(screen.getByLabelText('What works well'), 'Your reason is clear.');
  await fireEvent.changeText(screen.getByLabelText('What to improve'), 'Say how you know.');
  await fireEvent.press(screen.getByRole('button', { name: 'Send review' }));
  expect(actions.give).toHaveBeenCalledWith(9, { strengths: 'Your reason is clear.', improve: 'Say how you know.', criteria: { c1: 'partly' } });
});

it('takes away what was wrong with the last try once the learner writes again', async () => {
  await show(page({ work }), { error: 'Write a little more about what to improve.' });
  expect(screen.getByText('Write a little more about what to improve.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('What to improve'), 'Say how you know.');
  expect(screen.queryByText('Write a little more about what to improve.')).toBeNull();
});

it('does not repeat the warning before the second piece of work', async () => {
  await show(page({ given: 1 }));
  expect(screen.queryByText(/you can’t hand your own work in again/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Open the next one' })).toBeTruthy();
});

it('says why there is nothing to read, and offers it only when there is', () => {
  expect(reviewWords(page({ wait: 'hand_in' })).open).toBe(false);
  expect(reviewWords(page({ wait: 'due' })).text).toMatch(/^Your work is in\. Classmates’ work opens /);
  expect(reviewWords(page({ wait: 'finished', given: 2 })).open).toBe(false);
  expect(reviewWords(page({ given: 1 }))).toEqual({ text: '1 of 2 reviewed. One more to read.', open: true });
});
