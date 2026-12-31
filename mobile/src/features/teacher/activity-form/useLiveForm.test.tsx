/** The activity form with the Go API behind it: when it saves, what it sends, and what a refusal leaves on the page. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockApi = { GET: jest.fn(), POST: jest.fn(), PUT: jest.fn() };
jest.mock('@/lib/api/client', () => ({
  get api() {
    return mockApi;
  },
  API_URL: 'http://api.test',
}));

// eslint-disable-next-line import/first -- load after the mocks
import type { StaffActivity } from '../activities/activity-form';
// eslint-disable-next-line import/first -- load after the mocks
import { CHOICES, DRAFT, EAST, ECONOMICS, PHYSICS } from './form-live.fixtures';
// eslint-disable-next-line import/first -- load after the mocks
import { formOf } from './form-live';
// eslint-disable-next-line import/first -- load after the mocks
import { SAVE_AFTER_MS, useLiveForm } from './useLiveForm';

const onStored = jest.fn();
const onOtherForm = jest.fn();
const stored = (body: { form: unknown; publish: boolean }, id = 12) => ({ id, status: body.publish ? 'published' : 'draft', form: body.form, settings: { audience: { class_id: 49 } }, hero_picture: '', learning_goals: [] });

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const existing = (status: 'draft' | 'published') => ({ ...stored({ form: JSON.parse(JSON.stringify(formOf(DRAFT))), publish: status === 'published' }), title: DRAFT.title }) as unknown as StaffActivity;
const CLASSES = [EAST, PHYSICS, ECONOMICS];
async function open(editing: StaffActivity | null = null) {
  const hook = await renderHook(() => useLiveForm({ classes: CLASSES, editing, onStored, onOtherForm }), { wrapper });
  const page = () => hook.result.current;
  const change = (patch: Parameters<ReturnType<typeof page>['change']>[0]) => act(async () => page().change(patch));
  const pause = () => act(async () => { await jest.advanceTimersByTimeAsync(SAVE_AFTER_MS); });
  return { hook, page, change, pause };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-25T08:00:00Z') });
  mockApi.GET.mockResolvedValue({ data: CHOICES });
  mockApi.POST.mockImplementation(async (_path: string, { body }) => ({ data: stored(body) }));
  mockApi.PUT.mockImplementation(async (_path: string, { body }) => ({ data: stored(body) }));
});
afterEach(() => jest.useRealTimers());

it('stores a new activity once it can be, then rewrites that one', async () => {
  const { page, change, pause } = await open();
  await change({ title: 'Soil' });
  await pause();
  expect(mockApi.POST).not.toHaveBeenCalled();
  expect(page().saved).toBe('changed');
  await change({ classId: '5:Senior 1 East' });
  await change({ subject: '3' });
  await pause();
  expect(mockApi.POST).toHaveBeenCalledTimes(1);
  expect(mockApi.POST.mock.calls[0][1].body).toMatchObject({ title: 'Soil', class_level_id: 8, publish: false });
  expect(onStored).toHaveBeenCalledWith(12);
  expect(page().saved).toBe('saved');
  await waitFor(() => expect(page().lists.topics).toHaveLength(2));
  await change({ topic: '11' });
  await pause();
  expect(mockApi.POST).toHaveBeenCalledTimes(1);
  expect(mockApi.PUT.mock.calls[0][1]).toMatchObject({ params: { path: { id: 12 } }, body: { topic_ids: [11] } });
  expect(onStored).toHaveBeenCalledTimes(1);
});

it('says why a draft was refused and tries again when asked', async () => {
  mockApi.PUT.mockResolvedValueOnce({ error: { code: 'invalid', detail: 'Keep each task under 400 characters.' } });
  const { page, change, pause } = await open(existing('draft'));
  expect(page().draft.title).toBe('Starting a School Business');
  await change({ minutes: '60' });
  await pause();
  expect([page().saved, page().why]).toEqual(['failed', 'Keep each task under 400 characters.']);
  await act(async () => page().actions.retry());
  await waitFor(() => expect(page().saved).toBe('saved'));
});

it('changes a published activity only when its changes are published', async () => {
  const { page, change, pause } = await open(existing('published'));
  await change({ title: 'Starting a Farm' });
  await pause();
  expect(mockApi.PUT).not.toHaveBeenCalled();
  expect([page().status, page().saved]).toEqual(['published', 'changed']);
  await act(async () => page().actions.publish());
  expect(mockApi.PUT.mock.calls[0][1].body).toMatchObject({ title: 'Starting a Farm', publish: true });
  expect(page().saved).toBe('saved');
});

it('publishes nothing with a part left unfinished', async () => {
  const { page, change } = await open(existing('draft'));
  await change({ settings: { ...DRAFT.settings, due: '01/12/2026' } });
  await act(async () => { await expect(page().actions.publish()).rejects.toThrow('The due date has passed.'); });
  expect(mockApi.PUT).not.toHaveBeenCalled();
});

it('saves the last words when the teacher leaves', async () => {
  const { hook, change } = await open(existing('draft'));
  await change({ title: 'Starting a Farm' });
  await act(async () => { await hook.unmount(); });
  await waitFor(() => expect(mockApi.PUT).toHaveBeenCalledTimes(1));
});

it('keeps the whole form as a template, and opens another type’s own form', async () => {
  const { page, change } = await open(existing('draft'));
  await act(async () => page().actions.template());
  expect(mockApi.POST).toHaveBeenCalledWith('/api/v1/activities/templates/', { body: { title: DRAFT.title, kind: 'integration', form: formOf(DRAFT) } });
  await change({ type: 'project' });
  expect(onOtherForm).toHaveBeenCalledWith('/teach/assignments/new?type=project');
  expect(page().draft.type).toBe('integration');
});

it('opens the form with bases of assessment for a class scored by constructs', async () => {
  const { page, change, pause } = await open();
  await change({ title: 'Prices in Owino market' });
  await change({ classId: '5:Senior 5 Arts' });
  expect(onOtherForm).toHaveBeenCalledWith('/teach/assignments/new?type=integration&form=bases');
  expect(page().draft.classId).toBe('');
  await pause();
  expect(mockApi.POST).not.toHaveBeenCalled();
});

describe('a type that is on a book or a video', () => {
  const line = (name: string, aspect: 'understanding' | 'evidence') => ({ name, aspect, evidence: '', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' }, max_marks: 5 });
  const WAY = { key: 'textbook' as const, label: 'A textbook chapter', tasks: ['Explain the main idea.', 'Name the page that shows it.'], criteria: [line('Understanding', 'understanding'), line('Evidence from the text', 'evidence')] };
  const SHELF = { ...CHOICES, reading_approaches: [WAY], resources: [...CHOICES.resources, { id: 'b1', title: 'Senior 1 Mathematics Learner’s Book', kind: 'textbook' }] };
  const lastPut = () => mockApi.PUT.mock.calls[mockApi.PUT.mock.calls.length - 1][1].body;
  beforeEach(() => mockApi.GET.mockResolvedValue({ data: SHELF }));

  it('fills a new report in for the book chosen, and sends the book with its pages', async () => {
    const { page, change, pause } = await open();
    await change({ type: 'book_report', title: 'What the chapter says', classId: '5:Senior 1 East' });
    await change({ subject: '3' });
    await pause();
    await waitFor(() => expect(page().lists.books.map((b) => b.label)).toEqual(['Business arithmetic notes', 'Senior 1 Mathematics Learner’s Book']));
    expect(page().lists.videos.map((v) => v.label)).toEqual(['Profit and loss revision']);
    await change({ source: { item: 'b1', chapter: '6. Business Arithmetic', span: '' } });
    expect(page().draft.tasks.map((t) => t.text)).toEqual(WAY.tasks);
    await change({ source: { ...page().draft.source, span: '112 to 124' } });
    await pause();
    expect(lastPut()).toMatchObject({ format: 'book_report', reading: { item_id: 'b1', chapter: '6. Business Arithmetic', from_page: 112, to_page: 124, approach: 'textbook' } });
    expect(lastPut().rubric.criteria.map((c: { aspect: string }) => c.aspect)).toEqual(['understanding', 'evidence']);
    // Set as something else, it is on no book.
    await change({ type: 'case_study' });
    await pause();
    expect(page().draft.source.item).toBe('');
    expect(lastPut().reading).toBeUndefined();
  });

  it('sends a report only with the criteria it is marked on', async () => {
    const { page, change } = await open(existing('draft'));
    await waitFor(() => expect(page().lists.books).toHaveLength(2));
    await change({ type: 'book_report' });
    await change({ source: { item: 'b1', chapter: 'Six', span: '' } });
    await expect(page().actions.publish()).rejects.toThrow('Add a criterion called “Evidence from the text”');
  });

  it('sends the video and the minutes to watch', async () => {
    const { change, pause } = await open(existing('draft'));
    await change({ type: 'video' });
    await change({ source: { item: '1c9a', chapter: '', span: '4 to 12' } });
    await pause();
    expect(lastPut()).toMatchObject({ format: 'video', video: { item_id: '1c9a', from_minute: 4, to_minute: 12 } });
  });
});
