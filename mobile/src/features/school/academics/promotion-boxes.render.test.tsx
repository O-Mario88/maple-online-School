/** The promotion rules, the Director of Studies' check and parents' requests, each opened by the person whose step it is. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { academicStructure } from '@/mock/school-academics';

import { daysTyped } from './LaterChecksBox';
import { PromotionDoors } from './PromotionDoors';
import { percentTyped } from './PromotionRulesBox';

const mockGet = jest.fn();
const mockPut = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), PUT: (...a: unknown[]) => mockPut(...a), POST: (...a: unknown[]) => mockPost(...a) } }));

const mockSetParams = jest.fn();
let mockAsked: { check?: string } = {};
jest.mock('expo-router', () => ({ router: { setParams: (...a: unknown[]) => mockSetParams(...a) }, useLocalSearchParams: () => mockAsked, useIsFocused: () => true }));

const BASE = '/api/v1/schools/{school}/promotion';
const LATER = '/api/v1/schools/{school}/later-checks/';
const SENT = { class_id: 5, class: 'S2 East', teacher_id: 7, status: 'sent', sent_by: 'Tessa Akello', sent_at: '2026-11-28T09:00:00Z', agreed_by: '', agreed_at: null };
const OVERVIEW = { year: '2026', next_year: '2027', reviews: [SENT], can_agree: true, can_approve: true, can_set_rules: true, requests: 1 };
const RULES = { average: 60, outcomes: 70, compulsory: 40, projects: 100, assessments: 100, subject_ids: null, version: 0, can_change: true, subjects: [{ subject_id: 1, name: 'English', core: true }, { subject_id: 2, name: 'Mathematics', core: true }, { subject_id: 3, name: 'Art', core: false }] };
const MARK = { id: 2, name: 'Mark Okot', band: 'Developing', average: 46, outcomes: { met: 1, of: 2 }, compulsory: [], below: [], critical: [], projects: { met: 0, of: 0 }, assessments: { met: 0, of: 0 }, suggested: 'repeat', recommended: 'promote_support', reason: 'He was ill in term 2.' };
const REVIEW = { class_id: 5, class: 'S2 East', level: 'S2', next: 'S3', status: 'sent', targets: RULES, learners: [MARK] };
const REQUEST = { id: 8, reason: 'The Physics paper.', asked_at: '2026-12-05T09:00:00Z', answer: '', answered_at: null, learner: 'Liam Okello', class: 'S2', decided: 'repeat', asked_by: 'Paula' };

const answers = (over: Record<string, unknown> = {}) => {
  const all: Record<string, unknown> = { [`${BASE}/`]: OVERVIEW, [`${BASE}/rules/{level}/`]: RULES, [`${BASE}/classes/{class}/`]: REVIEW, [`${BASE}/review-requests/`]: { requests: [REQUEST] }, ...over };
  mockGet.mockImplementation(async (path: string) => ({ data: all[path] }));
};
const open = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })}>
      <PromotionDoors school={1} s={academicStructure} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  answers();
  mockAsked = {};
  mockSetParams.mockReset();
  mockPut.mockReset().mockResolvedValue({ data: {} });
  mockPost.mockReset().mockResolvedValue({ data: REVIEW });
});

it('shows nobody a button for a step that isn’t theirs', async () => {
  answers({ [`${BASE}/`]: { ...OVERVIEW, can_agree: false, can_set_rules: false, requests: 0 } });
  await open();
  await waitFor(() => expect(mockGet).toHaveBeenCalled());
  expect(screen.queryAllByRole('button')).toHaveLength(0);
});

it('saves a class’s own targets and compulsory subjects, and refuses what isn’t a percentage', async () => {
  await open();
  await fireEvent.press(await screen.findByText('Promotion rules'));
  const average = await screen.findByLabelText('Year’s average, percent');
  expect(screen.getByText(/They are not NCDC or Ministry rules/)).toBeTruthy();
  const save = () => fireEvent.press(screen.getByText(/^Save rules/));
  await fireEvent.changeText(average, '160');
  await save();
  expect(screen.getByText('Year’s average is a whole percentage from 0 to 100.')).toBeTruthy();
  expect(mockPut).not.toHaveBeenCalled();
  await fireEvent.changeText(average, '55%');
  await fireEvent.press(screen.getByText('2 chosen'));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Art' }));
  await save();
  await waitFor(() => expect(mockPut).toHaveBeenCalled());
  expect(mockPut.mock.calls[0][1].body).toEqual({ average: 55, outcomes: 70, compulsory: 40, projects: 100, assessments: 100, subject_ids: [1, 2, 3] });
});

it('sets the school’s own days for showing a skill again, each after the one before', async () => {
  answers({ [LATER]: { version: 0, days: [2, 7, 21, 45], end_of_term: true, can_change: true } });
  mockPut.mockResolvedValue({ data: { version: 1, days: [3, 7, 21], end_of_term: false, can_change: true } });
  await open();
  await fireEvent.press(await screen.findByText('Later checks'));
  const first = await screen.findByLabelText('First check after, days');
  expect(screen.queryByText('Use Maple’s days')).toBeNull();
  await fireEvent.changeText(first, '9');
  await fireEvent.press(screen.getByText('Save'));
  expect(screen.getByText('The second check has to come after the one before it.')).toBeTruthy();
  expect(mockPut).not.toHaveBeenCalled();
  await fireEvent.changeText(first, '3');
  await fireEvent.press(screen.getByText('Remove the last one'));
  await fireEvent.press(screen.getByRole('checkbox', { name: /end of term/ }));
  expect(screen.getByText('Use Maple’s days')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(mockPut).toHaveBeenCalled());
  expect(mockPut.mock.calls[0]).toEqual([LATER, { params: { path: { school: 1 } }, body: { days: [3, 7, 21], end_of_term: false } }]);
});

test('a later check is a number of days, up to a year', () => {
  expect(daysTyped(['2', '7'])).toEqual({ days: [2, 7] });
  expect(daysTyped(['2', ''])).toEqual({ problem: 'Second check: type a number of days from 1 to 365.' });
  expect(daysTyped(['366'])).toEqual({ problem: 'First check: type a number of days from 1 to 365.' });
});

it('agrees a class’s recommendations, or sends them back only with a reason', async () => {
  await open();
  await fireEvent.press(await screen.findByText('Check class recommendations (1)'));
  expect(await screen.findByText('Maple suggests: Repeat recommended.')).toBeTruthy();
  expect(screen.getByText('Class teacher’s reason: He was ill in term 2.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Send back'));
  expect(screen.getByText('Say what the class teacher should look at again.')).toBeTruthy();
  expect(mockPost).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Agree, send to Headteacher'));
  await waitFor(() => expect(mockPost).toHaveBeenCalled());
  expect(mockPost.mock.calls[0][1].body).toEqual({ step: 'agree', note: '' });
});

it('answers a parent who asked for a review', async () => {
  await open();
  await fireEvent.press(await screen.findByText('Parents asking for a review (1)'));
  expect(await screen.findByText('Repeat Senior 2 · Paula asked on 5 Dec 2026')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Your answer to Paula'), 'We checked it again.');
  await fireEvent.press(screen.getByText('Send answer'));
  await waitFor(() => expect(mockPut).toHaveBeenCalled());
  expect(mockPut.mock.calls[0][1]).toEqual({ params: { path: { school: 1, request: 8 } }, body: { answer: 'We checked it again.' } });
});

it('opens the step a notice sent the person here for, and closing it clears it from the address', async () => {
  mockAsked = { check: 'classes' };
  await open();
  expect(await screen.findByText('Maple suggests: Repeat recommended.')).toBeTruthy();
  await fireEvent.press(screen.getAllByLabelText('Close')[0]);
  expect(mockSetParams).toHaveBeenCalledWith({ check: undefined });
});

it('opens parents’ requests from their notice', async () => {
  mockAsked = { check: 'parents' };
  await open();
  expect(await screen.findByLabelText('Your answer to Paula')).toBeTruthy();
});

it('opens nothing from an old notice once the step is done', async () => {
  mockAsked = { check: 'classes' };
  answers({ [`${BASE}/`]: { ...OVERVIEW, reviews: [{ ...SENT, status: 'agreed' }] } });
  await open();
  expect(await screen.findByText('Promotion rules')).toBeTruthy();
  expect(screen.queryByText('Agree, send to Headteacher')).toBeNull();
});

test('a percentage is a whole number from 0 to 100', () => {
  expect([percentTyped('60'), percentTyped(' 60% '), percentTyped('0'), percentTyped('101'), percentTyped('6.5'), percentTyped('')]).toEqual([60, 60, 0, null, null, null]);
});
