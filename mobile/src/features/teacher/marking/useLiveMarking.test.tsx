/**
 * The marking workspace with the Go API behind it: the queue and the open learner's work are read from it, each
 * control sends what the server expects, and what the server refuses reaches the page in the server's words.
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
import { activity, type ApiAttempt, type ApiIndependence, type ApiPlanView, type ApiQueue, assessed, attempt, BOOK, comparison, followUp, independence, outcomeMeasures, plan, planView, queue, row, TASK } from './marking-live.fixtures';
// eslint-disable-next-line import/first -- load after the mocks
import { useLiveMarking } from './useLiveMarking';

const QUEUE = '/api/v1/activities/{id}/submissions/';
const WORK = '/api/v1/activities/attempts/{id}/';
const PLAN = '/api/v1/activities/attempts/{id}/follow-up-plan/';
const INDEPENDENCE = '/api/v1/activities/attempts/{id}/independence/';

const rows = () => [
  row({ learner: 1, name: 'Amina', status: 'assessed', attempt_id: 31, score: 8, max: 9 }),
  row({ learner: 2, name: 'Joel', status: 'awaiting', attempt_id: 32 }),
  row({ learner: 3, name: 'Ruth', status: 'not_handed_in', attempt_id: null, submissions: 0, submitted_at: null }),
];

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** The API answering the queue and each learner's work by the attempt asked for. */
function serve(q: ApiQueue, works: Readonly<Record<number, ApiAttempt>>, plans: Readonly<Record<number, ApiPlanView>> = {}, measures: Readonly<Record<number, ApiIndependence>> = {}) {
  mockApi.GET.mockImplementation(async (path: string, init: { params: { path: { id: number } } }) => {
    if (path === QUEUE) return { data: q };
    if (path === PLAN) return plans[init.params.path.id] ? { data: plans[init.params.path.id] } : { error: { code: 'invalid', detail: 'A follow-up is planned from assessed work.' } };
    if (path === INDEPENDENCE) return measures[init.params.path.id] ? { data: measures[init.params.path.id] } : { error: { code: 'unavailable', detail: 'Not now.' } };
    if (path === WORK) return works[init.params.path.id] ? { data: works[init.params.path.id] } : { error: { code: 'not_found', detail: 'Not found.' } };
    return { data: {} };
  });
}

async function ready(q: ApiQueue, works: Readonly<Record<number, ApiAttempt>>, learner?: string, plans: Readonly<Record<number, ApiPlanView>> = {}, measures: Readonly<Record<number, ApiIndependence>> = {}) {
  serve(q, works, plans, measures);
  const hook = await renderHook(() => useLiveMarking(18, learner), { wrapper });
  await waitFor(() => {
    const now = hook.result.current;
    expect(now.state === 'ready' ? now.view.open?.submission !== null || now.view.open?.row.submitted === null : now.state !== 'loading').toBe(true);
  });
  const page = () => {
    const now = hook.result.current;
    if (now.state !== 'ready') throw new Error(`the page is ${now.state}`);
    return now;
  };
  return { hook, page };
}

const callsTo = (method: jest.Mock, ending: string) => method.mock.calls.filter(([path]) => String(path).endsWith(ending));

afterEach(() => Object.values(mockApi).forEach((m) => m.mockReset()));

