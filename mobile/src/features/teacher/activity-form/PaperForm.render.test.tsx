/** Setting a past paper from the activity form, with the Go API behind it (acceptance audit PP08). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockApi = { GET: jest.fn(), POST: jest.fn(), PATCH: jest.fn() };
jest.mock('@/lib/api/client', () => ({
  get api() {
    return mockApi;
  },
  API_URL: 'http://api.test',
}));
const mockPick = jest.fn();
const mockPostFile = jest.fn();
jest.mock('@/features/learner/exams/apply/documentFiles', () => ({ pickFiles: (...a: unknown[]) => mockPick(...a), postFile: (...a: unknown[]) => mockPostFile(...a) }));
const mockPush = jest.fn();
const mockParams = jest.fn();
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (h: unknown) => mockPush(h), setParams: (p: unknown) => mockParams(p) } }));
jest.mock('expo-router/head', () => () => null);

// eslint-disable-next-line import/first -- load after the mocks
import { CHOICES, EAST, PHYSICS } from './form-live.fixtures';
// eslint-disable-next-line import/first -- load after the mocks
import { LivePaperForm } from './LivePaperForm';
// eslint-disable-next-line import/first -- load after the mocks
import { SAVE_AFTER_MS } from './useLiveForm';

const stored = (body: Record<string, unknown>, id = 198) => ({ id, ...body, withdrawn_at: null, paper: { ...(body.paper as object), name: 'UCE Mathematics 2025, Paper 1', minutes: 150, label: 'maple_practice' } });
const SET = stored({ title: 'Mock', is_published: true, due_at: '2027-01-02T10:00:00Z', paper: { id: 61, timed: true, opens_at: '2027-01-02T06:00:00Z' }, builder_config: { class_ids: [5], school_class_ids: [49, 77] } });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2027-01-01T07:00:00Z') });
  mockApi.GET.mockImplementation(async (path: string) => {
    if (path.endsWith('/form/classes/')) return { data: { results: [EAST, PHYSICS] } };
    if (path.includes('/form/classes/')) return { data: CHOICES };
    if (path.endsWith('/past-papers/')) return { data: { results: [] } };
    return { data: SET };
  });
  mockApi.POST.mockImplementation(async (_: string, { body }) => ({ data: stored(body) }));
  mockApi.PATCH.mockImplementation(async (_: string, { body }) => ({ data: stored(body) }));
});
afterEach(() => jest.useRealTimers());

async function open(props: Partial<Parameters<typeof LivePaperForm>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <QueryClientProvider client={client}>
      <LivePaperForm editing={null} copying={null} forClass={49} startTab="details" {...props} />
    </QueryClientProvider>,
  );
  await act(async () => { await jest.advanceTimersByTimeAsync(50); });
}
const press = (name: string | RegExp, role = 'button') => fireEvent.press(screen.getByRole(role as 'button', { name }));
/** The button above the tabs; the one under the form says the same. */
const review = () => fireEvent.press(screen.getAllByRole('button', { name: 'Review & publish' })[0]);
const pause = () => act(async () => { await jest.advanceTimersByTimeAsync(SAVE_AFTER_MS); });
const choosePaper = async () => {
  await press('Past paper: none chosen');
  await press('UCE Mathematics 2025, Paper 1 · Maple practice', 'radio');
};

it('keeps a draft as the teacher chooses, then sets the paper for the class', async () => {
  await open();
  expect(screen.queryByRole('tab', { name: 'Guidance' })).toBeNull();
  await choosePaper();
  await pause();
  expect(mockApi.POST).toHaveBeenCalledTimes(1);
  expect(mockApi.POST.mock.calls[0][1].body).toMatchObject({ title: 'UCE Mathematics 2025, Paper 1', is_published: false, paper: { id: 61, timed: true }, builder_config: { school_class_ids: [49] } });
  expect(mockParams).toHaveBeenCalledWith({ assignment: '198', copy: undefined });
  await press('How they take it: Timed mock, 2 h 30 min');
  await press('At any time until it closes', 'radio');
  await review();
  await press('Publish activity');
  expect(mockApi.POST).toHaveBeenCalledTimes(1);
  expect(mockApi.PATCH).toHaveBeenLastCalledWith(expect.any(String), { params: { path: { id: 198 } }, body: expect.objectContaining({ is_published: true, due_at: '2027-01-02T10:00:00.000Z', paper: { id: 61, timed: false, opens_at: '2027-01-02T06:00:00.000Z' } }) });
  expect(screen.getByText('Published. Learners can start it on Sat, 2 Jan at 9:00 AM.')).toBeTruthy();
});

it('says why the paper can’t be set yet, and sends nothing', async () => {
  await open();
  await review();
  expect(screen.getByText('2 things are missing before you can publish.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Publish activity' }).props.accessibilityState.disabled).toBe(true);
});

it('changes a set paper only when its teacher publishes, for every class that has it', async () => {
  await open({ editing: 198, forClass: null });
  await press('Open from and until: Sat, 2 Jan, 9:00 AM to 1:00 PM');
  await press(/^Closes: /);
  await press('Closes, time: 1:00 PM');
  await press('2:00 PM', 'radio');
  await pause();
  expect(mockApi.PATCH).not.toHaveBeenCalled();
  await review();
  await press('Publish changes');
  expect(mockApi.PATCH.mock.calls[0][1].body).toMatchObject({ due_at: '2027-01-02T11:00:00.000Z', builder_config: { class_ids: [5], school_class_ids: [49, 77] } });
});

it('starts a copy with the same paper and new times', async () => {
  await open({ copying: 198, forClass: null });
  expect(screen.getByDisplayValue('Mock (Copy)')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Past paper: UCE Mathematics 2025, Paper 1 · Maple practice' })).toBeTruthy();
});

it('opens the activity’s own form for another type', async () => {
  await open();
  await press('Activity type: Past-paper practice');
  await press('Case study', 'radio');
  expect(mockPush).toHaveBeenCalledWith('/teach/assignments/new?type=integration');
});

it('uploads a paper of the teacher’s own for the class, once it says which paper it is', async () => {
  const file = { uri: 'blob:1', name: 'uce-2023.pdf', type: 'application/pdf' };
  mockPick.mockResolvedValue([file]);
  mockPostFile.mockResolvedValue({ id: 'f1' });
  await open();
  await press('Upload a past paper');
  expect(screen.getByRole('button', { name: 'Who it is for: S1 Mathematics' })).toBeTruthy();
  await press('Upload paper');
  expect(screen.getByText('Enter the year of the paper, from 1980 to 2027.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Year'), '2023');
  await fireEvent.changeText(screen.getByLabelText('Which paper'), 'Paper 1');
  await fireEvent.changeText(screen.getByLabelText('Time in minutes'), '150');
  await fireEvent.changeText(screen.getByLabelText('Total marks'), '100');
  await press('Upload paper');
  expect(screen.getByText('Choose the paper’s file.')).toBeTruthy();
  await press('Choose file');
  await press('Upload paper');
  expect(mockPostFile).toHaveBeenCalledWith('/api/v1/teacher/library/files/', { title: 'UCE Mathematics 2023 Paper 1', content_type: 'mock_exam', paper_class_id: '49', paper_kind: 'national', paper_year: '2023', paper_name: 'Paper 1', paper_minutes: '150', paper_marks: '100' }, file);
  expect(screen.queryByText('Papers you have added')).toBeNull();
});
