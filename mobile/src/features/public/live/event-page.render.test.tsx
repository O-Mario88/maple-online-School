/**
 * A real build of /event draws the approved event page for the next live event Maple has published, books a seat
 * the way its live class page does, says plainly when none is open, and offers to try again when it can't tell.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import EventScreen from '@/app/event';

import type { NextEventPageState } from './event';

let mockState: NextEventPageState = { status: 'loading' };
const mockBook = jest.fn();

jest.mock('./event', () => ({ ...jest.requireActual('./event'), useNextEventPage: () => mockState }));
jest.mock('./live-register', () => ({ useRegister: () => mockBook }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/event',
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const event = {
  title: 'UCE Biology revision bootcamp',
  teacher: 'Ms. Grace Atim',
  when: 'Saturday 7 Nov · 10:00–13:00 EAT',
  seats: 150,
  seatsLeft: 38,
  priceUGX: 35000,
  syllabus: ['Genetics in 40 minutes'],
};

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <EventScreen />
    </SafeAreaProvider>,
  );

describe('the live event page on a real build', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the next live event as the approved page draws it, and books a seat', async () => {
    mockState = { status: 'ready', event, page: {} as never };
    await draw();
    expect(screen.getByText('UCE Biology revision bootcamp')).toBeTruthy();
    expect(screen.getByText('Ms. Grace Atim · Saturday 7 Nov · 10:00–13:00 EAT')).toBeTruthy();
    expect(screen.getByText('112 of 150 booked')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Book for/ }));
    expect(mockBook).toHaveBeenCalled();
  });

  it('says so when no live event is open', async () => {
    mockState = { status: 'none' };
    await draw();
    expect(screen.getByText('No live event is open right now')).toBeTruthy();
  });

  it('offers to try again when the next event doesn’t load', async () => {
    mockState = { status: 'failed', retry: jest.fn() };
    await draw();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