describe('the marking workspace with the API behind it', () => {
  it('opens on the first learner whose work waits to be marked, and reads that work', async () => {
    const { page } = await ready(queue(rows()), { 32: attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>) });

    expect(page().view.queue.map((r) => r.status)).toEqual(['assessed', 'awaiting', 'not_handed_in']);
    expect(page().view.open?.row.name).toBe('Joel');
    expect(page().view.open?.submission?.working.lines).toHaveLength(3);
    expect(callsTo(mockApi.GET, 'attempts/{id}/')[0][1]).toEqual({ params: { path: { id: 32 } } });
  });

  it('opens the learner the address names, and another when the teacher chooses one', async () => {
    const { hook, page } = await ready(queue(rows()), { 31: assessed([3, 5], { id: 31, learner: 1 } as Partial<ApiAttempt>), 32: attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>) }, '1');

    expect(page().view.open?.row.name).toBe('Amina');
    expect(page().view.open?.assessment?.criteria.map((c) => c.marks)).toEqual([3, 5]);
    await act(async () => page().actions.open('3'));
    await waitFor(() => expect(hook.result.current.state === 'ready' && hook.result.current.view.open?.row.name).toBe('Ruth'));
    expect(page().view.open?.submission).toBeNull();
  });

  it('is somewhere else for work this page does not mark', async () => {
    serve({ activity: { ...activity, kind: 'practical' }, results: [], assistant: false }, {});
    const hook = await renderHook(() => useLiveMarking(18), { wrapper });

    await waitFor(() => expect(hook.result.current.state).toBe('elsewhere'));
  });

  it('says so when the activity cannot be read, in the server’s words', async () => {
    mockApi.GET.mockResolvedValue({ error: { code: 'not_found', detail: 'Not found.' } });
    const hook = await renderHook(() => useLiveMarking(18), { wrapper });

    await waitFor(() => expect(hook.result.current.state).toBe('failed'));
    expect(hook.result.current).toMatchObject({ message: 'Not found.' });
  });

  it('asks for a suggestion once as waiting work is opened, and marks on when none comes', async () => {
    const work = attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>);
    mockApi.POST.mockResolvedValue({ error: { code: 'no_assistant', detail: 'No marking assistant is set up.' } });
    const { page } = await ready({ ...queue(rows()), assistant: true }, { 32: work });

    await waitFor(() => expect(callsTo(mockApi.POST, 'attempts/{id}/suggestion/')).toHaveLength(1));
    expect(callsTo(mockApi.POST, 'attempts/{id}/suggestion/')[0][1]).toEqual({ params: { path: { id: 32 } } });
    expect(page().view.open?.assessment).toBeNull();
    expect(page().actions.draftFeedback).toBeNull();
  });

  it('asks for nothing where no assistant is set up', async () => {
    await ready(queue(rows()), { 32: attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>) });
    expect(mockApi.POST).not.toHaveBeenCalled();
  });

  it('highlights a line keeping its mark, and moves a mark from none to a tick keeping its highlight', async () => {
    const work = attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>);
    mockApi.PUT.mockResolvedValue({ data: work });
    const { page } = await ready(queue(rows()), { 32: work });

    await act(async () => page().actions.highlight('solve.0:1'));
    await act(async () => page().actions.mark('solve.0:0'));

    const sent = callsTo(mockApi.PUT, 'attempts/{id}/working/').map(([, init]) => init);
    expect(sent[0]).toEqual({ params: { path: { id: 32 } }, body: { part: 'solve.0', line: 1, highlighted: false, mark: 'cross' } });
    expect(sent[1]).toEqual({ params: { path: { id: 32 } }, body: { part: 'solve.0', line: 0, highlighted: false, mark: 'tick' } });
  });

  it('adds a comment to the line it was written on', async () => {
    const work = attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>);
    mockApi.POST.mockResolvedValue({ data: work });
    const { page } = await ready(queue(rows()), { 32: work });

    await act(async () => page().actions.comment('solve.1:0', 'Say why.'));

    expect(callsTo(mockApi.POST, 'working/comments/')[0][1]).toEqual({ params: { path: { id: 32 } }, body: { part: 'solve.1', line: 0, text: 'Say why.' } });
  });

  it('marks the work with a mark and a level for each criterion, then reads the queue again', async () => {
    const work = attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>);
    mockApi.POST.mockResolvedValue({ data: assessed([3, 4], { id: 32, learner: 2 } as Partial<ApiAttempt>) });
    const { hook, page } = await ready(queue(rows()), { 32: work });
    const reads = callsTo(mockApi.GET, 'submissions/').length;

    await act(async () => page().actions.assess({ marks: [3, 4], levels: ['demonstrating', 'developing'], feedback: 'Well argued.', outcome: 'assessed' }));

    expect(callsTo(mockApi.POST, 'attempts/{id}/assessment/')[0][1]).toMatchObject({ params: { path: { id: 32 } }, body: { outcome: 'assessed', feedback: 'Well argued.', criteria: [{ criterion_id: 53, level: 'demonstrating', marks: 3 }, { criterion_id: 55, level: 'developing', marks: 4 }] } });
    await waitFor(() => expect(callsTo(mockApi.GET, 'submissions/').length).toBeGreaterThan(reads));
    await waitFor(() => expect(hook.result.current.state === 'ready' && hook.result.current.view.open?.assessment?.released).toBe(true));
  });

  it('sends a correction to the correction’s own address with its kind', async () => {
    const work = assessed([3, 4], { id: 31, learner: 1 } as Partial<ApiAttempt>);
    mockApi.POST.mockResolvedValue({ data: work });
    const { page } = await ready(queue(rows()), { 31: work }, '1');

    await act(async () => page().actions.correct({ reason: 'Marking error', explanation: 'Miscounted.', marks: [3, 5], levels: ['demonstrating', 'developing'] }));

    expect(callsTo(mockApi.POST, 'assessment/correction/')[0][1]).toMatchObject({ params: { path: { id: 31 } }, body: { kind: 'marking_error', reason: 'Miscounted.' } });
  });

  it('rejects with the server’s words when an action is refused', async () => {
    const work = attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>);
    mockApi.POST.mockResolvedValue({ error: { code: 'invalid', detail: 'Choose a level for every criterion.' } });
    const { page } = await ready(queue(rows()), { 32: work });

    await expect(page().actions.assess({ marks: [3, 4], levels: ['demonstrating', 'developing'], feedback: '', outcome: 'assessed' })).rejects.toThrow('Choose a level for every criterion.');
  });

  it('cancels one follow-up, or every one still outstanding, each with the reason', async () => {
    const followUp = (id: number, status: string) => ({ id, purpose: 'transfer', activity: { id: 19, title: 'Stocking the school canteen', kind: 'integration' }, source: 'teacher', opens_at: '2026-12-26T08:00:00+03:00', due_at: '2026-12-30T23:59:00+03:00', status, completed_at: null, result: null, source_attempt_id: 31, attempt_id: null, cancelled_at: null, cancel_reason: '' });
    const work = assessed([3, 4], { id: 31, learner: 1, follow_ups: [followUp(7, 'scheduled'), followUp(8, 'completed'), followUp(9, 'missed')] } as unknown as Partial<ApiAttempt>);
    mockApi.POST.mockResolvedValue({ data: work });
    const { page } = await ready(queue(rows()), { 31: work }, '1');

    await act(async () => page().actions.cancel('7', { reason: 'Duplicate intervention', scope: 'one' }));
    expect(callsTo(mockApi.POST, 'follow-ups/{id}/cancel/').map(([, init]) => init)).toEqual([{ params: { path: { id: 7 } }, body: { reason: 'Duplicate intervention' } }]);

    mockApi.POST.mockClear();
    await act(async () => page().actions.cancel('7', { reason: 'Teacher decision', scope: 'plan' }));
    expect(callsTo(mockApi.POST, 'follow-ups/{id}/cancel/').map(([, init]) => init.params.path.id)).toEqual([7, 9]);
  });

  describe('the follow-up plan', () => {
    const input = {
      intervention: 'Targeted revision',
      kinds: ['Book or textbook', 'Independent reassessment'],
      priority: 'Normal',
      resources: [BOOK, TASK],
      start: '2026-12-26',
      deadline: '2026-12-29',
      reassessment: '2026-12-30',
      retention: '',
      compulsory: true,
      criteria: ['Use the cost as the denominator.'],
      toLearner: 'Read pages 42 to 47.',
      toParent: '',
      notify: ['learner', 'plan'],
    };
    const scheduled = plan({
      status: 'scheduled',
      items: [
        { ref: BOOK, kind: 'book', title: 'Business Arithmetic, pages 42–47', on: '2026-12-29', status: 'scheduled', minutes: 15 },
        { ref: TASK, kind: 'task', title: 'Stocking the school canteen', on: '2026-12-30', status: 'scheduled', minutes: null },
      ],
    });
    const planned = () => assessed([3, 4], { id: 31, learner: 1, follow_up_plan: scheduled, follow_ups: [followUp(9, 'scheduled', { planned: true }), followUp(4, 'scheduled')] } as unknown as Partial<ApiAttempt>);

    it('reads what fits the gap for assessed work only, and offers it on the page', async () => {
      const { page } = await ready(queue(rows()), { 31: assessed([3, 4], { id: 31, learner: 1 } as Partial<ApiAttempt>), 32: attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>) }, '1', { 31: planView() });

      await waitFor(() => expect(page().view.open?.plan?.resources.map((r) => r.id)).toEqual([BOOK, 'exercise:7', 'squad:5', TASK]));

      await act(async () => page().actions.open('2'));
      await waitFor(() => expect(page().view.open?.row.id).toBe('2'));
      expect(callsTo(mockApi.GET, 'follow-up-plan/').map(([, init]) => init.params.path.id)).toEqual([31]);
      expect(page().view.open?.plan).toBeNull();
    });

    it('keeps a draft with the server, which reaches nobody, and schedules the plan at its own address', async () => {
      const work = assessed([3, 4], { id: 31, learner: 1 } as Partial<ApiAttempt>);
      mockApi.PUT.mockResolvedValue({ data: planView({ plan: plan() }) });
      mockApi.POST.mockResolvedValue({ data: { ...work, follow_up_plan: scheduled } });
      const { page } = await ready(queue(rows()), { 31: work }, '1', { 31: planView() });
      await waitFor(() => expect(page().view.open?.plan).not.toBeNull());

      await act(async () => page().actions.saveDraft?.(input));
      const [, kept] = callsTo(mockApi.PUT, 'follow-up-plan/')[0];
      expect(kept.params.path.id).toBe(31);
      expect(kept.body).toMatchObject({ resources: [BOOK, TASK], starts_on: '2026-12-26', retention_on: null, notices: ['notify_learner', 'learning_plan'] });
      await waitFor(() => expect(page().view.open?.plan?.kept?.priority).toBe('High'));

      await act(async () => page().actions.schedule(input));
      const [, sent] = callsTo(mockApi.POST, 'follow-up-plan/schedule/')[0];
      expect(sent.params.path.id).toBe(31);
      expect(sent.body).toMatchObject({ subtopic: 'Percentage profit', kinds: ['book', 'independent_reassessment'], reassess_on: '2026-12-30' });
      await waitFor(() => expect(page().view.open?.followUps.map((f) => f.id)).toEqual([`plan:${BOOK}`, `plan:${TASK}`]));
    });

    it('moves an item of the plan by its name in the plan, and a follow-up scheduled on its own at its own address', async () => {
      mockApi.POST.mockResolvedValue({ data: planned() });
      const { page } = await ready(queue(rows()), { 31: planned() }, '1', { 31: planView({ plan: scheduled }) });

      await act(async () => page().actions.reschedule(`plan:${BOOK}`, '2026-12-31'));
      expect(callsTo(mockApi.POST, 'follow-up-plans/{id}/reschedule/').map(([, init]) => init)).toEqual([{ params: { path: { id: 5 } }, body: { ref: BOOK, on: '2026-12-31' } }]);

      await act(async () => page().actions.reschedule('4', '2027-01-08'));
      expect(callsTo(mockApi.POST, 'follow-ups/{id}/reschedule/').map(([, init]) => init)).toEqual([{ params: { path: { id: 4 } }, body: { on: '2027-01-08' } }]);
    });

    it('cancels one item of the plan, or the whole plan with every other follow-up still outstanding', async () => {
      mockApi.POST.mockResolvedValue({ data: planned() });
      const { page } = await ready(queue(rows()), { 31: planned() }, '1', { 31: planView({ plan: scheduled }) });

      await act(async () => page().actions.cancel(`plan:${TASK}`, { reason: 'Incorrect resource assigned', scope: 'one' }));
      expect(callsTo(mockApi.POST, 'follow-up-plans/{id}/cancel/').map(([, init]) => init)).toEqual([{ params: { path: { id: 5 } }, body: { reason: 'Incorrect resource assigned', ref: TASK } }]);
      expect(callsTo(mockApi.POST, 'follow-ups/{id}/cancel/')).toEqual([]);

      mockApi.POST.mockClear();
      await act(async () => page().actions.cancel(`plan:${BOOK}`, { reason: 'Teacher decision', scope: 'plan' }));
      expect(callsTo(mockApi.POST, 'follow-up-plans/{id}/cancel/').map(([, init]) => init)).toEqual([{ params: { path: { id: 5 } }, body: { reason: 'Teacher decision' } }]);
      expect(callsTo(mockApi.POST, 'follow-ups/{id}/cancel/').map(([, init]) => init.params.path.id)).toEqual([4]);
    });
  });

  describe('learning independence', () => {
    const measures = independence([outcomeMeasures(55, 'Calculate profit and loss.', { own: [3, 5] })]);

    it('reads the learner’s measures for the work that is open', async () => {
      const { page } = await ready(queue(rows()), { 31: assessed([3, 5], { id: 31, learner: 1 } as Partial<ApiAttempt>) }, '1', { 31: planView() }, { 31: measures });

      await waitFor(() => expect(page().view.open?.independence).not.toBeNull());
      expect(page().view.open?.independence?.measures[0]).toMatchObject({ short: 'Independent problem-solving', done: 3, of: 5 });
      expect(callsTo(mockApi.GET, 'independence/')[0][1]).toEqual({ params: { path: { id: 31 } } });
    });

    it('leaves the work to be marked where the measures cannot be read', async () => {
      const { page } = await ready(queue(rows()), { 32: attempt({ id: 32, learner: 2 } as Partial<ApiAttempt>) });

      await waitFor(() => expect(callsTo(mockApi.GET, 'independence/').length).toBeGreaterThan(0));
      expect(page().view.open?.submission).not.toBeNull();
      expect(page().view.open?.independence).toBeNull();
      expect(page().actions.assess).toEqual(expect.any(Function));
    });
  });

  describe('the improvement results', () => {
    const compared = (more: Record<string, unknown> = {}) =>
      assessed([3, 5], { id: 31, learner: 1, follow_ups: [followUp(6, 'completed', { comparison: comparison([8, 9, 89, 'exam'], [9, 9, 100, 'exam']), ...more })] } as unknown as Partial<ApiAttempt>);

    it('records the teacher’s decision on the follow-up that was compared, by the server’s name for it', async () => {
      mockApi.POST.mockResolvedValue({ data: compared({ decision: 'continue_intervention', decided_at: '2026-12-31T10:00:00+03:00' }) });
      const { page } = await ready(queue(rows()), { 31: compared() }, '1', { 31: planView() });
      expect(page().view.open?.improvement?.overall).toEqual({ original: 89, followUp: 100 });
      expect(page().view.open?.decision).toBe('');

      await act(async () => page().actions.decide?.('Continue intervention'));

      expect(callsTo(mockApi.POST, 'follow-ups/{id}/decision/').map(([, init]) => init)).toEqual([{ params: { path: { id: 6 } }, body: { decision: 'continue_intervention' } }]);
      await waitFor(() => expect(page().view.open?.decision).toBe('Continue intervention'));
    });

    it('says what the server refuses in the server’s words', async () => {
      mockApi.POST.mockResolvedValue({ error: { code: 'invalid', detail: 'A decision is already recorded for this follow-up.' } });
      const { page } = await ready(queue(rows()), { 31: compared() }, '1', { 31: planView() });

      await expect(act(async () => page().actions.decide?.('Confirm proficiency'))).rejects.toThrow('A decision is already recorded for this follow-up.');
    });
  });
});
