/**
 * Rosters on a real build: a school's leaders make a learner a sign-in badge (its code and 4-digit PIN are shown once,
 * to write on the badge) and take one away.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { SchoolMember } from '@/lib/school/types';

import { BadgesCard } from './BadgesCard';

const mockIssue = jest.fn();
const mockRevoke = jest.fn();
const mockToast = jest.fn();

jest.mock('@/features/auth/quick/quick-api', () => ({
  useIssueBadge: () => ({ submit: mockIssue, busy: false, error: null }),
  useRevokeBadge: () => ({ submit: mockRevoke, busy: false, error: null }),
}));
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

const learner = (id: number, name: string, status = 'active') => ({ id, user: 100 + id, full_name: name, email: `${id}@school.test`, role: 'student', status }) as unknown as SchoolMember;
const learners = [learner(1, 'Amani Okello'), learner(2, 'Grace Nakato'), learner(3, 'Invited Pupil', 'pending')];

beforeEach(() => {
  mockIssue.mockReset().mockResolvedValue({ status: 'done', value: { badge: 'ABCDEFGHJK23', pin: '0472' } });
  mockRevoke.mockReset().mockResolvedValue({ status: 'done', value: undefined });
  mockToast.mockReset();
});

it('makes a learner a badge and shows its code and PIN once', async () => {
  await render(<BadgesCard school={7} learners={learners} />);
  expect(screen.queryByText('Invited Pupil')).toBeNull();
  await fireEvent.press(screen.getAllByRole('button', { name: 'Make a badge' })[0]);
  expect(mockIssue).toHaveBeenCalledWith({ school: 7, learner: 101 });
  expect(await screen.findByText('ABCD EFGH JK23')).toBeTruthy();
  expect(screen.getByText('0472')).toBeTruthy();
  expect(screen.getByText(/Maple shows them only now/)).toBeTruthy();
});

it('takes a badge away', async () => {
  await render(<BadgesCard school={7} learners={learners} />);
  await fireEvent.press(screen.getAllByRole('button', { name: 'Take badge away' })[1]);
  expect(mockRevoke).toHaveBeenCalledWith({ school: 7, learner: 102 });
  expect(mockToast).toHaveBeenCalledWith('Grace Nakato’s badge no longer signs them in.');
});

it('says why a badge could not be taken away', async () => {
  mockRevoke.mockResolvedValue({ status: 'failed', error: new Error('This learner has no badge in use.') });
  await render(<BadgesCard school={7} learners={learners} />);
  await fireEvent.press(screen.getAllByRole('button', { name: 'Take badge away' })[0]);
  expect(mockToast).toHaveBeenCalledWith('This learner has no badge in use.');
});
