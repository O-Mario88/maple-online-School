/**
 * A real build of /event opens the next live event Maple has published on its own live class page,
 * says plainly when none is open, and offers to try again when it can't tell.
 */
import { render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import EventScreen from '@/app/event';

import type { NextEventState } from './live-api';

let mockState: NextEventState = { status: 'loading' };

jest.mock('./live-api', () => ({ ...jest.requireActual('./live-api'), useNextLiveEvent: () => mockState }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/event',
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <EventScreen />
    </SafeAreaProvider>,
  );

describe('the live event page on a real build', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens the next live event on its live class page', async () => {
    mockState = { status: 'ready', slug: 'uce-biology-revision' };
    await draw();
    expect(router.replace).toHaveBeenCalledWith('/live/uce-biology-revision');
  });

  it('says so when no live event is open', async () => {
    mockState = { status: 'none' };
    await draw();
    expect(screen.getByText('No live event is open right now')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('offers to try again when the next event doesn’t load', async () => {
    mockState = { status: 'failed', retry: jest.fn() };
    await draw();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
