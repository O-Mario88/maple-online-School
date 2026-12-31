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

/** What the page does when it is looked at again: expo-router calls it on every focus. */
let mockFocus: () => void = () => undefined;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => {
    mockFocus = effect;
  },
}));

// eslint-disable-next-line import/first -- load after the mocks
import type { LearnerActivity } from '@/features/learner/subjects/activity';
// eslint-disable-next-line import/first -- load after the mocks
import { emptyDraft } from './activity-page';
// eslint-disable-next-line import/first -- load after the mocks
import { useLiveActivity } from './useLiveActivity';

const READ = '/api/v1/learner/subjects/{key}/activities/{activity}/';
const criterion = { id: 1, position: 1, name: 'Calculations', competency_id: null, competency: '', evidence: '', descriptors: { further_practice: '', developing: '', demonstrating: '' }, max_marks: 6, second_part: false, part: '' as const, aspect: '' as const };

const answer = (over: { kind?: 'integration' | 'practical'; attempt?: Partial<NonNullable<LearnerActivity['attempt']>> | null; second?: boolean; squad?: LearnerActivity['squad']; plan?: LearnerActivity['follow_up_plan'] } = {}): LearnerActivity => ({
  activity: {
    id: 31, kind: over.kind ?? 'integration', construct: null, has_second_part: true, total_marks: 20, situation: null, hero_picture: '', learning_goals: [], discussion: 'open', guidance_draft: null, settings: null, teacher_guide: null, form: null, format: '', follow_up_rule: null, reading: null, video: null, task_details: [], follow_up_only: false, project: null, practical: null,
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
          started_at: '2026-12-20T08:00:00Z', saved_at: '2026-12-20T08:00:00Z', submitted_at: null, assessment: null, handed_in: [], second_response: '', second_handed_in_at: null, work: null, second_answers: [], files: [],
          ...over.attempt,
        },
  guidance: null,
  teacher: null,
  squad: over.squad ?? null,
  follow_up_plan: over.plan ?? null,
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function ready(first: LearnerActivity) {
  mockApi.GET.mockImplementation(async (path: string) => (path === READ ? { data: first } : { data: { results: [] } }));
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

  it('reads the work again when another device saved first, so the next save knows of it, and hands nothing in', async () => {
    const { hook, page } = await ready(answer({ attempt: { revision: 4 } }));
    mockApi.PUT.mockResolvedValue({ error: { code: 'stale_revision', detail: 'You changed this work on another device. Reload it, then save again.' } });
    const theirs = answer({ attempt: { revision: 6, understanding: '' } });
    mockApi.GET.mockImplementation(async (path: string) => (path === READ ? { data: theirs } : { data: { results: [] } }));

    let said = '';
    await act(async () => {
      await page.actions.handIn(emptyDraft(1)).catch((e: Error) => (said = e.message));
    });
    expect(said).toContain('Check them, then save again.');
    expect(mockApi.POST).not.toHaveBeenCalled();

    mockApi.PUT.mockResolvedValue({ data: answer({ attempt: { revision: 7 } }) });
    const now = hook.result.current;
    if (now.state !== 'ready') throw new Error(now.state);
    await act(async () => now.actions.save(emptyDraft(1)));
    expect(callsTo(mockApi.PUT, '/attempt/')[1][1].params.header).toEqual({ 'If-Match': '"6"' });
  });

  it('keeps the server’s own words when the other device’s work cannot be read', async () => {
    const { page } = await ready(answer({ attempt: { revision: 4 } }));
    mockApi.PUT.mockResolvedValue({ error: { code: 'stale_revision', detail: 'You changed this work on another device. Reload it, then save again.' } });
    mockApi.GET.mockResolvedValue({ error: { detail: 'No connection.' } });
    await expect(act(async () => page.actions.save(emptyDraft(1)))).rejects.toThrow('Reload it, then save again.');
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

  it('sends no message where there is no discussion, and offers no report it cannot keep', async () => {
    const { page } = await ready(answer());

    await expect(page.actions.post('Hello', null)).rejects.toThrow('This activity has no discussion.');
    expect(page.actions.reportProblem).toBeNull();
    expect(page.actions.reportResource).toBeNull();
    expect(mockApi.POST).not.toHaveBeenCalled();
  });

  it('tells the teacher a resource was opened, once a day, and what kept the learner from it', async () => {
    const EVENTS = '/api/v1/learner/study-recommendations/{rec}/events/';
    mockApi.POST.mockResolvedValue({ data: {} });
    const plan: LearnerActivity['follow_up_plan'] = { message: '', skill: null, items: [{ kind: 'video', title: 'Understanding Percentage Profit', on: '2026-12-26', status: 'scheduled', minutes: 8, target: 'v-1', study: 12 }] };
    const { page } = await ready(answer({ attempt: { status: 'assessed', submissions: 1 }, plan }));

    page.actions.openedStudy(12);
    await page.actions.reportResource?.('Understanding Percentage Profit', 'It does not play. ');

    const sent = callsTo(mockApi.POST, '/events/');
    expect(sent.map(([path, options]) => [path, options.params.path.rec, options.body.kind, options.body.note])).toEqual([
      [EVENTS, 12, 'opened', undefined],
      [EVENTS, 12, 'broken_link', 'It does not play.'],
    ]);
  });

  it('reads the plan again when the learner comes back to the page, and leaves work still being written alone', async () => {
    const item = { kind: 'exercise' as const, title: 'Profit and Loss Exercise', on: '2026-12-28', status: 'scheduled' as const, minutes: 10, target: '7', study: 12 };
    const plan = (status: 'scheduled' | 'completed'): LearnerActivity['follow_up_plan'] => ({ message: '', skill: null, items: [{ ...item, status }] });
    const { hook } = await ready(answer({ attempt: { status: 'assessed', submissions: 1 }, plan: plan('scheduled') }));
    mockApi.GET.mockImplementation(async (path: string) => (path === READ ? { data: answer({ attempt: { status: 'assessed', submissions: 1 }, plan: plan('completed') }) } : { data: { results: [] } }));

    await act(async () => mockFocus());
    await waitFor(() => expect(hook.result.current.state === 'ready' && hook.result.current.view.followUp?.items[0].state).toBe('completed'));

    await ready(answer({ attempt: { revision: 4 } }));
    mockApi.GET.mockClear();
    await act(async () => mockFocus());
    expect(mockApi.GET).not.toHaveBeenCalled();
  });

  it('says so when a report did not reach the teacher', async () => {
    mockApi.POST.mockResolvedValue({ error: { code: 'invalid', detail: 'The note is too long.' } });
    const plan: LearnerActivity['follow_up_plan'] = { message: '', skill: null, items: [{ kind: 'book', title: 'Business Arithmetic', on: '', status: 'scheduled', minutes: 15, target: 'b-1', study: 12 }] };
    const { page } = await ready(answer({ attempt: { status: 'assessed', submissions: 1 }, plan }));

    await expect(page.actions.reportResource?.('Business Arithmetic', 'x')).rejects.toThrow('The note is too long.');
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

const TALK = '/api/v1/learner/subjects/{key}/activities/{activity}/discussion/';
const SAY = '/api/v1/learner/subjects/{key}/activities/{activity}/discussion/messages/';
const REPORT = '/api/v1/learner/squads/{slug}/reports/';
const squad = (closed = '') => ({ slug: 's1-maths', name: 'Business Arithmetic', members: 5, faces: [], discussion_closed: closed });
const said = (id: number, text: string) => ({ id, author: 'Amina N.', photo: '', teacher: false, mine: false, sent_at: '2026-12-24T12:12:00Z', text, replies: [] });
const talk = (texts: string[], writeClosed = '') => ({ squad: squad(), closed: '', write_closed: writeClosed, pinned: null, messages: texts.map((t, i) => said(i + 1, t)), members: [] });

/** The page with a squad whose discussion the server answers with each of threads in turn (the last one from then on). */
async function discussing(first: LearnerActivity, threads: ReturnType<typeof talk>[]) {
  let read = 0;
  mockApi.GET.mockImplementation(async (path: string) => {
    if (path === READ) return { data: first };
    if (path === TALK) return { data: threads[Math.min(read++, threads.length - 1)] };
    return { data: {} };
  });
  const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });
  await waitFor(() => expect(hook.result.current.state).not.toBe('loading'));
  const page = hook.result.current;
  if (page.state !== 'ready') throw new Error(`the page is ${page.state}`);
  return { hook, page };
}

describe('the squad’s discussion with the API behind it', () => {
  it('reads the discussion once the server says it is open to the learner', async () => {
    const { page } = await discussing(answer({ squad: squad() }), [talk(['I’d switch to maize.'])]);

    expect(callsTo(mockApi.GET, 'discussion/')).toHaveLength(1);
    expect(callsTo(mockApi.GET, 'discussion/')[0][1]).toEqual({ params: { path: { key: 'class-49', activity: 31 } } });
    expect(page.view.discussion?.closed).toBe('');
    expect(page.view.discussion?.messages.map((m) => m.text)).toEqual(['I’d switch to maize.']);
  });

  it('does not ask for a discussion the server keeps closed, and has no report to make of it', async () => {
    const { page } = await discussing(answer({ squad: squad('Discussion opens after submission') }), [talk([])]);

    expect(callsTo(mockApi.GET, 'discussion/')).toHaveLength(0);
    expect(page.view.discussion?.closed).toBe('Discussion opens after submission');
    expect(page.actions.reportProblem).toBeNull();
    await expect(page.actions.post('Hello', null)).rejects.toThrow('Discussion opens after submission');
    expect(mockApi.POST).not.toHaveBeenCalled();
  });

  it('does not ask for a discussion where there is no squad', async () => {
    const { page } = await ready(answer());

    expect(callsTo(mockApi.GET, 'discussion/')).toHaveLength(0);
    expect(page.view.discussion).toBeNull();
    expect(page.actions.reportProblem).toBeNull();
  });

  it('keeps the work on the page when the discussion cannot be read, and says so in the discussion, never drawing it as empty', async () => {
    mockApi.GET.mockImplementation(async (path: string) => (path === READ ? { data: answer({ squad: squad() }) } : { error: { detail: 'Something went wrong. Please try again.' } }));
    const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });
    await waitFor(() => {
      const now = hook.result.current;
      expect(now.state === 'ready' ? now.view.discussion?.waiting?.text : '').toBe('Something went wrong. Please try again.');
    });

    const now = hook.result.current;
    if (now.state !== 'ready') throw new Error(`the page is ${now.state}`);
    expect(now.view.title).toBe('Starting a School Business');
    expect(now.view.discussion?.waiting?.retry).toEqual(expect.any(Function));
    const reads = callsTo(mockApi.GET, 'discussion/').length;
    await act(async () => {
      now.view.discussion?.waiting?.retry?.();
    });
    await waitFor(() => expect(callsTo(mockApi.GET, 'discussion/').length).toBeGreaterThan(reads));
  });

  it('shows the work while the discussion is still being read', async () => {
    mockApi.GET.mockImplementation((path: string) => (path === READ ? Promise.resolve({ data: answer({ squad: squad() }) }) : new Promise(() => {})));
    const hook = await renderHook(() => useLiveActivity('class-49', 31), { wrapper });
    await waitFor(() => expect(hook.result.current.state).toBe('ready'));

    const now = hook.result.current;
    expect(now.state === 'ready' ? now.view.discussion?.waiting : null).toEqual({ text: 'Loading the discussion', retry: null });
  });

  it('sends a message with the one it answers, then shows the thread as the server now has it', async () => {
    mockApi.POST.mockResolvedValue({ data: said(2, 'Same here.') });
    const { hook, page } = await discussing(answer({ squad: squad() }), [talk(['I’d switch to maize.']), talk(['I’d switch to maize.', 'Same here.'])]);

    await act(async () => {
      await page.actions.post('  Same here.  ', 1);
    });

    expect(callsTo(mockApi.POST, 'discussion/messages/')).toEqual([[SAY, { params: { path: { key: 'class-49', activity: 31 } }, body: { text: 'Same here.', reply_to: 1 } }]]);
    await waitFor(() => {
      const now = hook.result.current;
      expect(now.state === 'ready' ? now.view.discussion?.messages.map((m) => m.text) : []).toEqual(['I’d switch to maize.', 'Same here.']);
    });
  });

  it('gives the page the server’s words when a message is held back, and shows nothing as sent', async () => {
    mockApi.POST.mockResolvedValue({ error: { code: 'held_back', detail: 'Phone numbers and email addresses are hidden to keep everyone safe.' } });
    const { hook, page } = await discussing(answer({ squad: squad() }), [talk([])]);

    await expect(page.actions.post('Call me on 0772 123 456', null)).rejects.toThrow('Phone numbers and email addresses are hidden to keep everyone safe.');

    const now = hook.result.current;
    expect(now.state === 'ready' ? now.view.discussion?.messages : null).toEqual([]);
  });

  it('reports a problem in the discussion to the class’s teacher through the squad’s reports', async () => {
    mockApi.POST.mockResolvedValue({ data: { id: 4, notified: true } });
    const { page } = await discussing(answer({ squad: squad() }), [talk([])]);

    await act(async () => {
      await page.actions.reportProblem?.('  Someone is being unkind.  ');
    });

    expect(mockApi.POST).toHaveBeenCalledWith(REPORT, { params: { path: { slug: 's1-maths' } }, body: { reason: 'Someone is being unkind.' } });
  });

  it('tells the learner when a report reached nobody', async () => {
    mockApi.POST.mockResolvedValue({ data: { id: 4, notified: false } });
    const { page } = await discussing(answer({ squad: squad() }), [talk([])]);

    await expect(page.actions.reportProblem?.('Someone is being unkind.')).rejects.toThrow('Your report is saved. This squad has no teacher looking after it yet, so tell a teacher or a parent too.');
  });
});
