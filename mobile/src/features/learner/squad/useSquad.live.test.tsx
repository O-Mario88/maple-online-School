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
const mockPick = jest.fn();
const mockPost = jest.fn();
jest.mock('@/features/learner/exams/apply/documentFiles', () => ({ pickFiles: () => mockPick(), postFiles: (...a: unknown[]) => mockPost(...a) }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to) } }));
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
  react: jest.fn(async () => undefined),
  setNotice: jest.fn(async () => undefined),
  sendWorking: jest.fn(async () => undefined),
  leave: jest.fn(async () => undefined),
  ask: jest.fn(async () => undefined),
  ...over,
});

afterEach(() => [mockFetch, mockPick, mockPost, mockPush].forEach((m) => m.mockReset()));

describe('the squad page with the API behind it', () => {
  it('offers no invitation where the teacher made the squad, which has no join code', async () => {
    const made = await renderHook(() => useSquad(room, { ...squad, code: '' }, live()));
    expect(made.result.current.canInvite).toBe(false);
  });

  it('keeps the invitation for a squad that has a join code', async () => {
    const coded = await renderHook(() => useSquad(room, squad, live()));
    expect(coded.result.current.canInvite).toBe(true);
  });

  it('lets a learner leave a squad they chose to be in, and no other', async () => {
    const api = live();
    const chosen = await renderHook(() => useSquad(room, { ...squad, can_leave: true }, api));
    expect(chosen.result.current.canLeave).toBe(true);
    await act(async () => chosen.result.current.leave());
    expect(api.leave).toHaveBeenCalledTimes(1);

    const placed = await renderHook(() => useSquad(room, { ...squad, can_leave: false }, api));
    expect(placed.result.current.canLeave).toBe(false);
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

  it('answers a session’s question in the chat, once, and writes as usual after that or on leaving the chat', async () => {
    const api = live();
    const { result } = await renderHook(() => useSquad(room, squad, api));
    const written = { ...squad.sessions[0], call: false, way: 'written', question: 'Why is the cost price the whole?', message: '88' };
    const write = async (text: string) => {
      await act(async () => result.current.setDraft(text));
      await act(async () => result.current.send());
    };
    await act(async () => result.current.join(written));
    expect(result.current.tab).toBe('Chat');
    expect(result.current.answering).toBe(true);
    await write('Because the profit is a part of it.');
    await write('See you tomorrow.');
    await act(async () => result.current.join(written));
    await act(async () => result.current.setTab('Overview'));
    await write('Hello again.');

    expect(api.send).toHaveBeenNthCalledWith(1, 'Because the profit is a part of it.', '88');
    expect(api.send).toHaveBeenNthCalledWith(2, 'See you tomorrow.');
    expect(api.send).toHaveBeenNthCalledWith(3, 'Hello again.');
  });

  it('keeps answering while an answer was not sent', async () => {
    const api = live({ send: jest.fn(async () => Promise.reject(new Error('Try again.'))) });
    const { result } = await renderHook(() => useSquad(room, squad, api));
    await act(async () => result.current.join({ ...squad.sessions[0], call: false, message: '88' }));
    await act(async () => result.current.setDraft('Because.'));
    await act(async () => result.current.send());
    expect(result.current.answering).toBe(true);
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

  it('gives a reaction to the whole squad, and takes it back when the server refuses', async () => {
    const [message] = squad.chat;
    const reacting = { ...squad, chat: [{ ...message, reactions: { '👍': 3 }, reacted: ['👍'] }] };
    const [mine] = reacting.chat;
    let done = () => {};
    const api = live({ react: jest.fn(() => new Promise<void>((resolve) => (done = resolve))) });
    const { result } = await renderHook(() => useSquad(room, reacting, api));
    expect(result.current.reacted(mine, '👍')).toBe(true);
    await act(async () => void result.current.react(mine, '👍'));
    expect(api.react).toHaveBeenCalledWith(mine.id, '👍', false);
    expect(result.current.reactions(mine)).toEqual({ '👍': 2 });
    await act(async () => void result.current.react(mine, '👍'));
    expect(api.react).toHaveBeenCalledTimes(1);
    await act(async () => done());

    const refusing = live({ react: jest.fn(async () => Promise.reject(new Error('Squad chat is not open yet.'))) });
    const second = await renderHook(() => useSquad(room, reacting, refusing));
    await act(async () => second.result.current.react(mine, '❤️'));
    expect(second.result.current.reactions(mine)).toEqual({ '👍': 3 });
    expect(second.result.current.toastText).toBe('Squad chat is not open yet.');
  });

  it('keeps a notice switch on the server, and puts it back when the server refuses', async () => {
    const api = live();
    const { result } = await renderHook(() => useSquad(room, { ...squad, notices: { chat: true, sessions: false, goal: false } }, api));
    expect((['chat', 'sessions', 'goal'] as const).map((n) => result.current.notice(n))).toEqual([true, false, false]);
    await act(async () => result.current.setNotice('goal'));
    expect(api.setNotice).toHaveBeenCalledWith('goal', true);
    expect(result.current.notice('goal')).toBe(true);

    const second = await renderHook(() => useSquad(room, squad, live({ setNotice: jest.fn(async () => Promise.reject(new Error('No connection.'))) })));
    await act(async () => second.result.current.setNotice('chat'));
    expect(second.result.current.notice('chat')).toBe(true);
  });

  // Edwin, 2 Jan 2027: "attach photos of their work in the study squad discussion chat. and Camera scan too".
  it('sends photos and scanned pages with a message, up to six, where the squad takes files', async () => {
    const page = (n: number) => ({ uri: `file:///${n}.jpg`, name: `${n}.jpg`, type: 'image/jpeg' });
    const api = live();
    const { result } = await renderHook(() => useSquad(room, { ...squad, files: true }, api));
    expect(result.current.takesPages()).toBe(true);
    mockPick.mockResolvedValueOnce([page(1), page(2)]);
    await act(async () => result.current.choosePages());
    await act(async () => void (await result.current.addPage(page(3))));
    await act(async () => result.current.dropPage('file:///1.jpg'));
    await act(async () => result.current.setDraft('My working for 60 cards'));
    await act(async () => result.current.send());
    expect(api.sendWorking).toHaveBeenCalledWith('My working for 60 cards', [page(2), page(3)]);
    expect(api.send).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ draft: '', pages: [], toastText: 'Your teacher looks at your pages first. The squad sees them after that.' });

    // No words are needed, and a seventh page is refused.
    mockPick.mockResolvedValueOnce([1, 2, 3, 4, 5, 6, 7].map(page));
    await act(async () => result.current.choosePages());
    expect(result.current.pages).toHaveLength(6);
    let seventh: unknown;
    await act(async () => void (seventh = await result.current.addPage(page(8))));
    expect(seventh).toBe('You can send up to 6 pages at a time.');
    await act(async () => result.current.send());
    expect(api.sendWorking).toHaveBeenLastCalledWith('My working', [1, 2, 3, 4, 5, 6].map(page));
  });

  it('keeps the pages when they could not be sent, and says why', async () => {
    const api = live({ sendWorking: jest.fn(async () => Promise.reject(new Error('Each page can be up to 10 MB.'))) });
    const { result } = await renderHook(() => useSquad(room, { ...squad, files: true }, api));
    await act(async () => void (await result.current.addPage({ uri: 'file:///1.jpg', name: '1.jpg', type: 'image/jpeg' })));
    await act(async () => result.current.send());
    expect(result.current.pages).toHaveLength(1);
    expect(result.current.held).toBe('Each page can be up to 10 MB.');
  });

  it('says so where the teacher has closed the squad to files', async () => {
    const { result } = await renderHook(() => useSquad(room, squad, live()));
    let takes: unknown;
    await act(async () => void (takes = result.current.takesPages()));
    expect(takes).toBe(false);
    expect(result.current.toastText).toMatch(/has not opened this squad to files/);
  });

  it('says what is not there, and never that something was saved, planned or recorded', async () => {
    const { result } = await renderHook(() => useSquad(room, { ...squad, subject_key: 'class-49' }, live()));
    await act(async () => result.current.download('r1', 'Notes'));
    expect(result.current.downloaded('r1')).toBe(false);
    expect(result.current.toastText).toMatch(/not available yet/);
    await act(async () => result.current.startSession());
    expect([result.current.tab, result.current.toastText]).toEqual(['Study Sessions', 'Your teacher plans the study sessions. They are listed here.']);
    await act(async () => result.current.createTask());
    expect([result.current.tab, result.current.toastText]).toEqual(['Tasks', "Your teacher sets the squad's group work. It is listed here."]);
    await act(async () => result.current.voice());
    expect(result.current.toastText).toMatch(/not available in squads yet/);
    expect(mockPush).not.toHaveBeenCalled();
    await act(async () => result.current.practise());
    expect(mockPush).toHaveBeenCalledWith('/learn/subjects/class-49?tab=exercises');
  });

  it('opens group work on its own page instead of ticking it', async () => {
    const api = live();
    const work = { id: 'project-9', title: 'Market stall', who: 'Group work', due: '', done: false, link: '/learn/subjects/class-49?tab=projects&project=9' };
    const { result } = await renderHook(() => useSquad(room, { ...squad, tasks: [work] }, api));
    await act(async () => result.current.toggleTask('project-9'));
    expect(mockPush).toHaveBeenCalledWith(work.link);
    expect(api.setTask).not.toHaveBeenCalled();
    expect(result.current.taskDone('project-9')).toBe(false);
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
    expect(await (mockFetch.mock.calls[0][0] as Request).json()).toEqual({ body: 'Supplier A is cheaper from 81 cards', client_key: expect.any(String) });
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

  it('sends the same words again under the same name until they are answered', async () => {
    const { wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    mockFetch.mockRejectedValueOnce(new Error('No connection'));
    await expect(result.current.send('Hello')).rejects.toThrow();
    for (const id of ['1', '2']) {
      answer(201, { id, who: 'u1', time: '2:05 PM', text: 'Hello' });
      await act(async () => void (await result.current.send('Hello')));
    }
    const keys = await Promise.all(mockFetch.mock.calls.map(async ([req]) => ((await (req as Request).json()) as { client_key: string }).client_key));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('puts the squad’s reactions and the learner’s switches where the page reads them', async () => {
    const { qc, wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    answer(201, { id: '41', who: 'u1', time: '2:05 PM', text: 'Hello' });
    await act(async () => void (await result.current.send('Hello')));
    answer(200, { reactions: { '👍': 2 }, reacted: ['👍'] });
    await act(async () => result.current.react('41', '👍', true));
    expect(chatOf(qc)[0]).toMatchObject({ reactions: { '👍': 2 }, reacted: ['👍'] });
    answer(200, { chat: false, sessions: true, goal: false });
    await act(async () => result.current.setNotice('chat', false));
    expect(qc.getQueryData<ApiLearnerSquadsResponse>(['learner', 'squads'])!.squads[0].notices).toEqual({ chat: false, sessions: true, goal: false });
    expect(sent().slice(1)).toEqual([
      'PUT http://api.test/api/v1/learner/squads/fractions-cohort/messages/41/reactions/',
      'PUT http://api.test/api/v1/learner/squads/fractions-cohort/notices/',
    ]);
    expect(await (mockFetch.mock.calls[2][0] as Request).json()).toEqual({ chat: false });
  });

  it('sends the pages as one message, named afresh when the pages change', async () => {
    const { wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    const page = (n: number) => ({ uri: `file:///${n}.jpg`, name: `${n}.jpg`, type: 'image/jpeg' });
    const keyOf = (call: number) => JSON.parse(mockPost.mock.calls[call][1].message).client_key;
    mockPost.mockRejectedValueOnce(new Error('No connection.')).mockRejectedValueOnce(new Error('No connection.')).mockResolvedValueOnce({});
    await expect(result.current.sendWorking('My working', [page(1)])).rejects.toThrow('No connection.');
    await expect(result.current.sendWorking('My working', [page(1)])).rejects.toThrow('No connection.');
    await act(async () => result.current.sendWorking('My working', [page(1), page(2)]));
    expect(mockPost.mock.calls[2][0]).toBe('/api/v1/learner/squads/fractions-cohort/messages/');
    expect(mockPost.mock.calls[2][2]).toEqual([page(1), page(2)]);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(keyOf(2)).not.toBe(keyOf(0));
  });

  it('names the message an answer is to', async () => {
    const { wrapper } = setUp();
    const { result } = await renderHook(() => useSquadLive('fractions-cohort', stored.squads[0].tasks), { wrapper });
    answer(201, { id: '91', who: 'me', time: '3:00 PM', sent: '2026-12-31T12:00:00Z', text: 'Because.', held: false });
    await act(async () => {
      await result.current.send('Because.', '88');
    });
    expect(await (mockFetch.mock.calls[0][0] as Request).json()).toMatchObject({ body: 'Because.', reply_to: '88' });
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
