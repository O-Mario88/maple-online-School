import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useTeacherFollow } from './follow';

const mockGet = jest.fn();
const mockPut = jest.fn();
const mockDelete = jest.fn();
const mockPush = jest.fn();
let mockStatus = 'signedIn';

jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ status: mockStatus }) }));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    PUT: (...args: unknown[]) => mockPut(...args),
    DELETE: (...args: unknown[]) => mockDelete(...args),
  },
}));

const path = { params: { path: { handle: 'sarah-kimani' } } };

beforeEach(() => {
  jest.clearAllMocks();
  mockStatus = 'signedIn';
  mockGet.mockResolvedValue({ data: { following: false } });
  mockPut.mockResolvedValue({ data: { following: true } });
  mockDelete.mockResolvedValue({ data: { following: false } });
});

describe('Follow on a teacher’s page', () => {
  it('reads and keeps whether a signed-in visitor follows the teacher', async () => {
    const { result } = await renderHook(() => useTeacherFollow('sarah-kimani', true));
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('/api/v1/storefronts/{handle}/follow/', path));
    expect(result.current.following).toBe(false);

    await act(() => result.current.toggle());
    expect(mockPut).toHaveBeenCalledWith('/api/v1/storefronts/{handle}/follow/', path);
    expect(result.current.following).toBe(true);

    await act(() => result.current.toggle());
    expect(mockDelete).toHaveBeenCalledWith('/api/v1/storefronts/{handle}/follow/', path);
    expect(result.current.following).toBe(false);
  });

  it('asks a visitor who isn’t signed in to sign in first', async () => {
    mockStatus = 'signedOut';
    const { result } = await renderHook(() => useTeacherFollow('sarah-kimani', true));
    await act(() => result.current.toggle());
    expect(mockPush).toHaveBeenCalledWith('/sign-in');
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('keeps Follow on screen only in the design build', async () => {
    const { result } = await renderHook(() => useTeacherFollow('sarah-kimani', false));
    await act(() => result.current.toggle());
    expect(result.current.following).toBe(true);
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
  });
});
