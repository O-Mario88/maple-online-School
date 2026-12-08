/**
 * A real build's live classroom draws the live session from the API in the classroom's design, offers the
 * way into its video room while it is open, and never shows the sample's people, chat or transcript.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { LiveSession } from '@/lib/lessons/live';

import { LiveClassroom } from './LiveClassroom';

const mockOpen = jest.fn();
let mockSession: { isPending: boolean; isError: boolean; data: LiveSession | null | undefined; refetch: () => void } = {
  isPending: true,
  isError: false,
  data: undefined,
  refetch: jest.fn(),
};

jest.mock('@/lib/lessons/queries', () => ({
  useLiveSession: () => mockSession,
  useOpenLiveRoom: () => ({ busy: false, open: mockOpen }),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false } }));

const HOUR_MS = 3_600_000;
const session = (startOffsetMs: number, over: Partial<LiveSession> = {}): LiveSession => ({
  id: 41,
  meeting_link: '',
  replay_url: null,
  provider: 'google_meet',
  scheduled_start: new Date(Date.now() + startOffsetMs).toISOString(),
  duration_minutes: 60,
  capacity: 40,
  enrolled_count: 23,
  status: 'scheduled',
  artifact_sync_status: 'none',
  lesson: 7,
  title: 'Ratios and rates',
  description: 'Bring your exercise book.',
  hostName: 'Sarah Kimani',
  subject: 'Mathematics',
  ...over,
});
const ready = (data: LiveSession | null) => {
  mockSession = { isPending: false, isError: false, data, refetch: jest.fn() };
};
const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <LiveClassroom id={41} />
    </SafeAreaProvider>,
  );

describe('the live classroom on a real build', () => {
  beforeEach(() => mockOpen.mockClear());

  it('draws the session and joins its room while the class is on', async () => {
    ready(session(-HOUR_MS / 4));
    await draw();
    expect(screen.getByText('Ratios and rates')).toBeTruthy();
    expect(screen.getByText('Mathematics')).toBeTruthy();
    expect(screen.getByText('23 students')).toBeTruthy();
    expect(screen.getByText('LIVE')).toBeTruthy();
    expect(screen.getByText('Bring your exercise book.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Join the class' }));
    expect(mockOpen).toHaveBeenCalledWith(41);
    expect(screen.queryByText(/Daniel Okello|Transcript|Raise Hand/)).toBeNull();
  });

  it('waits, without a LIVE badge, before the room opens', async () => {
    ready(session(3 * HOUR_MS));
    await draw();
    expect(screen.getByText(/^Starts /)).toBeTruthy();
    expect(screen.queryByText('LIVE')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join the class' })).toBeNull();
  });

  it('says so when there is no such class for this person', async () => {
    ready(null);
    await draw();
    expect(screen.getByText('This class isn\'t live')).toBeTruthy();
  });

  it('offers to try again when the class doesn’t load', async () => {
    mockSession = { isPending: false, isError: true, data: undefined, refetch: jest.fn() };
    await draw();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockSession.refetch).toHaveBeenCalled();
  });
});
