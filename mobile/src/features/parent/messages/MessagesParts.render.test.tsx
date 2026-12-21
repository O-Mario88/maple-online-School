import { fireEvent, render, screen } from '@testing-library/react-native';

import type { BookingConfig, MeetingItem } from '@/features/portal/portalTypes';

import { BookingCard, MeetingsCard, rescheduleSlots } from './MessagesParts';

const week = (range: string, date: string, year: number) => ({
  range,
  days: ['Mon', 'Tue', 'Wed'].map((dow, i) => ({ dow, date: `${Number(date.split(' ')[0]) + i} ${date.split(' ')[1]}`, year, slots: ['3:00 PM'] })),
});
const weeks = [week('Dec 28 – Jan 1, 2027', '28 Dec', 2026), week('Jan 4 – Jan 8, 2027', '4 Jan', 2027)];
const booking = (teacher: string): BookingConfig => ({
  teacher, types: ['Progress Review'], range: weeks[0].range, days: weeks[0].days, weeks, modes: [{ key: 'video', label: 'Video Call', icon: 'video' }],
});
const meeting = (status: string): MeetingItem =>
  ({ id: 7, teacher: 'Mr. Otim', subject: 'Maple', child: 'Mary Atim', when: 'Tue, 29 Dec 2026 • 3:00 PM', status, avatar: undefined }) as unknown as MeetingItem;

describe('asking a teacher for a meeting', () => {
  it('sends the chosen day with its own year', async () => {
    const onBook = jest.fn();
    await render(<BookingCard b={booking('Mr. Otim')} onBook={onBook} />);
    await fireEvent.press(screen.getByText('Book Meeting'));
    expect(onBook).toHaveBeenLastCalledWith(expect.objectContaining({ teacher: 'Mr. Otim', when: 'Tue, 29 Dec 2026 • 3:00 PM' }));
    await fireEvent.press(screen.getByLabelText('Next week'));
    await fireEvent.press(screen.getByText('Book Meeting'));
    expect(onBook).toHaveBeenLastCalledWith(expect.objectContaining({ when: 'Mon, 4 Jan 2027 • 3:00 PM' }));
  });

  it('waits until the family has a teacher', async () => {
    const onBook = jest.fn();
    await render(<BookingCard b={booking('')} onBook={onBook} />);
    await fireEvent.press(screen.getByText('Book Meeting'));
    expect(onBook).not.toHaveBeenCalled();
    expect(screen.getByText(/teachers appear here/)).toBeTruthy();
    expect(screen.queryByText(/Sarah/)).toBeNull();
  });

  it('says a meeting is only requested until the teacher agrees, and moves it to a real date', async () => {
    const onReschedule = jest.fn();
    await render(<MeetingsCard meetings={[meeting('Requested')]} slots={rescheduleSlots(booking('Mr. Otim'))} onReschedule={onReschedule} />);
    await fireEvent.press(screen.getByText('Join Meeting'));
    expect(screen.getByText(/hasn’t agreed to this time yet/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Reschedule'));
    await fireEvent.press(screen.getByText('Wed, 30 Dec 2026 • 3:00 PM'));
    expect(onReschedule).toHaveBeenCalledWith(7, 'Wed, 30 Dec 2026 • 3:00 PM');
  });
});
