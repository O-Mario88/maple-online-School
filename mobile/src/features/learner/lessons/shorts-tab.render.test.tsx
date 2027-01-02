/**
 * Maple Shorts, a tab of Video Lessons, as on YouTube Shorts (Edwin, 2 Jan 2027): one Short fills the page and plays by
 * itself, the next comes with a swipe or an arrow, and only the one on screen plays. One without a video says so, one
 * the learner's plan doesn't open shows the plans, and its subject opens the learner's own page of it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import { KeptTabs } from './kept';
import { LiveShorts, SampleShorts } from './ShortsTab';

const mockPush = jest.fn();
const mockPlay = jest.fn();
const mockPause = jest.fn();
const mockLike = jest.fn();
const mockSave = jest.fn();
const mockUrls: string[] = [];
const mockPlayers: Record<string, unknown>[] = [];
let mockLock: { reason: string } | null = null;
const SHORTS = [
  { id: 'a', title: 'Completing the square', subject: 'Mathematics', teacher: 'Mr. Daniel', seconds: 74, likes: 1820, liked: false, saved: false, board: 'x² + 6x + 9', video_url: '/media/a.mp4', locked: false },
  { id: 'b', title: 'The mole', subject: 'Chemistry', teacher: 'Dr. Ruth', seconds: 60, likes: 1, liked: true, saved: true, board: '', video_url: null, locked: false },
  { id: 'c', title: 'Density', subject: 'Physics', teacher: 'Mr. Isaac', seconds: 50, likes: 0, liked: false, saved: false, board: '', video_url: '/media/c.mp4', locked: false },
];

jest.mock('expo-router/head', () => () => null);
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), setParams: jest.fn() }, useIsFocused: () => true, usePathname: () => '/learn/lessons' }));
jest.mock('expo', () => ({ ...jest.requireActual('expo'), useEventListener: jest.fn() }));
jest.mock('expo-video', () => ({
  VideoView: () => null,
  useVideoPlayer: (url: string, setup: (p: Record<string, unknown>) => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const [player] = require('react').useState(() => {
      const made: Record<string, unknown> = { play: mockPlay, pause: mockPause, currentTime: 0, duration: 60 };
      setup(made);
      mockUrls.push(url);
      mockPlayers.push(made);
      return made;
    });
    return player;
  },
}));
let mockInFront = true;
jest.mock('@/lib/media/in-front', () => ({ useInFront: () => mockInFront }));
jest.mock('@/lib/portal-context', () => ({ useOptionalPortal: () => 'learner' }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ lockFor: () => mockLock }) }));
jest.mock('@/features/learner/records-api', () => ({
  useLearnerShorts: () => ({ data: { shorts: SHORTS }, isPending: false, isError: false, isSuccess: true }),
  useSaveLearnerShort: () => ({ mutate: (...a: unknown[]) => mockSave(...a) }),
  useLikeLearnerShort: () => ({ mutate: (...a: unknown[]) => mockLike(...a) }),
}));
jest.mock('@/features/learner/subjects/subjects-api', () => ({ useSubjectLibrary: () => ({ data: { subjects: [{ name: 'Mathematics', key: 'class-112' }] } }) }));

const ROOM = { wide: { width: 1000, height: 700 }, phone: { width: 390, height: 640 } };
const inApp = (page: React.ReactElement, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <ShellContext.Provider value={{ inShell: true, wide }}>
      <KeptTabs>{page}</KeptTabs>
    </ShellContext.Provider>
  </SafeAreaProvider>
);
/** Draws the tab and gives the feed its room, as the page does once it is laid out. */
async function draw(page: React.ReactElement, wide = true) {
  const view = await render(inApp(page, wide));
  await layOut(wide);
  return view;
}
const layOut = (wide = true) => fireEvent(screen.getByTestId('shorts-feed'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...(wide ? ROOM.wide : ROOM.phone) } } });
/** The list tells which Short is on screen now, as after a swipe. */
const swipeTo = (index: number) => fireEvent(screen.getByTestId('shorts-list'), 'viewableItemsChanged', { viewableItems: [{ index, item: SHORTS[index] }] });

beforeEach(() => {
  jest.clearAllMocks();
  mockUrls.length = 0;
  mockPlayers.length = 0;
  mockLock = null;
  mockInFront = true;
});

