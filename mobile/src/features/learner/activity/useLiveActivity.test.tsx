/**
 * The activity page with the Go API behind it: a save starts the work when there is none and then sends the steps,
 * a hand-in saves first, the second part goes to its own address, and what the server refuses reaches the page in
 * the server's words. Nothing is shown as saved or handed in that the server did not take.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockApi = { GET: jest.fn(), POST: jest.fn(), PUT: jest.fn(), PATCH: jest.fn(), DELETE: jest.fn() };
// Read when a call is made, not when the module is mocked: the mock is hoisted above mockApi.
jest.mock('@/lib/api/client', () => ({
  get api() {
    return mockApi;
  },
  session: { fetch: jest.fn() },
  API_URL: 'http://api.test',
}));

// eslint-disable-next-line import/first -- load after the mocks
import type { LearnerActivity } from '@/features/learner/subjects/activity';
// eslint-disable-next-line import/first -- load after the mocks
import { emptyDraft } from './activity-page';
// eslint-disable-next-line import/first -- load after the mocks
import { useLiveActivity } from './useLiveActivity';

const READ = '/api/v1/learner/subjects/{key}/activities/{activity}/';
const criterion = { id: 1, position: 1, name: 'Calculations', competency_id: null, competency: '', evidence: '', descriptors: { further_practice: '', developing: '', demonstrating: '' }, max_marks: 6, second_part: false };

const answer = (over: { kind?: 'integration' | 'practical'; attempt?: Partial<NonNullable<LearnerActivity['attempt']>> | null; second?: boolean } = {}): LearnerActivity => ({
  activity: {
    id: 31, kind: over.kind ?? 'integration', construct: null, has_second_part: true, total_marks: 20, situation: null, hero_picture: '', learning_goals: [], follow_up_only: false, project: null, practical: null,
    second_part: over.second ? { prompt: 'Transport rose.', teacher_notes: '', detail: null } : null,
    title: 'Starting a School Business', framing: '', class_level_id: 11, class_name: 'S1', subject_id: 4, subject_name: 'Mathematics', term_id: null, term_name: '', scenario: 'Maize or beans?', supporting_info: '',
    tasks: ['Recommend one option.'], expected_output: '', materials: '', minutes: 45, evidence_kinds: [], teacher_notes: '', origin: 'maple', school_id: null, school_name: '', author_name: '', allow_revision: true, due_at: null,
    status: 'published', published_at: '2026-12-01T08:00:00Z', updated_at: '2026-12-01T08:00:00Z', outcomes_verified: true, topics: [], outcomes: [], elements: [],
    rubric: { id: 1, title: '', objective: '', origin: 'maple_formative', moderation_status: 'not_moderated', criteria: [criterion], score_grid: null, bases: [] },
  },
  attempt:
    over.attempt === null || over.attempt === undefined
      ? null
      : {
          id: 9, status: 'in_progress', revision: 1, verification: null, understanding: '', plan: '', response: '', evidence: {}, self_assessment: {}, reflection: '', submissions: 0,
          started_at: '2026-12-20T08:00:00Z', saved_at: '2026-12-20T08:00:00Z', submitted_at: null, assessment: null, handed_in: [], second_response: '', second_handed_in_at: null, work: null, second_answers: [],
          ...over.attempt,
        },
  guidance: null,
  teacher: null,
  squad: null,
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function ready(first: LearnerActivity) {
  mockApi.GET.mockImplementation(async (path: string) => (path === READ ? { data: first } : { data: {} }));
  const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });
  await waitFor(() => expect(hook.result.current.state).not.toBe('loading'));
  const page = hook.result.current;
  if (page.state !== 'ready') throw new Error(`the page is ${page.state}`);
  return { hook, page };
}

const callsTo = (method: jest.Mock, ending: string) => method.mock.calls.filter(([path]) => String(path).endsWith(ending));

afterEach(() => Object.values(mockApi).forEach((m) => m.mockReset()));

describe('the activity page with the API behind it', () => {
  it('starts the work on the first save, then saves the steps against the revision the start answered', async () => {
    const draft = { ...emptyDraft(1), understand: { task: 'Choose a crop.', information: '' } };
    mockApi.POST.mockResolvedValue({ data: answer({ attempt: { revision: 1 } }) });
    mockApi.PUT.mockResolvedValue({ data: answer({ attempt: { revision: 2 } }) });
    const { page } = await ready(answer());

    await act(async () => page.actions.save(draft));

    expect(callsTo(mockApi.POST, '/attempt/')).toHaveLength(1);
    const [, sent] = callsTo(mockApi.PUT, '/attempt/')[0];
    expect(sent.params.header).toEqual({ 'If-Match': '"1"' });
    expect(sent.body.work.understand.task).toBe('Choose a crop.');
  });

  it('does not start work that is already started', async () => {
    mockApi.PUT.mockResolvedValue({ data: answer({ attempt: { revision: 5 } }) });
    const { page } = await ready(answer({ attempt: { revision: 4 } }));

    await act(async () => page.actions.save(emptyDraft(1)));

    expect(mockApi.POST).not.toHaveBeenCalled();
    expect(callsTo(mockApi.PUT, '/attempt/')[0][1].params.header).toEqual({ 'If-Match': '"4"' });
  });

  it('saves before it hands in, and hands in under one key', async () => {
    mockApi.PUT.mockResolvedValue({ data: answer({ attempt: { revision: 5 } }) });
    mockApi.POST.mockResolvedValue({ data: answer({ attempt: { revision: 6, status: 'submitted', submissions: 1 } }) });
    const { hook, page } = await ready(answer({ attempt: { revision: 4 } }));

    await act(async () => page.actions.handIn(emptyDraft(1)));

    expect(callsTo(mockApi.PUT, '/attempt/')).toHaveLength(1);
    expect(callsTo(mockApi.POST, '/attempt/submit/')[0][1].params.header).toEqual({ 'Idempotency-Key': 'hand-in-9-1' });
    await waitFor(() => expect(hook.result.current.state === 'ready' && hook.result.current.view.partOneIn).toBe(true));
  });

  it('gives the page the server’s own words when a save is refused, and hands nothing in', async () => {
    mockApi.PUT.mockResolvedValue({ error: { detail: 'This work was changed on another device. Reload to see it.' } });
    const { page } = await ready(answer({ attempt: { revision: 4 } }));

    await expect(act(async () => page.actions.handIn(emptyDraft(1)))).rejects.toThrow('This work was changed on another device. Reload to see it.');

    expect(mockApi.POST).not.toHaveBeenCalled();
  });

  it('saves and hands in the second part at its own address', async () => {
    const first = answer({ second: true, attempt: { revision: 6, status: 'submitted', submissions: 1 } });
    mockApi.PUT.mockResolvedValue({ data: answer({ second: true, attempt: { revision: 7, status: 'submitted', submissions: 1, second_response: 'Beans earn less.' } }) });
    mockApi.POST.mockResolvedValue({ data: answer({ second: true, attempt: { revision: 8, status: 'submitted', submissions: 1, second_handed_in_at: '2026-12-21T09:00:00Z' } }) });
    const { hook, page } = await ready(first);

    await act(async () => page.actions.handInPartTwo([{ text: 'Beans earn less.' }]));

    const [, saved] = callsTo(mockApi.PUT, '/attempt/second-part/')[0];
    expect(saved.body).toEqual({ response: 'Beans earn less.' });
    expect(saved.params.header).toEqual({ 'If-Match': '"6"' });
    expect(callsTo(mockApi.POST, '/attempt/second-part/submit/')[0][1].params.header).toEqual({ 'Idempotency-Key': 'hand-in-9-part-2' });
    await waitFor(() => expect(hook.result.current.state === 'ready' && hook.result.current.view.partTwo?.handedIn).toBe(true));
  });

  it('sends no message while the squad’s discussion is closed, and offers no file or report it cannot keep', async () => {
    const { page } = await ready(answer());

    await expect(page.actions.post('Hello', null)).rejects.toThrow('Your teacher has not opened this discussion yet.');
    expect(page.actions.attach).toBeNull();
    expect(page.actions.reportProblem).toBeNull();
    expect(page.actions.reportResource).toBeNull();
    expect(mockApi.POST).not.toHaveBeenCalled();
  });

  it('reads the learner’s follow-ups once the work is assessed, and not before', async () => {
    const FOLLOW = '/api/v1/learner/subjects/{key}/follow-ups/';
    const assessment = { outcome: 'assessed' as const, corrected: false, feedback: 'Check the transport.', assessed_at: '2026-12-22T09:00:00Z', assessor_name: 'Mr Kato', criteria: [{ criterion_id: 1, level: 'developing' as const, marks: 4, comment: '' }], scores: null, basis_scores: [], bases: null };
    const task = { id: 5, purpose: 'transfer', activity: { id: 32, title: 'Which printer?', kind: 'integration' }, source: { id: 31, title: 'Starting a School Business', kind: 'integration' }, opens_at: '2026-12-23T05:00:00Z', due_at: '2026-12-30T05:00:00Z', status: 'open', completed_at: null, result: null };
    mockApi.GET.mockImplementation(async (path: string) => (path === FOLLOW ? { data: { results: [task] } } : { data: answer({ attempt: { status: 'assessed', submissions: 1, assessment } }) }));
    const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });

    await waitFor(() => expect(hook.result.current.state).toBe('ready'));
    const page = hook.result.current;
    expect(page.state === 'ready' && page.view.results).toMatchObject({ score: 4, max: 6, feedback: 'Check the transport.' });
    expect(page.state === 'ready' && page.view.followUp?.items.map((i) => i.title)).toEqual(['Which printer?']);

    mockApi.GET.mockClear();
    await ready(answer({ attempt: { revision: 4 } }));
    expect(callsTo(mockApi.GET, '/follow-ups/')).toHaveLength(0);
  });

  it('says so when the follow-ups of assessed work cannot be read, and does not show the page as if there were none', async () => {
    const assessment = { outcome: 'assessed' as const, corrected: false, feedback: '', assessed_at: '2026-12-22T09:00:00Z', assessor_name: 'Mr Kato', criteria: [], scores: null, basis_scores: [], bases: null };
    mockApi.GET.mockImplementation(async (path: string) => (path === READ ? { data: answer({ attempt: { status: 'assessed', submissions: 1, assessment } }) } : { error: { detail: 'Try again in a moment.' } }));
    const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });

    await waitFor(() => expect(hook.result.current.state).toBe('failed'));
    expect(hook.result.current).toMatchObject({ message: 'Try again in a moment.' });
  });

  it('leaves a practical to its own page', async () => {
    mockApi.GET.mockResolvedValue({ data: answer({ kind: 'practical' }) });
    const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });

    await waitFor(() => expect(hook.result.current).toEqual({ state: 'elsewhere', kind: 'practical' }));
  });

  it('says why when the activity cannot be read', async () => {
    mockApi.GET.mockResolvedValue({ error: { detail: 'This activity is not one of yours.' } });
    const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });

    await waitFor(() => expect(hook.result.current.state).toBe('failed'));
    expect(hook.result.current).toMatchObject({ message: 'This activity is not one of yours.' });
  });
});
