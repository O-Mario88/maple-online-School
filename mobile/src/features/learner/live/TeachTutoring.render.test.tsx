/** Tutoring is part of a teacher's lessons (Edwin, 21 Dec 2026): Teach live is where a parent's request gets its time. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { ApiBooking } from '@/lib/tutoring/from-api';

import { TeachTutoring } from './TeachTutoring';

const mockAnswer = jest.fn();
let mockBookings: ApiBooking[] = [];

jest.mock('@/lib/auth/auth-context', () => ({ useMe: () => ({ data: { id: 2, role: 'teacher' } }) }));
jest.mock('@/lib/tutoring/queries', () => ({
  useRescueBookings: () => ({ data: mockBookings, isPending: false, error: null }),
  useAnswerRequest: () => ({ mutateAsync: mockAnswer }),
}));

const request: ApiBooking = {
  id: 7, learner: 5, learner_name: 'Daniel O.', tutor: 2, tutor_name: 'Sarah N.', subject: 'Mathematics', starts_at: null, ends_at: null,
  minutes: 50, price_minor: 25000, currency: 'UGX', status: 'requested', kind: 'request', meeting_link: '', payer: 8,
};

beforeEach(() => {
  mockAnswer.mockReset().mockResolvedValue({});
  mockBookings = [request];
});

test('the teacher sets the day and time of a request', async () => {
  await render(<TeachTutoring />);
  expect(screen.getByText('Tutoring Requests')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Set the time' }));
  expect(screen.getByText('Write the date as YYYY-MM-DD.')).toBeTruthy();
  expect(mockAnswer).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Date (YYYY-MM-DD)'), '2099-01-05');
  await fireEvent.changeText(screen.getByLabelText('Time (HH:MM)'), '16:00');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Set the time' })));
  expect(mockAnswer).toHaveBeenCalledWith({ id: 7, startsAt: new Date(2099, 0, 5, 16, 0).toISOString() });
});

test('declining asks first, because it refunds the parent', async () => {
  await render(<TeachTutoring />);
  await fireEvent.press(screen.getByRole('button', { name: 'Decline' }));
  expect(mockAnswer).not.toHaveBeenCalled();
  expect(screen.getByText('Declining returns UGX 25,000 to whoever paid.')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Decline and refund' })));
  expect(mockAnswer).toHaveBeenCalledWith({ id: 7 });
});

test('says why a time could not be saved', async () => {
  mockAnswer.mockRejectedValue(new Error('That time clashes with something in your calendar. Pick a free slot.'));
  await render(<TeachTutoring />);
  await fireEvent.changeText(screen.getByLabelText('Date (YYYY-MM-DD)'), '2099-01-05');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Set the time' })));
  expect(screen.getByText('That time clashes with something in your calendar. Pick a free slot.')).toBeTruthy();
});

test('shows nothing to a teacher with no tutoring', async () => {
  mockBookings = [];
  await render(<TeachTutoring />);
  expect(screen.queryByText(/Tutoring/)).toBeNull();
});
