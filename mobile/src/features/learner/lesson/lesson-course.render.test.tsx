/** Acceptance audit A51 and A52: a video that can't play says so, and a course lesson has the lessons either side. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { LessonActions, LessonPage } from './lesson-data';
import { LessonBody } from './LessonViews';
import { currentToast } from '@/lib/toast';

const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockHeard: Record<string, (e: unknown) => void> = {};
const mockPlayer = { play: jest.fn(), pause: jest.fn(), currentTime: 0 };
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));
jest.mock('@/lib/lessons/queries', () => ({ useOpenLiveRoom: () => ({ open: jest.fn(), busy: false }) }));
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to), dismissTo: (to: unknown) => mockDismissTo(to), canGoBack: () => false } }));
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

const tellFault = jest.fn(async () => undefined);
const actions = { place: jest.fn(), tellFault } as unknown as LessonActions;
const page = (extra: Partial<LessonPage> = {}): LessonPage => ({
  title: 'Percentages revision', summary: null, subject: 'Mathematics', strand: null, topic: null, icon: 'calculator', level: 'S1', saveable: false,
  play: { kind: 'recording', url: '/v.mp4', seconds: 1900, start: 100 }, length: '31:40', objectives: [], facts: [], progress: [], next: null, chapters: [], transcript: [], notes: [], check: null, actions, ...extra,
});
const fail = () => act(async () => mockHeard.statusChange({ status: 'error' }));

beforeEach(() => jest.clearAllMocks());

test('a video that cannot be loaded says so once play is pressed, and tries again from the same place', async () => {
  await render(<LessonBody page={page()} />);
  await fail();
  expect(screen.queryByText('This video can’t be played now')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Play Percentages revision' }));
  expect(screen.getByText('This video can’t be played now')).toBeTruthy();
  expect(screen.getByText(/Your place is kept at 1:40\.$/)).toBeTruthy();
  mockPlayer.play.mockClear();
  mockPlayer.currentTime = 0;
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.queryByText('This video can’t be played now')).toBeNull();
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  expect(mockPlayer.currentTime).toBe(100);
});

test('the teacher is told once', async () => {
  await render(<LessonBody page={page()} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Play Percentages revision' }));
  await fail();
  await fireEvent.press(screen.getByRole('button', { name: 'Tell my teacher' }));
  expect(tellFault).toHaveBeenCalledWith(100);
  expect(screen.getByRole('button', { name: 'Your teacher knows' })).toBeDisabled();
  expect(currentToast()).toBe('Your teacher has been told.');
});

test('the lessons before and after open from the course card, and Back goes to the course', async () => {
  const href = (id: string) => ({ pathname: '/learn/lesson' as const, params: { id } });
  const course = { title: 'Mathematics S1', n: 7, of: 19, previous: { title: 'Discounts', href: href('6') }, next: { title: 'Profit and loss', href: href('8') }, href: { pathname: '/learn/course' as const, params: { id: '12' } } };
  const drawn = await render(<LessonBody page={page({ course })} />);
  expect(screen.getByText('Lesson 7 of 19 · Mathematics S1')).toBeTruthy();
  expect(screen.getByText('Next: Profit and loss')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Next: Profit and loss' }));
  expect(mockPush).toHaveBeenLastCalledWith(href('8'));
  await fireEvent.press(screen.getByRole('button', { name: 'Previous: Discounts' }));
  expect(mockPush).toHaveBeenLastCalledWith(href('6'));
  await fireEvent.press(screen.getByText('Back to Course'));
  expect(mockDismissTo).toHaveBeenCalledWith(course.href);
  await drawn.rerender(<LessonBody page={page({ course: { ...course, n: 19, next: null } })} />);
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  expect(screen.getByText('This is the last lesson of the course.')).toBeTruthy();
});
