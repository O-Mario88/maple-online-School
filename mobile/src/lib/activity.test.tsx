import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { ACTIVE_EVERY_MS, areaOf, useReportActivity } from './activity';

const mockPut = jest.fn();
let mockStatus = 'signedIn';
let appStateListener: ((s: AppStateStatus) => void) | null = null;

jest.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ status: mockStatus }) }));
jest.mock('@/lib/api/client', () => ({ api: { PUT: (...args: unknown[]) => mockPut(...args) } }));

const sent = () => mockPut.mock.calls.map(([, o]) => (o as { body: { area: string } }).body.area);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockStatus = 'signedIn';
  mockPut.mockResolvedValue({});
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    appStateListener = fn as (s: AppStateStatus) => void;
    return { remove: () => (appStateListener = null) } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => jest.useRealTimers());

describe('How Maple is used', () => {
  it.each([
    ['/learn/library/read', 'reading'],
    ['/learn/library/12', 'reading'],
    ['/learn/library', ''],
    ['/learn/lesson', 'video'],
    ['/learn/lessons', ''],
    ['/classroom/s3-physics', 'live'],
    ['/teach/host', 'live'],
    ['/learn/assignments/7', 'practice'],
    ['/learn/assignments', ''],
    ['/learn/paper', 'practice'],
    ['/learn/squads/3', 'squads'],
    ['/counseling/9', ''],
    ['/', ''],
  ])('counts %s as "%s"', (path, area) => expect(areaOf(path)).toBe(area));

  it('reports at once and every minute, for the page then open', async () => {
    const { rerender } = await renderHook(({ path }: { path: string }) => useReportActivity(path, true), { initialProps: { path: '/' } });
    expect(sent()).toEqual(['']);
    await rerender({ path: '/learn/library/read' });
    expect(sent()).toEqual(['']);
    await act(() => jest.advanceTimersByTime(ACTIVE_EVERY_MS));
    expect(sent()).toEqual(['', 'reading']);
  });

  it('stops in the background, and a quick return isn’t a new minute', async () => {
    await renderHook(() => useReportActivity('/', true));
    await act(() => appStateListener?.('background'));
    await act(() => jest.advanceTimersByTime(10_000));
    await act(() => appStateListener?.('active'));
    expect(mockPut).toHaveBeenCalledTimes(1);
    await act(() => appStateListener?.('background'));
    await act(() => jest.advanceTimersByTime(ACTIVE_EVERY_MS * 3));
    expect(mockPut).toHaveBeenCalledTimes(1);
    await act(() => appStateListener?.('active'));
    expect(mockPut).toHaveBeenCalledTimes(2);
  });

  it('says how many minutes before couldn’t reach Maple', async () => {
    const missed = () => mockPut.mock.calls.map(([, o]) => (o as { body: { missed?: number } }).body.missed);
    mockPut.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    await renderHook(() => useReportActivity('/', true));
    for (let i = 0; i < 3; i++) await act(async () => jest.advanceTimersByTime(ACTIVE_EVERY_MS));
    expect(missed()).toEqual([undefined, 1, 2, undefined]);
  });

  it('reports nothing when signed out or in a design build', async () => {
    mockStatus = 'signedOut';
    await renderHook(() => useReportActivity('/', true));
    mockStatus = 'signedIn';
    await renderHook(() => useReportActivity('/', false));
    await act(() => jest.advanceTimersByTime(ACTIVE_EVERY_MS));
    expect(mockPut).not.toHaveBeenCalled();
  });
});
