/**
 * The Study Squads page with the Go API behind it: each control sends what the server expects, nothing is shown as
 * done before the server has stored it, and what the server refuses reaches the page in the server's words.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';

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
import { useLiveSquads } from './useLiveSquads';

const ROOT = '/api/v1/class-squads/';
const setup = { class_active: true, learners_verified: true, moderator: 'Mr Daniel Kato', rules_set: true, reporting: true, server_moderation: true, permissions: true };
const squads = [
  { id: 7, class_id: 49, name: 'Business Arithmetic', subject: 'Mathematics', topic: 'Profit and loss', chat: 'open', people: [], setup },
  { id: 8, class_id: 60, name: 'Forces', subject: 'Physics', topic: 'Forces', chat: 'closed', people: [], setup },
];
const classes = [
  { id: 49, name: 'Senior 1 East', subject: 'Mathematics', own: true, teacher: 'Mr Daniel Kato' },
  { id: 60, name: 'Senior 2', subject: 'Physics', own: false, teacher: 'Ms Ruth Auma' },
];
const settings = { name: 'Business Arithmetic', description: '', objective: '', max_members: 5, starts_on: '2026-12-01', ends_on: null, co_moderator_id: null, co_moderator: '', rules: '', allow_files: false, allow_video: false, allow_group_work: true };
const ANSWERS: Readonly<Record<string, unknown>> = {
  [ROOT]: { squads, classes },
  [`${ROOT}cases/`]: { cases: [] },
  [`${ROOT}tasks/`]: { tasks: [] },
  [`${ROOT}log/`]: { events: [] },
  [`${ROOT}sessions/`]: { sessions: [] },
  [`${ROOT}from-class/`]: { classes: [] },
  [`${ROOT}roster/`]: { class_id: 49, learners: [], topics: [{ id: 11, name: 'Fractions', term: 1, outcomes: [] }], co_moderators: [], rules: '' },
  [`${ROOT}{squad}/`]: { id: 7, outcomes: [], settings, members: [], messages: [] },
  [`${ROOT}{squad}/resources/`]: { resources: [], library: [] },
  [`${ROOT}{squad}/progress/`]: { learners: [] },
  [`${ROOT}{squad}/invitations/`]: { invitations: [] },
  [`${ROOT}{squad}/requests/`]: { requests: [] },
};

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function ready(squad: number | null = null) {
  const hook = await renderHook(() => useLiveSquads(squad), { wrapper });
  await waitFor(() => expect(hook.result.current.state).toBe('ready'));
  return () => {
    const now = hook.result.current;
    if (now.state !== 'ready') throw new Error(`the page is ${now.state}`);
    return now;
  };
}

beforeEach(() => {
  mockApi.GET.mockReset().mockImplementation(async (path: string) => ({ data: ANSWERS[path] }));
  mockApi.POST.mockReset().mockResolvedValue({ data: {} });
  mockApi.PUT.mockReset().mockResolvedValue({ data: {} });
});

describe('the Study Squads page on the Go API', () => {
  it('opens on the first class, and on the class of the squad its address names', async () => {
    expect((await ready())().view.className).toBe('Senior 1 East');
    expect((await ready(8))().view.className).toBe('Senior 2');
  });

  it('offers the squads of the class’s own live classes, and opens them as the teacher shared them', async () => {
    const offer = (session_id: number, class_id: number) => ({ session_id, class_id, title: 'Percentages', started_at: '2026-12-26T07:00:00Z', topic_id: session_id === 3 ? null : 11, came: 3, questions: ['Why?'], groups: [[{ id: 1, name: 'Liam' }, { id: 2, name: 'Sarah' }, { id: 4, name: 'Joy' }]] });
    mockApi.GET.mockImplementation(async (path: string) => ({ data: path === `${ROOT}from-class/` ? { classes: [offer(2, 49), offer(3, 49), offer(4, 60)] } : ANSWERS[path] }));
    const page = await ready();
    expect(page().view.offers.map((o) => [o.session, o.hasTopic])).toEqual([['2', true], ['3', false]]);

    await act(async () => page().actions.openFromClass('2', '', [['1', '4']]));
    expect(mockApi.POST).toHaveBeenCalledWith(`${ROOT}from-class/{session}/`, { params: { path: { session: 2 } }, body: { groups: [[1, 4]] } });
    await act(async () => page().actions.openFromClass('3', 'Fractions', [['1', '2']]));
    expect(mockApi.POST).toHaveBeenCalledWith(`${ROOT}from-class/{session}/`, { params: { path: { session: 3 } }, body: { topic_id: 11, groups: [[1, 2]] } });
  });

  it('shows the class’s next study session and opens its call, or says there is none', async () => {
    const session = (id: number, starts_at: string) => ({ id, title: `Session ${id}`, starts_at, way: 'call' });
    const planned = squads.map((q) => ({ ...q, next_session: q.id === 8 ? session(1, '2026-12-26T12:00:00Z') : session(2, '2026-12-27T12:00:00Z') }));
    mockApi.GET.mockImplementation(async (path: string) => ({ data: path === ROOT ? { squads: planned, classes } : ANSWERS[path] }));
    const page = await ready();
    expect(page().view.upcoming).toEqual({ title: 'Session 2', squad: '7', when: expect.stringMatching(/3:00 PM EAT$/), call: true });

    mockApi.POST.mockResolvedValue({ data: { link: 'https://teams.microsoft.com/l/x' } });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await act(async () => page().actions.startSession());
    expect(mockApi.POST).toHaveBeenCalledWith(`${ROOT}{squad}/sessions/{session}/join/`, { params: { path: { squad: 7, session: 2 } } });
    expect(open).toHaveBeenCalledWith('https://teams.microsoft.com/l/x');

    mockApi.GET.mockImplementation(async (path: string) => ({ data: ANSWERS[path] }));
    await expect((await ready())().actions.startSession()).rejects.toThrow('No study session is planned for this class.');
  });

  it('plans a session on the squad’s own question, and says when learners have something else then', async () => {
    const page = await ready();
    const session = { squad: '7', skill: 'Percentage profit', question: ' Why? ', start: { day: '2027-01-04', time: '16:00' }, minutes: 40, closes: { day: '2027-01-05', time: '18:00' }, call: false, link: 'left over', lobby: true, leader: '' };
    mockApi.POST.mockResolvedValueOnce({ error: { code: 'session_clash', detail: '1 learner has a class.' } });
    await expect(page().actions.planSession(session, false)).rejects.toMatchObject({ message: '1 learner has a class.', code: 'session_clash' });

    await act(async () => page().actions.planSession(session, true));
    expect(mockApi.POST).toHaveBeenLastCalledWith(`${ROOT}{squad}/sessions/`, {
      params: { path: { squad: 7 } },
      body: { title: 'Percentage profit', question: 'Why?', starts_at: '2027-01-04T13:00:00.000Z', minutes: 40, respond_by: '2027-01-05T15:00:00.000Z', facilitator_id: null, anyway: true },
    });
  });

  it('moves a call with the link it has, so that it stays a call', async () => {
    const page = await ready();
    const times = { start: { day: '2027-01-04', time: '16:00' }, minutes: 30, closes: { day: '2027-01-05', time: '18:00' } };
    mockApi.POST.mockResolvedValueOnce({ data: { link: 'https://teams.microsoft.com/l/x' } });
    await act(async () => page().actions.moveSession({ ...times, id: '6', squad: '7', title: '', question: '', call: true, answered: [], notYet: [] }, times, false));
    expect(mockApi.POST).toHaveBeenLastCalledWith(`${ROOT}{squad}/sessions/{session}/move/`, {
      params: { path: { squad: 7, session: 6 } },
      body: { starts_at: '2027-01-04T13:00:00.000Z', minutes: 30, respond_by: '2027-01-05T15:00:00.000Z', anyway: false, meeting_link: 'https://teams.microsoft.com/l/x', lobby_checked: true },
    });
  });

  it('opens on the class of the squad a session is to be planned for', async () => {
    const hook = await renderHook(() => useLiveSquads(null, 8), { wrapper });
    await waitFor(() => expect(hook.result.current).toMatchObject({ state: 'ready', view: { className: 'Senior 2', room: null } }));
  });

  it('asks for the roster only of a class the caller teaches', async () => {
    const page = await ready(8);

    expect(mockApi.GET.mock.calls.filter(([path]) => path === `${ROOT}roster/`)).toHaveLength(0);
    await expect(page().actions.suggest('mixed', 'Fractions', 5)).rejects.toThrow('Only the class’s teacher makes its study squads.');
  });

  it('opens a squad, posts and pins with the id the server gave', async () => {
    const page = await ready();
    await act(async () => page().actions.openRoom('7'));
    await waitFor(() => expect(page().view.room?.squad).toBe('7'));
    mockApi.POST.mockResolvedValueOnce({ data: { id: 31 } });

    await act(async () => page().actions.room.post('Read page 4 first.', true));

    expect(mockApi.POST.mock.calls.map(([path, init]) => [path, init.params.path, init.body])).toEqual([
      [`${ROOT}{squad}/messages/`, { squad: 7 }, { text: 'Read page 4 first.' }],
      [`${ROOT}{squad}/messages/{message}/pin/`, { squad: 7, message: 31 }, { pinned: true }],
    ]);
  });

  it('reads the page again after a write, and shows the server’s words when it refuses', async () => {
    const page = await ready();
    const before = mockApi.GET.mock.calls.length;
    await act(async () => page().actions.setChat('7', 'paused', 'Two learners are arguing.'));
    expect(mockApi.GET.mock.calls.length).toBeGreaterThan(before);

    mockApi.POST.mockResolvedValueOnce({ error: { code: 'conflict', detail: 'Finish the set-up first.' } });
    await expect(page().actions.setChat('7', 'open', '')).rejects.toThrow('Finish the set-up first.');
  });

  it('reminds the learner by id on the task’s squad and activity', async () => {
    const page = await ready();
    await act(async () => page().actions.remind('7:16', '3'));

    expect(mockApi.POST).toHaveBeenCalledWith(`${ROOT}{squad}/tasks/{activity}/remind/`, { params: { path: { squad: 7, activity: 16 } }, body: { learner_id: 3 } });
  });

  it('leaves a squad’s workspace when the squad is ended', async () => {
    const page = await ready(7);
    await waitFor(() => expect(page().view.room?.squad).toBe('7'));
    mockApi.GET.mockClear();
    await act(async () => page().actions.room.end('The topic is finished.'));

    expect(page().view.room).toBeNull();
    // The server no longer answers for an ended squad, so its room isn't asked for again.
    expect(mockApi.GET).toHaveBeenCalledWith(ROOT);
    expect(mockApi.GET.mock.calls.map(([path]) => path)).not.toContain(`${ROOT}{squad}/`);
  });

  it('says why it could not load', async () => {
    mockApi.GET.mockImplementation(async (path: string) => (path === ROOT ? { error: { detail: 'Try later.' } } : { data: ANSWERS[path] }));
    const hook = await renderHook(() => useLiveSquads(), { wrapper });

    await waitFor(() => expect(hook.result.current).toMatchObject({ state: 'failed', message: 'Try later.' }));
  });

  it('asks learners into the squad that is open', async () => {
    const page = await ready(7);
    mockApi.POST.mockResolvedValue({ data: { invitations: [] } });
    await act(() => page().actions.room.invite({ learners: ['3', '9'], purpose: 'Percentages.', instead: 'Alone, on My Plan.', by: '2027-01-06' }));

    expect(mockApi.POST).toHaveBeenCalledWith(`${ROOT}{squad}/invitations/`, { params: { path: { squad: 7 } }, body: { learner_ids: [3, 9], purpose: 'Percentages.', alternative: 'Alone, on My Plan.', respond_by: '2027-01-06' } });
  });

  it('opens a squad for a school leader, who does not read whom the teacher asked in', async () => {
    mockApi.GET.mockImplementation(async (path: string) => (path === `${ROOT}{squad}/invitations/` ? { error: { detail: 'Not found.', code: 'not_found' } } : { data: ANSWERS[path] }));
    const page = await ready(7);

    await waitFor(() => expect(page().view.room?.invited).toEqual([]));
  });
});