describe('Maple Shorts', () => {
  it('plays the first by itself, again and again, with nothing to press first', async () => {
    await draw(<LiveShorts />);
    expect(mockUrls).toHaveLength(1);
    expect(mockUrls[0]).toMatch(/\/media\/a\.mp4$/);
    expect(mockPlay).toHaveBeenCalled();
    expect(mockPlayers[0].loop).toBe(true);
    expect(screen.queryByLabelText('Close')).toBeNull();
  });

  it('is a tall frame, never a wide one, on a laptop and on a phone', async () => {
    const frame = () => StyleSheet.flatten(screen.getByTestId('short-a').props.style);
    await draw(<LiveShorts />);
    expect(frame()).toMatchObject({ height: 676, width: 380 });
    await screen.unmount();
    await draw(<LiveShorts />, false);
    expect(frame()).toMatchObject({ height: 640, width: 390 });
  });

  it('plays the next when it is swiped to, and only that one', async () => {
    await draw(<LiveShorts />);
    await swipeTo(2);
    expect(mockUrls[1]).toMatch(/\/media\/c\.mp4$/);
    // The first was let go: its player stopped.
    expect(mockPause).toHaveBeenCalled();
  });

  it('moves with the arrow buttons, which stop at both ends', async () => {
    await draw(<LiveShorts />);
    expect(screen.getByLabelText('Previous Short')).toBeDisabled();
    expect(screen.getByLabelText('Next Short')).toBeEnabled();
    await swipeTo(2);
    expect(screen.getByLabelText('Next Short')).toBeDisabled();
  });

  it('says when a Short has no video yet', async () => {
    await draw(<LiveShorts asked="b" />);
    expect(screen.getByText(/no video to play yet/)).toBeTruthy();
    expect(mockUrls).toEqual([]);
  });

  it('likes, saves once, and turns the sound off', async () => {
    await draw(<LiveShorts />);
    expect(screen.getByText('1.8K')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Like Completing the square'));
    expect(mockLike.mock.calls[0][0]).toEqual({ slug: 'a', liked: true });
    await fireEvent.press(screen.getByLabelText('Save to flashcards'));
    expect(mockSave.mock.calls.map((c) => c[0])).toEqual(['a']);
    await fireEvent.press(screen.getByLabelText('Saved to your flashcards'));
    expect(mockSave).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByLabelText('Turn the sound off'));
    expect(mockPlayers[0].muted).toBe(true);
  });

  it('shows the plans where the learner has none, and plays nothing', async () => {
    mockLock = { reason: 'pay' };
    await draw(<LiveShorts />);
    await fireEvent.press(screen.getByText('See plans'));
    expect(mockPush).toHaveBeenCalledWith('/learn/shorts?short=a');
    expect(mockUrls).toEqual([]);
  });

  it('narrows by subject and words, and clears both', async () => {
    await draw(<LiveShorts />);
    await fireEvent.press(screen.getByText('Chemistry', { exact: true }));
    await layOut();
    expect(screen.queryByTestId('short-a')).toBeNull();
    expect(screen.getByTestId('short-b')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Search shorts'), 'square');
    expect(screen.getByText('No Shorts match.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Clear filters'));
    await layOut();
    expect(screen.getByTestId('short-a')).toBeTruthy();
  });

  it('on a phone opens the search and subjects from one button', async () => {
    await draw(<LiveShorts />, false);
    expect(screen.queryByLabelText('Search shorts')).toBeNull();
    expect(screen.queryByLabelText('Next Short')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Search and subjects'));
    expect(screen.getByLabelText('Search shorts')).toBeTruthy();
    expect(screen.getByText('Show 3 Shorts')).toBeTruthy();
  });

  it('opens the learner’s own page of its subject, or all their subjects', async () => {
    await draw(<LiveShorts />);
    await fireEvent.press(screen.getByLabelText('Full subject: Mathematics'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/learn/subjects/[key]', params: { key: 'class-112' } });
    await swipeTo(1);
    await fireEvent.press(screen.getByLabelText('Full subject: Chemistry'));
    expect(mockPush).toHaveBeenLastCalledWith('/learn/subjects');
  });

  it('does not call the sample’s clips NCDC', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    await draw(<SampleShorts items={require('@/mock').mock.learner.shorts} />);
    expect(screen.getAllByText(/Completing the square/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/NCDC/)).toBeNull();
  });
});
