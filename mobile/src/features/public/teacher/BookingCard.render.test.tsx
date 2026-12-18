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
    await render(<BookingCard t={page} />);
    expect(screen.getByText('Book tutoring')).toBeTruthy();
    expect(screen.getByText('December 2026')).toBeTruthy();
    expect(screen.getByText('East Africa Time')).toBeTruthy();
    expect(screen.getByText('Pay with mobile money')).toBeTruthy();
    expect(screen.queryByText('10:00 AM')).toBeNull();
    expect(screen.getByRole('radio', { name: '11:00 AM', selected: true })).toBeTruthy();

    await fireEvent.press(screen.getByText('Group Class'));
    await fireEvent.press(screen.getByText('10:00 AM'));
    await fireEvent.press(screen.getByText('Continue to booking'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/checkout', params: { teacher: page.handle, mode: 'group', at: at(10) } });
  });

  it('shows a session’s own title and price when its time is picked', async () => {
    const days = [{ ...page.booking.days![0], sessions: { '10:00 AM': { title: 'Fractions clinic', priceUGX: 15000, minutes: 60 } } }];
    await render(<BookingCard t={{ ...page, booking: { ...page.booking, days } }} />);
    await fireEvent.press(screen.getByText('Group Class'));
    expect(screen.getByText('Small Group Class (up to 6)')).toBeTruthy();
    await fireEvent.press(screen.getByText('10:00 AM'));
    expect(screen.getByText('Fractions clinic')).toBeTruthy();
    expect(screen.getByText('UGX 15,000')).toBeTruthy();
    expect(screen.getByText('60 minutes')).toBeTruthy();
  });

  it('pages through the days five at a time with the arrows', async () => {
    const days = ['19', '20', '21', '22', '23', '24', '25'].map((d) => ({ key: `2026-12-${d}`, day: 'Day', date: `Dec ${d}`, slots: ['3:00 PM'] }));
    await render(<BookingCard t={{ ...page, booking: { ...page.booking, days } }} />);
    expect(screen.getByLabelText('Day Dec 23')).toBeTruthy();
    expect(screen.queryByLabelText('Day Dec 24')).toBeNull();
    expect(screen.getByLabelText('Earlier days').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByLabelText('Later days'));
    expect(screen.getByLabelText('Day Dec 25')).toBeTruthy();
    expect(screen.queryByLabelText('Day Dec 19')).toBeNull();
  });

  it('keeps the design build’s sample checkout where the times have no instants', async () => {
    await render(<BookingCard t={teacherStorefront as unknown as TeacherPage} />);
    await fireEvent.press(screen.getByText('Continue to booking'));
    expect(mockPush).toHaveBeenCalledWith('/checkout');
  });
});
