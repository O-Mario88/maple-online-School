/**
 * A Homework Rescue is paid there and then by mobile money (audit P10, Edwin's decision of 10 Dec 2026):
 * the booking sheet asks for MTN or Airtel and the number that pays, never a wallet, and books with them.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { liveHub } from '@/mock/live-hub';

import { BookingSheet } from './PaySheets';
import { type Hub, type HubOps, useLiveHub } from './useLiveHub';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ premium: true }) }));

const hub = liveHub as unknown as Hub;

function Sheet({ ops }: { ops: HubOps }) {
  const s = useLiveHub(hub, ops);
  const { setBooking } = s;
  useEffect(() => setBooking(hub.tutors[0]), [setBooking]);
  return <BookingSheet hub={hub} s={s} />;
}

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

test('the booking sheet pays by mobile money from the number given, not from a wallet', async () => {
  const book = jest.fn().mockResolvedValue(true);
  const ops = { join: jest.fn(), watch: jest.fn(), joinCamp: jest.fn(), remind: jest.fn(), add: jest.fn(), book, enrol: jest.fn() } as HubOps;
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <Sheet ops={ops} />
    </SafeAreaProvider>,
  );

  expect(screen.queryByText(/Maple Wallet/)).toBeNull();
  const confirm = screen.getByRole('button', { name: /Confirm and pay/ });
  expect(confirm).toBeDisabled();

  await fireEvent.press(screen.getByRole('radio', { name: 'Airtel Money' }));
  await fireEvent.changeText(screen.getByLabelText('Mobile Money number that pays'), '+256701000111');
  await act(async () => fireEvent.press(confirm));

  expect(book).toHaveBeenCalledWith(hub.tutors[0], { method: 'airtel_money', phone: '+256701000111' });
});
