/**
 * Tutoring is part of the live lessons (Edwin, 21 Dec 2026): a session a teacher scheduled is enrolled in from the
 * learner's Live Classes page and paid by mobile money, and an unpaid place says so instead of offering a room.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { liveHub } from '@/mock/live-hub';

import { WeekRow } from './HubCards';
import { EnrolSheet } from './PaySheets';
import { ScheduleRow } from './HubSchedule';
import { type Hub, type HubOps, type Session, useLiveHub } from './useLiveHub';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ premium: true }) }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const sample = liveHub as unknown as Hub;
const clinic: Session = {
  id: 'offer-1', day: '2099-10-22', start: '16:00', end: '17:00', kind: 'tutor', title: 'Fractions clinic', short: 'Fractions clinic',
  teacher: 'Ms. Achieng', context: 'Group tutoring • 3 seats left', icon: 'math',
  offer: { tutor: 9, mode: 'group', startsAt: '2099-10-22T13:00:00Z', priceUGX: 15000, minutes: 60, subject: 'Mathematics', photo: 1, recommended: true },
};
const hub: Hub = { ...sample, thisWeek: [clinic], offers: [clinic] };
const noOps = { join: jest.fn(), watch: jest.fn(), joinCamp: jest.fn(), remind: jest.fn(), add: jest.fn(), book: jest.fn(), enrol: jest.fn() } as unknown as HubOps;

function Page({ ops, x }: { ops: HubOps; x?: Session }) {
  const s = useLiveHub(hub, ops);
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      {x ? <ScheduleRow hub={hub} x={x} s={s} /> : <WeekRow hub={hub} x={clinic} s={s} />}
      <EnrolSheet s={s} />
    </SafeAreaProvider>
  );
}

test('a learner enrols in the session and pays by mobile money', async () => {
  const enrol = jest.fn().mockResolvedValue(true);
  await render(<Page ops={{ ...noOps, enrol }} />);
  expect(screen.getByText(/UGX 15,000/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Enrol in Fractions clinic, UGX 15,000' }));

  expect(screen.getByText('Enrol in Fractions clinic')).toBeTruthy();
  const confirm = screen.getByRole('button', { name: /Confirm and pay UGX 15,000/ });
  expect(confirm).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Mobile Money number that pays'), '+256772000111');
  await act(async () => fireEvent.press(confirm));

  expect(enrol).toHaveBeenCalledWith(clinic, { method: 'mtn_momo', phone: '+256772000111' });
  expect(screen.queryByText('Enrol in Fractions clinic')).toBeNull();
});

test('a place the teacher gave them opens its payment, not a room', async () => {
  const place: Session = { ...clinic, id: 'tutoring-12', offer: undefined, payment: { booking: 12, state: 'due' }, context: 'Pay to confirm' };
  await render(<Page ops={noOps} x={place} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Pay Now' }));
  expect(router.push).toHaveBeenCalledWith('/checkout?booking=12');
});

test('a payment being approved can’t be started again', async () => {
  const place: Session = { ...clinic, id: 'tutoring-12', offer: undefined, payment: { booking: 12, state: 'waiting' }, context: 'Approve' };
  await render(<Page ops={noOps} x={place} />);
  expect(screen.getByRole('button', { name: 'Payment Waiting' })).toBeDisabled();
});

test('a link to another tab moves a page that is already open', async () => {
  const Tab = ({ start }: { start: 'all' | 'tutor' }) => <Text>{useLiveHub(hub, noOps, start).tab}</Text>;
  const view = await render(<Tab start="all" />);
  expect(screen.getByText('all')).toBeTruthy();
  await view.rerender(<Tab start="tutor" />);
  expect(screen.getByText('tutor')).toBeTruthy();
});
