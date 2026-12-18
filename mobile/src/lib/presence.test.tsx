import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { REPORT_EVERY_MS, useReportPresence } from './presence';

const mockPut = jest.fn();
const mockDelete = jest.fn();
let mockStatus = 'signedIn';
let mockRole: string | undefined = 'teacher';
let appStateListener: ((s: AppStateStatus) => void) | null = null;

jest.mock('@/lib/auth/auth-context', () => ({
  useAuth: () => ({ status: mockStatus }),
  useMe: () => ({ data: mockRole ? { role: mockRole } : undefined }),
}));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  api: { PUT: (...args: unknown[]) => mockPut(...args), DELETE: (...args: unknown[]) => mockDelete(...args) },
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockStatus = 'signedIn';
  mockRole = 'teacher';
  mockPut.mockResolvedValue({});
  mockDelete.mockResolvedValue({});
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    appStateListener = fn as (s: AppStateStatus) => void;
    return { remove: () => (appStateListener = null) } as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => jest.useRealTimers());

describe('Online now: a teacher’s app reports while it is open', () => {
  it('reports at once and every 30 seconds while in front, and leaves when it goes to the background', async () => {
    await renderHook(() => useReportPresence(true));
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(mockPut).toHaveBeenCalledWith('/api/v1/presence/');

    await act(() => jest.advanceTimersByTime(REPORT_EVERY_MS));
    expect(mockPut).toHaveBeenCalledTimes(2);

    await act(() => appStateListener?.('background'));
    expect(mockDelete).toHaveBeenCalledWith('/api/v1/presence/');
    await act(() => jest.advanceTimersByTime(REPORT_EVERY_MS * 3));
    expect(mockPut).toHaveBeenCalledTimes(2);

    await act(() => appStateListener?.('active'));
    expect(mockPut).toHaveBeenCalledTimes(3);
  });

  it('reports nothing for a learner or a parent', async () => {
    mockRole = 'student';
    await renderHook(() => useReportPresence(true));
    await act(() => jest.advanceTimersByTime(REPORT_EVERY_MS * 2));
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('reports nothing when signed out or in a design build', async () => {
    mockStatus = 'signedOut';
    await renderHook(() => useReportPresence(true));
    mockStatus = 'signedIn';
    await renderHook(() => useReportPresence(false));
    await act(() => jest.advanceTimersByTime(REPORT_EVERY_MS));
    expect(mockPut).not.toHaveBeenCalled();
  });
});
