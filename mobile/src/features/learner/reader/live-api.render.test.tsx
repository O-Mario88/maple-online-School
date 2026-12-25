/**
 * Who a book opens for: a learner with their own progress, and a teacher, parent or school leader without any, since
 * Maple keeps reading progress for learners only.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useLiveBook } from './live-api';

let mockRole = 'teacher';
const mockAsked: string[] = [];

jest.mock('@/lib/auth/auth-context', () => ({ useMe: () => ({ data: { role: mockRole, memberships: [] } }) }));
jest.mock('@/lib/library/queries', () => ({ useLibrary: () => ({ data: [] }) }));
jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://api.test',
  api: {
    GET: async (path: string) => {
      mockAsked.push(path);
      if (path.endsWith('/progress/')) {
        return mockRole === 'student'
          ? { data: { completion_percentage: '40.00', last_position: 6, is_completed: false }, response: { status: 200 } }
          : { error: { detail: 'Progress is recorded for learners.' }, response: { status: 403 } };
      }
      if (path.endsWith('/related/')) return { data: { results: [] }, response: { status: 200 } };
      return { data: { id: 'b1', title: 'Business Arithmetic', content_type: 'textbook', class_level_name: '', subject_name: '', description: '', uploader_name: '', file_url: '/f/', external_url: '' }, response: { status: 200 } };
    },
  },
}));

const open = async (role: string) => {
  mockRole = role;
  mockAsked.length = 0;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const view = await renderHook(() => useLiveBook('b1'), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  await waitFor(() => expect(view.result.current.pending).toBe(false));
  return view.result.current;
};

test('a teacher reads a book from its first page, and their progress is neither asked for nor kept', async () => {
  const { book, error } = await open('teacher');
  expect(error).toBeNull();
  expect(book).toMatchObject({ title: 'Business Arithmetic', keepsProgress: false, percent: 0, completed: false });
  expect(mockAsked.some((p) => p.endsWith('/progress/'))).toBe(false);
});

test('a learner opens it where they left off', async () => {
  const { book } = await open('student');
  expect(book).toMatchObject({ keepsProgress: true, percent: 40, lastPosition: 6 });
});
