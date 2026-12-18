import { fireEvent, render, screen } from '@testing-library/react-native';

import { teacherStorefront } from '@/mock/public';

import { BookingCard } from './BookingCard';
import type { TeacherPage } from './types';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));

const at = (h: number) => `2026-12-21T${String(h - 3).padStart(2, '0')}:00:00Z`;
const page = {
  ...(teacherStorefront as unknown as TeacherPage),
  booking: {
    modes: [
      { key: 'one', label: '1:1 Tutoring', title: '1:1 Online Tutoring', priceUGX: 25000, minutes: 50 },
      { key: 'group', label: 'Group Class', title: 'Small Group Class (up to 6)', priceUGX: 12000, minutes: 60 },
    ],
    days: [
      { key: '2026-12-21', day: 'Mon', date: 'Dec 21', slots: ['11:00 AM'], groupSlots: ['10:00 AM', '11:00 AM'],
        startsAt: { '10:00 AM': at(10), '11:00 AM': at(11) } },
    ],
    available: true,
  },
} as TeacherPage;

beforeEach(() => mockPush.mockClear());

describe('booking a time on a teacher’s page', () => {
  it('shows the 1:1 times, then the group times, and books the chosen one through checkout', async () => {
    await render(<BookingCard t={page} refParam={undefined} />);
    expect(screen.queryByText('10:00 AM')).toBeNull();
    expect(screen.getByText('Book Mon 11:00 AM')).toBeTruthy();

    await fireEvent.press(screen.getByText('Group Class'));
    await fireEvent.press(screen.getByText('10:00 AM'));
    await fireEvent.press(screen.getByText('Book Mon 10:00 AM'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/checkout', params: { teacher: page.handle, mode: 'group', at: at(10) } });
  });

  it('shows a session’s own title and price when its time is picked', async () => {
    const days = [{ ...page.booking.days![0], sessions: { '10:00 AM': { title: 'Fractions clinic', priceUGX: 15000, minutes: 60 } } }];
    await render(<BookingCard t={{ ...page, booking: { ...page.booking, days } }} refParam={undefined} />);
    await fireEvent.press(screen.getByText('Group Class'));
    expect(screen.getByText('Small Group Class (up to 6)')).toBeTruthy();
    await fireEvent.press(screen.getByText('10:00 AM'));
    expect(screen.getByText('Fractions clinic')).toBeTruthy();
    expect(screen.getByText('UGX 15,000 / 60 minutes')).toBeTruthy();
  });

  it('keeps the design build’s sample checkout where the times have no instants', async () => {
    await render(<BookingCard t={teacherStorefront as unknown as TeacherPage} refParam={undefined} />);
    await fireEvent.press(screen.getByText(/^Book (Mon|Tue|Wed|Thu|Fri) /));
    expect(mockPush).toHaveBeenCalledWith('/checkout');
  });
});
