/** A teacher's Assignments page asks the API for the work that teacher set, not every colleague's. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockGet = jest.fn(async () => ({ data: { count: 1, next: null, previous: null, results: [{ id: 7, title: 'Mine' }] }, error: undefined }));
jest.mock('@/lib/api/client', () => ({ api: { GET: (...args: unknown[]) => (mockGet as (...a: unknown[]) => unknown)(...args) } }));

// eslint-disable-next-line import/first -- the hook must load after the mock above
import { useMyAssignments } from './queries';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('useMyAssignments', () => {
  it("lists the signed-in teacher's own work with ?mine=1", async () => {
    const { result } = await renderHook(() => useMyAssignments(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual([{ id: 7, title: 'Mine' }]));
    expect(mockGet).toHaveBeenCalledWith('/api/v1/assessments/assessment/', { params: { query: { mine: '1' } } });
  });
});
