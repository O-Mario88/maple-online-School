/**
 * Maple Shorts, a tab of Video Lessons: Play opens the very Short pressed, one without a video says so, one the
 * learner's plan doesn't open goes to the plans, and its subject opens the learner's own page of it.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { KeptTabs } from './kept';
import { LiveShorts, SampleShorts } from './ShortsTab';

const mockPush = jest.fn();
const mockSetParams = jest.fn();
const mockPlay = jest.fn();
const mockUrls: string[] = [];
let mockLock: { reason: string } | null = null;
const mockShorts = [
  { id: 'a', title: 'Completing the square', subject: 'Mathematics', teacher: 'Mr. Daniel', seconds: 74, likes: 3, saved: false, board: 'x² + 6x + 9', video_url: '/media/a.mp4', locked: false },
  { id: 'b', title: 'The mole', subject: 'Chemistry', teacher: 'Dr. Ruth', seconds: 60, likes: 1, saved: true, board: '', video_url: null, locked: false },
];

jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), setParams: (...a: unknown[]) => mockSetParams(...a) },
  useIsFocused: () => true,
  usePathname: () => '/learn/lessons',
}));
jest.mock('expo', () => ({ ...jest.requireActual('expo'), useEventListener: jest.fn() }));
jest.mock('expo-video', () => ({
  VideoView: () => null,
  useVideoPlayer: (url: string) => {
    mockUrls.push(url);
    return { play: mockPlay, pause: jest.fn(), currentTime: 0 };
  },
}));
let mockInFront = true;
jest.mock('@/lib/media/in-front', () => ({ useInFront: () => mockInFront }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ lockFor: () => mockLock }) }));
jest.mock('@/features/learner/records-api', () => ({
  useLearnerShorts: () => ({ data: { shorts: mockShorts }, isPending: false, isError: false, isSuccess: true }),
  useSaveLearnerShort: () => ({ mutate: jest.fn() }),
}));
jest.mock('@/features/learner/subjects/subjects-api', () => ({ useSubjectLibrary: () => ({ data: { subjects: [{ name: 'Mathematics', key: 'class-112' }] } }) }));

const inApp = (page: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <KeptTabs>{page}</KeptTabs>
  </SafeAreaProvider>
);

describe('Maple Shorts', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockPlay.mockClear();
    mockUrls.length = 0;
    mockLock = null;
    mockInFront = true;
  });

  it('plays the very Short pressed, and gives its length in minutes and seconds', async () => {
    await render(inApp(<LiveShorts />));
    expect(mockUrls).toEqual([]);
    await fireEvent.press(screen.getByLabelText('Play Completing the square, 1:14'));
    expect(mockUrls[0]).toMatch(/\/media\/a\.mp4$/);
    expect(mockPlay).toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Close'));
    expect(screen.queryByLabelText('Close')).toBeNull();
  });

  // Seen on an iPhone: a link opened over a Short left the Short's box on top of the page it opened.
  it('closes the Short when another page comes in front, and does not open it again on the way back', async () => {
    const view = await render(inApp(<LiveShorts asked="a" />));
    expect(screen.getByLabelText('Close')).toBeTruthy();
    mockInFront = false;
    await view.rerender(inApp(<LiveShorts asked="a" />));
    expect(screen.queryByLabelText('Close')).toBeNull();
    mockInFront = true;
    await view.rerender(inApp(<LiveShorts asked="a" />));
    expect(screen.queryByLabelText('Close')).toBeNull();
  });

  it('says when a Short has no video yet', async () => {
    await render(inApp(<LiveShorts />));
    await fireEvent.press(screen.getByLabelText('Play The mole, 1:00'));
    expect(screen.getByText(/no video to play yet/)).toBeTruthy();
    expect(mockUrls).toEqual([]);
  });

  it('opens the Short a link asks for, until it is closed', async () => {
    await render(inApp(<LiveShorts asked="b" />));
    expect(screen.getByText(/no video to play yet/)).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByLabelText('Close')));
    expect(mockSetParams).toHaveBeenCalledWith({ short: undefined });
  });

  it('asks for a plan where the learner has none', async () => {
    mockLock = { reason: 'pay' };
    await render(inApp(<LiveShorts />));
    await fireEvent.press(screen.getByLabelText('Play Completing the square, 1:14'));
    expect(mockPush).toHaveBeenCalledWith('/learn/shorts?short=a');
    expect(mockUrls).toEqual([]);
  });

  it('narrows by subject and words, and clears both', async () => {
    await render(inApp(<LiveShorts />));
    await fireEvent.press(screen.getAllByText('Chemistry')[0]);
    expect(screen.queryByText('Completing the square')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Search shorts'), 'square');
    expect(screen.getByText('No Shorts match.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Clear filters'));
    expect(screen.getByText('Completing the square')).toBeTruthy();
  });

  it('opens the learner’s own page of its subject, or all their subjects', async () => {
    await render(inApp(<LiveShorts />));
    await fireEvent.press(screen.getAllByText('Full subject')[0]);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/learn/subjects/[key]', params: { key: 'class-112' } });
    await fireEvent.press(screen.getAllByText('Full subject')[1]);
    expect(mockPush).toHaveBeenLastCalledWith('/learn/subjects');
  });

  it('does not call the sample’s clips NCDC', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    await render(inApp(<SampleShorts items={require('@/mock').mock.learner.shorts} />));
    expect(screen.getByText(/chlorophyll/)).toBeTruthy();
    expect(screen.queryByText(/NCDC/)).toBeNull();
  });
});
