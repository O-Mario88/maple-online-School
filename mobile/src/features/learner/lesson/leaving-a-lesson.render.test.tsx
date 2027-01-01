/** Edwin's brief of 1 Jan 2027, part 2: a lesson's sound stops before its page is left, and its place is kept. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { InFrontScreen } from '@/lib/media/in-front';

import type { LessonActions, LessonPage } from './lesson-data';
import { LessonBody } from './LessonViews';

const mockOrder: string[] = [];
const mockHeard: Record<string, (e: unknown) => void> = {};
const mockPlayer = { play: () => void mockOrder.push('play'), pause: () => void mockOrder.push('pause'), currentTime: 0 };
const mockScreen = { focused: true, canGoBack: false };
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));
jest.mock('@/lib/lessons/queries', () => ({ useOpenLiveRoom: () => ({ open: jest.fn(), busy: false }) }));
jest.mock('expo-router', () => {
  const ways = ['push', 'navigate', 'replace', 'back', 'dismissTo'];
  const router = Object.fromEntries(ways.map((w) => [w, (to?: unknown) => void mockOrder.push(to === undefined ? w : `${w} ${JSON.stringify(to)}`)]));
  return { useIsFocused: () => mockScreen.focused, router: { ...router, canGoBack: () => mockScreen.canGoBack } };
});
jest.mock('expo', () => ({ ...jest.requireActual('expo'), useEventListener: (_p: unknown, name: string, heard: (e: unknown) => void) => void (mockHeard[name] = heard) }));
jest.mock('expo-video', () => ({
  useVideoPlayer: (_url: string, setup: (p: typeof mockPlayer) => void) => {
    const { useState } = jest.requireActual('react');
    return useState(() => {
      setup(mockPlayer);
      return mockPlayer;
    })[0];
  },
  VideoView: () => null,
}));

const place = jest.fn((at: number, finished: boolean) => void mockOrder.push(`keep ${at}${finished ? ' finished' : ''}`));
const course = { title: 'Mathematics', n: 2, of: 3, previous: null, next: null, href: { pathname: '/learn/course', params: { id: '112', lesson: '155' } } } as unknown as NonNullable<LessonPage['course']>;
const page = (extra: Partial<LessonPage> = {}): LessonPage => ({
  title: 'Percentages revision', summary: null, subject: 'Mathematics', strand: null, topic: null, icon: 'calculator', level: 'S1', saveable: false,
  play: { kind: 'recording', url: '/v.mp4', seconds: 1900, start: 100 }, length: '31:40', objectives: [], facts: [], progress: [], next: null, chapters: [], transcript: [], notes: [], check: null, actions: { place } as unknown as LessonActions, course, ...extra,
});
const view = (extra?: Partial<LessonPage>) => (
  <InFrontScreen>
    <LessonBody page={page(extra)} />
  </InFrontScreen>
);
/** Playing, and at minute `seconds` of the video. */
async function watchTo(seconds: number) {
  await fireEvent.press(screen.getByRole('button', { name: 'Play Percentages revision' }));
  await act(async () => mockHeard.playingChange({ isPlaying: true }));
  mockPlayer.currentTime = seconds;
  await act(async () => mockHeard.timeUpdate({ currentTime: seconds }));
  mockOrder.length = 0;
}

beforeEach(() => {
  mockOrder.length = 0;
  Object.assign(mockScreen, { focused: true, canGoBack: false });
  mockPlayer.currentTime = 0;
});

test('Back to Course pauses, keeps the place, then goes back to the course', async () => {
  await render(view());
  await watchTo(107.6);
  await fireEvent.press(screen.getByText('Back to Course'));
  expect(mockOrder).toEqual(['pause', 'keep 107', 'dismissTo {"pathname":"/learn/course","params":{"id":"112","lesson":"155"}}']);
});

test('Back to Videos pauses first too', async () => {
  mockScreen.canGoBack = true;
  await render(view({ course: undefined }));
  await watchTo(107.6);
  await fireEvent.press(screen.getByText('Back to Videos'));
  expect(mockOrder).toEqual(['pause', 'keep 107', 'back']);
});

test('a page opened over the lesson pauses it, and nothing that comes late starts or moves it', async () => {
  const shown = await render(view());
  await watchTo(107.6);
  mockScreen.focused = false;
  await shown.rerender(view());
  expect(mockOrder).toEqual(['pause', 'keep 107']);
  mockOrder.length = 0;
  mockPlayer.currentTime = 400;
  await act(async () => {
    mockHeard.playingChange({ isPlaying: false });
    mockHeard.timeUpdate({ currentTime: 400 });
    mockHeard.playToEnd({});
  });
  expect(mockOrder).toEqual([]);
  // The video had still been loading, or the phone resumed it: it is silenced again.
  await act(async () => mockHeard.playingChange({ isPlaying: true }));
  expect(mockOrder).toEqual(['pause']);
});

test('coming back, it waits for the learner to press play', async () => {
  const shown = await render(view());
  await watchTo(107.6);
  mockScreen.focused = false;
  await shown.rerender(view());
  mockScreen.focused = true;
  await shown.rerender(view());
  mockOrder.length = 0;
  await act(async () => undefined);
  expect(mockOrder).toEqual([]);
  await fireEvent.press(screen.getByRole('button', { name: 'Play' }));
  expect(mockOrder).toEqual(['play']);
});

test('leaving one that never played keeps nothing', async () => {
  await render(view());
  await fireEvent.press(screen.getByRole('button', { name: 'Play Percentages revision' }));
  mockOrder.length = 0;
  await fireEvent.press(screen.getByText('Back to Course'));
  expect(mockOrder.filter((o) => o.startsWith('keep'))).toEqual([]);
  expect(mockOrder[0]).toBe('pause');
});

test('leaving a second before the end doesn’t finish it', async () => {
  await render(view());
  await watchTo(1899.9);
  await fireEvent.press(screen.getByText('Back to Course'));
  expect(mockOrder).toContain('keep 1899');
  expect(mockOrder.some((o) => o.includes('finished'))).toBe(false);
});
