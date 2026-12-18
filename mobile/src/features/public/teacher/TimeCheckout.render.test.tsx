import { fireEvent, render, screen } from '@testing-library/react-native';

import { teacherStorefront } from '@/mock/public';

import { InvitedCheckoutView, TimeCheckoutView } from './TimeCheckout';
import type { TeacherPage } from './types';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const at = '2026-12-21T07:00:00Z';
const page = {
  ...(teacherStorefront as unknown as TeacherPage),
  booking: {
    tutor: 7,
    modes: [
      { key: 'one', label: '1:1 Tutoring', title: '1:1 Online Tutoring', priceUGX: 25000, minutes: 50 },
      { key: 'group', label: 'Group Class', title: 'Small Group Class (up to 6)', priceUGX: 12000, minutes: 60 },
    ],
    days: [{ key: '2026-12-21', day: 'Mon', date: 'Dec 21', slots: [], groupSlots: ['10:00 AM'], startsAt: { '10:00 AM': at } }],
    available: true,
  },
} as TeacherPage;

describe('checking out a time booked on a teacher’s page', () => {
  it('shows the session, its time and price, and pays by the chosen method', async () => {
    const onPay = jest.fn().mockResolvedValue({ status: 'awaiting_payment', price_minor: 12000 });
    await render(<TimeCheckoutView t={page} mode="group" at={at} onPay={onPay} />);
    expect(screen.getByText('Small Group Class (up to 6)')).toBeTruthy();
    expect(screen.getByText(`${page.name} · Mon Dec 21, 10:00 AM`)).toBeTruthy();
    expect(screen.queryByText(/Use wallet balance/)).toBeNull();

    await fireEvent.press(screen.getByText('Airtel Money'));
    await fireEvent.changeText(screen.getByPlaceholderText('07XX XXX XXX'), '0752 000 111');
    await fireEvent.press(screen.getByText('Pay UGX 12,000'));
    expect(onPay).toHaveBeenCalledWith({ tutor: 7, mode: 'group', at, method: 'airtel_money', phone: '0752000111' });
    expect(await screen.findByText('Approve the payment on your phone')).toBeTruthy();
  });

  it('charges a session’s own price for a time in the teacher’s session', async () => {
    const days = [{ ...page.booking.days![0], sessions: { '10:00 AM': { title: 'Fractions clinic', priceUGX: 15000, minutes: 45 } } }];
    await render(<TimeCheckoutView t={{ ...page, booking: { ...page.booking, days } }} mode="group" at={at} onPay={jest.fn()} />);
    expect(screen.getByText('Fractions clinic')).toBeTruthy();
    expect(screen.getByText('45 minutes')).toBeTruthy();
    expect(screen.getByText('Pay UGX 15,000')).toBeTruthy();
  });

  it('says so when the time is no longer offered', async () => {
    await render(<TimeCheckoutView t={page} mode="one" at={at} onPay={jest.fn()} />);
    expect(screen.getByText('That time isn’t open any more')).toBeTruthy();
    expect(screen.queryByText(/^Pay /)).toBeNull();
  });
});

describe('paying for a tutoring session a teacher added the learner to', () => {
  const invite = {
    id: 9,
    tutor_name: 'Sarah Kimani',
    subject: 'Fractions clinic',
    starts_at: '2026-12-21T13:00:00Z',
    minutes: 60,
    price_minor: 15000,
    status: 'invited',
  };

  it('shows the session, its time and price, and pays for the place', async () => {
    const onPay = jest.fn().mockResolvedValue({ status: 'awaiting_payment' });
    await render(<InvitedCheckoutView b={invite} onPay={onPay} />);
    expect(screen.getByText('Fractions clinic')).toBeTruthy();
    expect(screen.getByText('Sarah Kimani · Mon Dec 21, 4:00 PM')).toBeTruthy();

    await fireEvent.changeText(screen.getByPlaceholderText('07XX XXX XXX'), '0772 000 111');
    await fireEvent.press(screen.getByText('Pay UGX 15,000'));
    expect(onPay).toHaveBeenCalledWith({ method: 'mtn_momo', phone: '0772000111' });
    expect(await screen.findByText('Approve the payment on your phone')).toBeTruthy();
  });

  it('says so once the place is booked, or when the invitation has gone', async () => {
    await render(<InvitedCheckoutView b={{ ...invite, status: 'booked' }} onPay={jest.fn()} />);
    expect(screen.getByText('You’re booked')).toBeTruthy();
    expect(screen.queryByText(/^Pay /)).toBeNull();

    await render(<InvitedCheckoutView b={null} onPay={jest.fn()} />);
    expect(screen.getByText('This invitation isn’t open any more')).toBeTruthy();
  });
});
