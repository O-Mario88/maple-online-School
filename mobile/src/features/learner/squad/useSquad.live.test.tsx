/**
 * The real squad page sends what it shows (academic workflow audit of 24 Dec 2026, finding F-60). The audit found
 * that Send only added the text to the screen, stamped "10:32 AM": classmates never saw it and it was gone on
 * reload. With the API behind it, the page shows a message only once the server has stored it, shows the server's
 * reason when it was not sent, ticks a task on the server and sends Report a problem to the people who look after
 * the squad. The design build, which has no API, keeps its sample behaviour.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';

const mockFetch = jest.fn();
jest.mock('@/lib/api/client', () => ({
  api: { GET: jest.fn(), POST: jest.fn(), PATCH: jest.fn(), DELETE: jest.fn(), PUT: jest.fn() },
  session: { fetch: (req: Request) => mockFetch(req) },
  API_URL: 'http://api.test',
}));

// eslint-disable-next-line import/first -- load after the mocks
import { type ApiLearnerSquadsResponse, useSquadLive } from '@/features/learner/records-api';
// eslint-disable-next-line import/first -- load after the mocks
import { api } from '@/lib/api/client';
// eslint-disable-next-line import/first -- load after the mocks
import { mock } from '@/mock';
// eslint-disable-next-line import/first -- load after the mocks
import { type SquadLive, useSquad } from './useSquad';

const room = mock.learner.squadRoom;
const squad = room.squads[0];

const live = (over: Partial<SquadLive> = {}): SquadLive => ({
  send: jest.fn(async () => ({ held: false })),
  setTask: jest.fn(async () => undefined),
  report: jest.fn(async () => ({ notified: true })),
  join: jest.fn(async () => undefined),
  remind: jest.fn(async () => undefined),
  ...over,
});

afterEach(() => mockFetch.mockReset());

describe('the squad page with the API behind it', () => {
  it('offers no invitation where the teacher made the squad, which has no join code', async () => {
    const made = await renderHook(() => useSquad(room, { ...squad, code: '' }, live()));
    expect(made.result.current.canInvite).toBe(false);
  });

  it('keeps the invitation for a squad that has a join code', async () => {
    const coded = await renderHook(() => useSquad(room, squad, live()));
    expect(coded.result.current.canInvite).toBe(true);
  });

  it('sends the message to the server and adds nothing of its own to the chat', async () => {
    const api = live();
    const { result } = await renderHook(() => useSquad(room, squad, api));
    await act(async () => result.current.setDraft('  Supplier A is cheaper from 81 cards  '));
    await act(async () => result.current.send());

    expect(api.send).toHaveBeenCalledWith('Supplier A is cheaper from 81 cards');
    expect(result.current.chat).toEqual(squad.chat);
    expect(result.current.draft).toBe('');
    expect(result.current.held).toBeNull();
  });

  it('shows the server’s reason and keeps the draft when the message was not sent', async () => {
    const api = live({ send: jest.fn(async () => Promise.reject(new Error('Squad chat is not open yet.'))) });
    const { result } = await renderHook(() => useSquad(room, squad, api));
    await act(async () => result.current.setDraft('Hello squad'));
    await act(async () => result.current.send());

    expect(result.current.held).toBe('Squad chat is not open yet.');
    expect(result.current.draft).toBe('Hello squad');
    expect(result.current.chat).toEqual(squad.chat);
  });

  it('holds back an unsafe message before asking the server', async () => {
    const api = live();
    const { result } = await renderHook(() => useSquad(room, squad, api));
    await act(async () => result.current.setDraft('call me on 0772 123 456'));
    await act(async () => result.current.send());

    expect(api.send).not.toHaveBeenCalled();
    expect(result.current.held).not.toBeNull();
  });

  it('sends a link for a moderator to look at, and says it waits', async () => {
    const api = live({ send: jest.fn(async () => ({ held: true })) });
    const { result } = await renderHook(() => useSquad(room, squad, api));
    await act(async () => result.current.setDraft('Prices are on example.org/market'));
    await act(async () => result.current.send());

    expect(api.send).toHaveBeenCalledWith('Prices are on example.org/market');
    expect(result.current.draft).toBe('');
    expect(result.current.toastText).toBe('Your teacher looks at links first. The squad sees your message once it is kept.');
  });

  it('ticks a task on the server, and unticks it again when the server refuses', async () => {
    const open = squad.tasks.find((t) => !t.done)!;
    const api = live();
    const { result } = await renderHook(() => useSquad(room, squad, api));
    await act(async () => result.current.toggleTask(open.id));
    expect(api.setTask).toHaveBeenCalledWith(open.id, true);
    expect(result.current.taskDone(open.id)).toBe(true);

    const refusing = live({ setTask: jest.fn(async () => Promise.reject(new Error('Task not found.'))) });
    const second = await renderHook(() => useSquad(room, squad, refusing));
    await act(async () => second.result.current.toggleTask(open.id));
    expect(second.result.current.taskDone(open.id)).toBe(false);
    expect(second.result.current.toastText).toBe('Task not found.');
  });

  it('joins a call while it is open, and otherwise opens the chat where the question is answered', async () => {
    const api = live();
    const { result } = await renderHook(() => useSquad(room, squad, api));
    await act(async () => result.current.join({ ...squad.sessions[0], id: '12', call: true }));
    expect(api.join).toHaveBeenCalledWith('12');
    expect(result.current.tab).toBe('Overview');

    await act(async () => result.current.join({ ...squad.sessions[0], id: '12', call: false }));
    expect(api.join).toHaveBeenCalledTimes(1);
    expect(result.current.tab).toBe('Chat');

    const early = live({ join: jest.fn(async () => Promise.reject(new Error('The call opens 10 minutes before it starts.'))) });
    const second = await renderHook(() => useSquad(room, squad, early));
    await act(async () => second.result.current.join({ ...squad.sessions[0], call: true }));
    expect(second.result.current.toastText).toBe('The call opens 10 minutes before it starts.');
  });

  it('sets a reminder on the server, and takes it back when the server refuses', async () => {
    const session = { ...squad.sessions[1], id: '12', reminder: 'squad:12' };
    const api = live();
    const { result } = await renderHook(() => useSquad(room, { ...squad, sessions: [session] }, api));
    await act(async () => result.current.remind(session));
    expect(api.remind).toHaveBeenCalledWith('squad:12', true);
    expect(result.current.reminded('12')).toBe(true);

    const refusing = live({ remind: jest.fn(async () => Promise.reject(new Error('This has already started.'))) });
    const second = await renderHook(() => useSquad(room, { ...squad, sessions: [session] }, refusing));
    await act(async () => second.result.current.remind(session));
    expect(second.result.current.reminded('12')).toBe(false);
    expect(second.result.current.toastText).toBe('This has already started.');

    const before = await renderHook(() => useSquad(room, { ...squad, sessions: [{ ...session, reminded: true }] }, live()));
    expect(before.result.current.reminded('12')).toBe(true);
  });

  it('sends Report a problem and says who will look, or that nobody looks after the squad', async () => {
    const told = live();
    const first = await renderHook(() => useSquad(room, squad, told));
    await act(async () => first.result.current.report());
    expect(told.report).toHaveBeenCalledTimes(1);
    expect(first.result.current.toastText).toBe(`Thanks. ${squad.moderator} will review the squad chat.`);

    const nobody = live({ report: jest.fn(async () => ({ notified: false })) });
    const second = await renderHook(() => useSquad(room, squad, nobody));
    await act(async () => second.result.current.report());
    expect(second.result.current.toastText).toMatch(/no teacher looking after it/);
  });
});

describe('the design build, with no API', () => {
  it('keeps the sample behaviour: the message appears on the page', async () => {
    const { result } = await renderHook(() => useSquad(room, squad));
    await act(async () => result.current.setDraft('Hello squad'));
    await act(async () => result.current.send());
    expect(result.current.chat).toHaveLength(squad.chat.length + 1);
    await act(async () => result.current.report());
    expect(result.current.toastText).toBe(`Thanks. ${squad.moderator} will review the squad chat.`);
  });
});

describe('the squad page’s calls to the API', () => {
  const stored: ApiLearnerSquadsResponse = {
    me: 'u1',
    avatar: '',
    people: { u1: { name: 'Moses', face: null } },
    squads: [
      {
        id: 'fractions-cohort',
        name: 'Fractions Cohort',
        level: 'P7',
        subject: 'Mathematics',
        icon: '',
        code: 'FRAC-1',
        moderator: 'Tr. Gloria Wasswa',
        tagline: '',
        members: ['u1'],
        goal: { label: '', done: 0, target: 0, daysLeft: 0, mine: 0 },
        streak: { days: 0, week: [] },
        scores: {},
        activity: { questions: 0, sessions: 0, resources: 0, messages: 0 },
        chat: [],
        sessions: [],
        resources: [],
        tasks: [{ db_id: 7, id: 't7', title: 'Solve five', who: 'Everyone', due: 'Fri', done: false }],
      },
    ],
  };

  function setUp() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    qc.setQueryData(['learner', 'squads'], stored);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, wrapper };
  }
  const answer = (status: number, body: unknown) => mockFetch.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });
  const sent = () => mockFetch.mock.calls.map(([req]) => `${(req as Request).method} ${(req as Request).url}`);
  const chatOf = (qc: QueryClient) => qc.getQueryData<ApiLearnerSquadsResponse>(['learner', 'squads'])!.squads[0].chat;

  it('posts the message and shows what the server stored', async () => {
    const { qc, wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    answer(201, { id: '41', who: 'u1', time: '2:05 PM', text: 'Supplier A is cheaper from 81 cards' });
    await act(async () => result.current.send('Supplier A is cheaper from 81 cards'));

    expect(sent()).toEqual(['POST http://api.test/api/v1/learner/squads/fractions-cohort/messages/']);
    expect(await (mockFetch.mock.calls[0][0] as Request).json()).toEqual({ body: 'Supplier A is cheaper from 81 cards' });
    await waitFor(() => expect(chatOf(qc)).toEqual([{ id: '41', who: 'u1', time: '2:05 PM', text: 'Supplier A is cheaper from 81 cards', reactions: {} }]));
  });

  it('adds a held message to no chat', async () => {
    const { qc, wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    answer(201, { id: '42', who: 'u1', time: '2:06 PM', text: 'example.org', held: true });
    await expect(result.current.send('example.org')).resolves.toEqual({ held: true });
    expect(chatOf(qc)).toEqual([]);
  });

  it('gives the server’s reason when the message is refused, and adds nothing', async () => {
    const { qc, wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    answer(403, { code: 'chat_closed', detail: 'Squad chat is not open yet. It opens when your teacher can look after it.' });
    await expect(result.current.send('Hello')).rejects.toThrow('Squad chat is not open yet. It opens when your teacher can look after it.');
    expect(chatOf(qc)).toEqual([]);
  });

  it('ticks the task by its record and sends a report', async () => {
    const { wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    answer(200, { id: 7, done: true });
    await act(async () => result.current.setTask('t7', true));
    answer(201, { id: 3, notified: true });
    let told = { notified: false };
    await act(async () => {
      told = await result.current.report();
    });

    expect(sent()).toEqual([
      'PATCH http://api.test/api/v1/learner/squads/fractions-cohort/tasks/7/',
      'POST http://api.test/api/v1/learner/squads/fractions-cohort/reports/',
    ]);
    expect(await (mockFetch.mock.calls[0][0] as Request).json()).toEqual({ done: true });
    expect(told).toEqual({ notified: true });
  });

  it('opens the call the server gives, sets a reminder and takes it off again', async () => {
    const { wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    answer(200, { link: 'https://teams.microsoft.com/l/x' });
    await act(async () => result.current.join('12'));
    expect(sent()).toEqual(['POST http://api.test/api/v1/learner/squads/fractions-cohort/sessions/12/join/']);
    expect(open).toHaveBeenCalledWith('https://teams.microsoft.com/l/x');

    (api.POST as jest.Mock).mockResolvedValue({ data: {} });
    await act(async () => result.current.remind('squad:12', true));
    expect(api.POST).toHaveBeenCalledWith('/api/v1/reminders/', { body: { item: 'squad:12' } });

    // The server answers a removal with nothing at all.
    (api.DELETE as jest.Mock).mockResolvedValue({});
    await act(async () => result.current.remind('squad:12', false));
    expect(api.DELETE).toHaveBeenCalledWith('/api/v1/reminders/', { params: { query: { item: 'squad:12' } } });
  });
});
