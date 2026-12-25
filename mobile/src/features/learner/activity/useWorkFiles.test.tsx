/**
 * Files on the learner's work: a photograph or document goes to the box it was added at, on work that has been
 * started, and the page lists it as the server answered it without touching what the learner is writing. What the
 * server refuses reaches the learner in its own words.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockApi = { DELETE: jest.fn() };
jest.mock('@/lib/api/client', () => ({
  get api() {
    return mockApi;
  },
  API_URL: 'http://api.test',
}));
const mockPick = jest.fn();
const mockPost = jest.fn();
const mockOpen = jest.fn();
jest.mock('@/features/learner/exams/apply/documentFiles', () => ({
  pickFiles: (...a: unknown[]) => mockPick(...a),
  postFile: (...a: unknown[]) => mockPost(...a),
  openPath: (...a: unknown[]) => mockOpen(...a),
}));

// eslint-disable-next-line import/first -- load after the mocks
import type { LearnerActivity } from '@/features/learner/subjects/activity';
// eslint-disable-next-line import/first -- load after the mocks
import { useWorkFiles } from './useWorkFiles';

const KEY = ['learner', 'subjects', 'class-49', 'activities', 31];
const FILES = '/api/v1/learner/subjects/class-49/activities/31/attempt/files/';
const page = { id: 5, place: 'task:1', name: 'page.jpg', content_type: 'image/jpeg', size_bytes: 900, added_at: '2026-12-25T06:00:00Z', path: `${FILES}5/` };
const begun = (files: unknown[]) => ({ attempt: { id: 9, revision: 3, files } }) as unknown as LearnerActivity;

async function withWork(first: LearnerActivity) {
  const client = new QueryClient();
  client.setQueryData(KEY, first);
  const start = jest.fn(async () => {
    client.setQueryData(KEY, begun([]));
  });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = await renderHook(() => useWorkFiles('class-49', 31, start), { wrapper });
  return { hook, start, held: () => client.getQueryData<LearnerActivity>(KEY)?.attempt };
}

afterEach(() => [mockApi.DELETE, mockPick, mockPost, mockOpen].forEach((m) => m.mockReset()));

const sending = jest.fn();

describe('files on the learner’s work', () => {
  beforeEach(() => sending.mockReset());

  it('starts the work, sends the file to its box, and lists it without moving the written work on', async () => {
    mockPick.mockResolvedValue([{ uri: 'file:///page.jpg', name: 'page.jpg', type: 'image/jpeg', size: 900 }]);
    mockPost.mockResolvedValue(page);
    const { hook, start, held } = await withWork({ attempt: null } as unknown as LearnerActivity);

    await act(async () => hook.result.current.attach('task:1', 'file', sending));

    expect(start).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(FILES, { place: 'task:1' }, expect.objectContaining({ name: 'page.jpg' }));
    expect(held()).toMatchObject({ revision: 3, files: [page] });
  });

  it('lists a file once when it was sent again after its answer was lost', async () => {
    mockPick.mockResolvedValue([{ uri: 'file:///page.jpg', name: 'page.jpg', type: 'image/jpeg', size: 900 }]);
    mockPost.mockResolvedValue(page);
    const { hook, held } = await withWork(begun([page]));

    await act(async () => hook.result.current.attach('task:1', 'file', sending));

    expect(held()?.files).toEqual([page]);
  });

  it('sends nothing when no file was chosen, or one too large to keep', async () => {
    const { hook, start } = await withWork(begun([]));
    mockPick.mockResolvedValue([]);
    await act(async () => hook.result.current.attach('task:1', 'file', sending));
    mockPick.mockResolvedValue([{ uri: 'file:///film.pdf', name: 'film.pdf', type: 'application/pdf', size: 16 * 1024 * 1024 }]);
    expect(sending).not.toHaveBeenCalled();
    await expect(act(async () => hook.result.current.attach('task:1', 'file', sending))).rejects.toThrow('Files can be up to 15 MB.');

    expect(start).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('opens the camera on the box, keeps each page, and says why one was refused', async () => {
    const { hook, held } = await withWork(begun([]));
    await act(async () => hook.result.current.attach('task:1', 'camera', sending));
    expect(hook.result.current.camera).toMatchObject({ where: 'task:1', pages: 0 });

    mockPost.mockResolvedValueOnce(page);
    const shot = { uri: 'file:///shot.jpg', name: 'Page 1.jpg', type: 'image/jpeg' };
    let kept: boolean | string = false;
    await act(async () => {
      kept = await hook.result.current.camera!.onPage(shot);
    });
    expect(kept).toBe(true);
    expect(held()?.files).toHaveLength(1);
    expect(hook.result.current.camera?.pages).toBe(1);

    mockPost.mockRejectedValueOnce(new Error('You can attach 6 files here and 20 in all. Remove one first.'));
    await act(async () => {
      kept = await hook.result.current.camera!.onPage(shot);
    });
    expect(kept).toBe('You can attach 6 files here and 20 in all. Remove one first.');

    await act(async () => hook.result.current.camera!.close());
    expect(hook.result.current.camera).toBeNull();
  });

  it('takes a file off the page only once the server has', async () => {
    const { hook, held } = await withWork(begun([page]));
    mockApi.DELETE.mockResolvedValueOnce({ error: { detail: 'You’ve handed this in.' } });
    await expect(act(async () => hook.result.current.removeFile(5))).rejects.toThrow('You’ve handed this in.');
    expect(held()?.files).toHaveLength(1);

    mockApi.DELETE.mockResolvedValueOnce({ data: { removed: 5 } });
    await act(async () => hook.result.current.removeFile(5));
    expect(held()?.files).toEqual([]);
  });
});
