/** The class teacher's promotion review: what Maple suggests, what the teacher changes, and why it is sent. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { Review, ReviewLearner } from './promotion';
import { ReviewCard, StudyPanel } from './PromotionReviewCard';

jest.mock('@/lib/api/client', () => ({ api: {} }));

const learner = (id: number, name: string, over: Partial<ReviewLearner>): ReviewLearner => ({
  id, name, band: 'Good', average: 72, outcomes: { met: 8, of: 10 }, compulsory: [{ subject_id: 1, name: 'English', mark: 70 }], below: [], critical: [],
  projects: { met: 1, of: 1 }, assessments: { met: 2, of: 2 }, suggested: 'promote', recommended: '', reason: '', ...over,
} as ReviewLearner);
const REVIEW = {
  school_id: 1, class_id: 5, class: 'S2 East', level: 'S2', next: 'S3', year: '2026', next_year: '2027', status: 'draft', sent_at: null, agreed_at: null, returned_note: '', can_recommend: true,
  targets: { average: 60, outcomes: 70, compulsory: 40, projects: 100, assessments: 100 }, marked: { met: 7, of: 8 },
  learners: [learner(1, 'Peace Nabirye', {}), learner(2, 'Mark Okot', { average: 46, band: 'Developing', suggested: 'repeat' })],
} as unknown as Review;

const save = jest.fn();
const send = jest.fn();
const open = (review: Review = REVIEW) => render(<ReviewCard review={review} save={save} send={send} study={(x) => <Text>{`study for ${x.name}`}</Text>} />);

beforeEach(() => {
  save.mockReset().mockResolvedValue(undefined);
  send.mockReset().mockResolvedValue(undefined);
});

it('opens on the learner who is not simply promoted, with why and what to study', async () => {
  await open();
  expect(screen.getByText('Promotion review, Senior 2 East')).toBeTruthy();
  expect(screen.getByText('Senior 2 to Senior 3 · 2026 · 0 of 2 learners reviewed · 7 of 8 subject teachers have confirmed their marks')).toBeTruthy();
  expect(screen.getByText('Mark Okot: why repeat?')).toBeTruthy();
  expect(screen.getByText('The year’s average is 46%, below the 60% target.')).toBeTruthy();
  expect(screen.getByText('study for Mark Okot')).toBeTruthy();
});

it('sends Maple’s suggestion for everyone the teacher left as they were', async () => {
  await open();
  await fireEvent.press(screen.getByRole('button', { name: 'Send to Director of Studies' }));
  await waitFor(() => expect(send).toHaveBeenCalled());
  expect(save).toHaveBeenCalledWith([{ learner_id: 1, recommend: 'promote', reason: '' }, { learner_id: 2, recommend: 'repeat', reason: '' }]);
});

it('asks why when the teacher recommends something else, and saves only what was changed', async () => {
  await open();
  await fireEvent.press(screen.getByRole('button', { name: 'You recommend for Mark Okot: Repeat recommended' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Promote with support' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save for later' }));
  expect(screen.getByText('Say why you recommend something else for Mark Okot.')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Your reason for Mark Okot'), 'He was ill in term 2.');
  await fireEvent.press(screen.getByRole('button', { name: 'Save for later' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith([{ learner_id: 2, recommend: 'promote_support', reason: 'He was ill in term 2.' }]));
  expect(send).not.toHaveBeenCalled();
});

it('keeps what was typed and says why when the server refuses', async () => {
  save.mockRejectedValue(new Error('The review was already sent.'));
  await open();
  await fireEvent.press(screen.getByRole('button', { name: 'Send to Director of Studies' }));
  expect(await screen.findByText('The review was already sent.')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it('can only be read once it is sent, and says why it came back', async () => {
  await open({ ...REVIEW, status: 'sent', can_recommend: false, sent_at: '2026-11-28T09:00:00Z' });
  expect(screen.getByText('Sent to the Director of Studies on 28 Nov 2026.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Send to Director of Studies' })).toBeNull();
  await screen.rerender(<ReviewCard review={{ ...REVIEW, status: 'returned', returned_note: 'Look at Mark again.' }} save={save} send={send} study={() => null} />);
  expect(screen.getByText('The Director of Studies sent this back: Look at Mark again.')).toBeTruthy();
});

it('sets only the study that can be set and is not set yet', async () => {
  const w = { id: 'a', subject: 'English', subject_id: 1, skill: 'Write a report', outcome_id: 3, ref: 'exercise:7', set: false, topic: 'Reports', title: '10 questions', why: '', kind: 'exercise', link: '/x', minutes: 15 };
  const set = jest.fn().mockResolvedValue(undefined);
  await render(<StudyPanel x={REVIEW.learners[1]} work={[w, { ...w, id: 'b', ref: '' }, { ...w, id: 'c', set: true }]} set={set} />);
  await act(async () => {
    await fireEvent.press(screen.getByText('Set this for Mark'));
  });
  expect(set).toHaveBeenCalledWith([w]);
});
