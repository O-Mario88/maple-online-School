import { act, renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';

import { toast } from '@/lib/toast';

import { useVideoLessons } from './VideoLessonsViews';
import type { LessonKeeper, VideoHub, VideoLessonItem } from './videoLessons';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ lockFor: () => null }) }));

const lesson: VideoLessonItem = {
  id: '7',
  n: 1,
  title: 'Introduction to Quadratic Equations',
  subject: 'Mathematics',
  level: 'S3',
  topic: 'Quadratic Equations',
  seconds: 842,
  watched: 0,
  added: '2026-09-02',
  mine: true,
  board: 'x² + 5x + 6',
};

const hubWith = (keep: LessonKeeper, over: Partial<VideoHub> = {}): VideoHub => ({
  hero: null,
  lessons: [lesson],
  subjects: ['Mathematics'],
  levels: [{ value: 'S3', label: 'S3' }],
  saved: { later: [], downloaded: [] },
  quiz: true,
  quizPapers: { Mathematics: '3' },
  keep,
  ...over,
});

const keeper = (fail = false) => ({
  save: jest.fn(() => (fail ? Promise.reject(new Error('offline')) : Promise.resolve())),
  place: jest.fn(() => Promise.resolve()),
});

beforeEach(() => jest.clearAllMocks());

describe("a real Video Lessons page keeps the learner's lessons", () => {
  it('saves a lesson to watch later and downloads one through the API', async () => {
    const keep = keeper();
    const { result } = await renderHook(() => useVideoLessons(hubWith(keep)));

    await act(async () => result.current.toggleLater(lesson));
    expect(keep.save).toHaveBeenLastCalledWith('7', 'later', true);
    expect(result.current.isLater(lesson)).toBe(true);

    await act(async () => result.current.toggleLater(lesson));
    expect(keep.save).toHaveBeenLastCalledWith('7', 'later', false);
    expect(result.current.isLater(lesson)).toBe(false);

    await act(async () => result.current.toggleDownload(lesson));
    expect(keep.save).toHaveBeenLastCalledWith('7', 'downloaded', true);
    expect(result.current.isDownloaded(lesson)).toBe(true);
  });

  it("puts a save back when the API couldn't keep it, and says so", async () => {
    const keep = keeper(true);
    const { result } = await renderHook(() => useVideoLessons(hubWith(keep)));

    await act(async () => result.current.toggleLater(lesson));

    expect(result.current.isLater(lesson)).toBe(false);
    expect(toast).toHaveBeenLastCalledWith("Couldn't save that. Please try again.");
  });

  it('starts a lesson again from the beginning, and opens the subject’s topic quiz', async () => {
    const keep = keeper();
    const { result } = await renderHook(() => useVideoLessons(hubWith(keep)));

    await act(async () => result.current.restart(lesson));
    expect(keep.place).toHaveBeenCalledWith('7', 0);
    expect(router.push).toHaveBeenLastCalledWith('/learn/lesson?id=7');

    expect(result.current.quizzes).toBe(true);
    await act(async () => result.current.quiz());
    expect(router.push).toHaveBeenLastCalledWith('/learn/paper?id=3');
  });

  it('offers no topic quiz in a subject without a practice paper', async () => {
    const { result } = await renderHook(() => useVideoLessons(hubWith(keeper(), { quizPapers: { Physics: '4' } })));

    expect(result.current.quizzes).toBe(false);
  });
});

describe('Download lessons on Wi-Fi only', () => {
  it('holds a download on mobile data and says how to allow it', async () => {
    const keep = { ...keeper(), canDownload: jest.fn(() => Promise.resolve(false)) };
    const { result } = await renderHook(() => useVideoLessons(hubWith(keep)));

    await act(async () => result.current.toggleDownload(lesson));

    expect(keep.save).not.toHaveBeenCalled();
    expect(result.current.isDownloaded(lesson)).toBe(false);
    expect(toast).toHaveBeenCalledWith('Downloads wait for Wi-Fi. To use mobile data, turn off “Download lessons on Wi-Fi only” in Settings.');
  });

  it('still removes a download on mobile data', async () => {
    const keep = { ...keeper(), canDownload: jest.fn(() => Promise.resolve(false)) };
    const { result } = await renderHook(() => useVideoLessons(hubWith(keep, { saved: { later: [], downloaded: ['7'] } })));

    await act(async () => result.current.toggleDownload(lesson));

    expect(keep.save).toHaveBeenLastCalledWith('7', 'downloaded', false);
    expect(keep.canDownload).not.toHaveBeenCalled();
  });
});
