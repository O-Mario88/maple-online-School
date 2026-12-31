/**
 * The learner's Squad menu and its list of squads (Edwin, 24 December 2026). Asked whether Discover Squads, Join by
 * Code and Create a Squad should go, he answered: "leave only discover squads (Onthe menu it should be Study
 * Squads)", and of the squads it lists: "they should belong to a class and discover squad should only show study
 * squads for the class the learner is in. if a learner is in S3 the discover squads will only show study squads of S3
 * not any other class". A squad is made by the class's teacher, who places the learners, so the list opens the
 * learner's own squads and only names the others. Shown the list as a dialog, he said the same day: "discover squad
 * should be one of the tabs with all the study squads created for that class organized and grouped by subjects".
 */
import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { adaptSquadRoom, type ApiLearnerSquadsResponse } from '@/features/learner/records-api';
import { paperHref } from '@/features/learner/subjects/topic-workspace';
import { mock } from '@/mock';
import { iconArt } from '@/mock/icon-art';

import { GoalCard, Members, StreakCard, Tabs } from './SquadCards';
import { SquadChat } from './SquadChat';
import { bySubject, NoSquadYet, SquadDiscover } from './SquadDiscover';
import { SquadSide } from './SquadSide';
import { resourceHref, type Room, useSquad } from './useSquad';

const mockPush = jest.fn();
// Its own test draws the invitations; here nobody is asked in.
jest.mock('./SquadInvitations', () => ({ SquadInvitations: () => null }));
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to) } }));

const sample = mock.learner.squadRoom;

function Side({ room, phone = false }: { room: Room; phone?: boolean }) {
  const s = useSquad(room, room.squads[0]);
  return (
    <>
      <SquadSide room={room} s={s} />
      <Tabs s={s} phone={phone} />
      {s.tab === 'Discover Squads' ? <SquadDiscover squads={room.discover} s={s} phone={phone} /> : null}
    </>
  );
}

const press = async (name: string) => fireEvent.press(screen.getByRole('button', { name }));

afterEach(() => mockPush.mockReset());

describe('the Squad menu', () => {
  it('offers My Squad and Study Squads, and neither a code to join by nor a squad to create', async () => {
    await render(<Side room={sample} />);
    expect(screen.getByRole('button', { name: 'My Squad' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Study Squads' })).toBeTruthy();
    for (const gone of ['Join by Code', 'Create a Squad']) expect(screen.queryByText(gone)).toBeNull();
  });

  it('lights Study Squads while its tab is open, and My Squad otherwise', async () => {
    await render(<Side room={sample} />);
    const lit = (name: string) => screen.getByRole('button', { name }).props.accessibilityState?.selected;
    expect([lit('My Squad'), lit('Study Squads')]).toEqual([true, false]);
    await press('Study Squads');
    expect([lit('My Squad'), lit('Study Squads')]).toEqual([false, true]);
    expect(screen.getByRole('tab', { name: 'Discover Squads' }).props.accessibilityState?.selected).toBe(true);
  });
});

describe('the Discover Squads tab', () => {
  it.each([false, true])('is one of the page’s tabs (phone %s)', async (phone) => {
    await render(<Side room={sample} phone={phone} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Discover Squads' }));
    expect(screen.getByText('6 of 8 members • S3')).toBeTruthy();
  });

  it('lists every squad of the classes under its subject, the open one too', async () => {
    await render(<Side room={sample} />);
    await press('Study Squads');
    const names = (subject: string) => within(screen.getByLabelText(`${subject} squads`)).getAllByTestId('squad-name').map((n) => n.props.children);
    expect(names('Mathematics')).toEqual(['O-Level Maths Crew', 'Equation Solvers']);
    expect(names('Biology')).toEqual(['Science Explorers', 'Life Science Circle']);
    expect(names('English')).toEqual(['Exam Ready 2026']);
    expect(names('Physics')).toEqual(['STEM Girls']);
  });

  it('opens a squad that is the learner’s, and only names one that is not', async () => {
    await render(<Side room={sample} />);
    await press('Study Squads');
    expect(screen.queryByRole('link', { name: /Equation Solvers/ })).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Science Explorers, 7 of 8 members • S3, my squad' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/squads/[id]', params: { id: 'science-explorers' } });
  });

  it('goes back to the open squad’s own page when it is pressed', async () => {
    await render(<Side room={sample} />);
    await press('Study Squads');
    await fireEvent.press(screen.getByRole('link', { name: /^O-Level Maths Crew, / }));
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByRole('tab', { name: 'Overview' }).props.accessibilityState?.selected).toBe(true);
  });

  it('asks to join a squad with one press, and takes it back', async () => {
    const ask = jest.fn(async () => undefined);
    const other = sample.discover.find((q) => q.name === 'Equation Solvers')!;
    const page = await render(<SquadDiscover squads={[other]} ask={ask} />);
    await press('Ask to join Equation Solvers');
    expect(ask).toHaveBeenCalledWith('equation-solvers', true);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

    await page.rerender(<SquadDiscover squads={[{ ...other, asking: 'asked' }]} ask={ask} />);
    expect(screen.getByText('Asked')).toBeTruthy();
    await press('Take back your request to join Equation Solvers');
    expect(ask).toHaveBeenLastCalledWith('equation-solvers', false);
  });

  it('offers nothing to press on a full squad, and says when to ask again after a not now', async () => {
    const [other] = sample.discover.filter((q) => !q.mine);
    await render(<SquadDiscover squads={[{ ...other, members: 8, asking: 'no' }, { ...other, id: 'b', asking: 'not_now' }]} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('Not now. You can ask again tomorrow.')).toBeTruthy();
  });

  it('gives the server’s reason when the request is refused', async () => {
    const [other] = sample.discover.filter((q) => !q.mine);
    await render(<SquadDiscover squads={[other]} ask={jest.fn(async () => Promise.reject(new Error('This squad is full.')))} />);
    await press(`Ask to join ${other.name}`);
    expect(await screen.findByText('This squad is full.')).toBeTruthy();
  });

  it('says so where the learner’s classes have no squads', async () => {
    await render(<Side room={{ ...sample, discover: [] }} />);
    await press('Study Squads');
    expect(screen.getByText('Your classes have no study squads yet.')).toBeTruthy();
  });

  it('is what a learner in none of the squads sees, with who places them', async () => {
    await render(<NoSquadYet squads={sample.discover.filter((q) => !q.mine)} />);
    expect(screen.getByText('You are not in a study squad yet. Ask to join one, or wait for your teacher to place you or invite you.')).toBeTruthy();
    expect(screen.getByText('Equation Solvers')).toBeTruthy();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('puts the subjects in order, and a squad with none last', () => {
    const row = (id: string, subject: string) => ({ ...sample.discover[0], id, subject });
    expect(bySubject([row('a', 'Physics'), row('b', ''), row('c', 'Biology'), row('d', 'Physics')]).map((g) => [g.subject, g.squads.map((q) => q.id)])).toEqual([
      ['Biology', ['c']],
      ['Physics', ['a', 'd']],
      ['Other squads', ['b']],
    ]);
  });
});

describe('the sample squads', () => {
  it('each belong to one of the learner’s S3 classes: one level, one subject, its teacher', () => {
    expect(sample.squads.map((q) => [q.name, q.level, q.subject, q.moderator])).toEqual([
      ['O-Level Maths Crew', 'S3', 'Mathematics', 'Ms. Achieng'],
      ['Science Explorers', 'S3', 'Biology', 'Ms. Nambasa'],
      ['Exam Ready 2026', 'S3', 'English', 'Mr. Okello'],
      ['STEM Girls', 'S3', 'Physics', 'Ms. Achieng'],
    ]);
  });

  it('are among the squads of the classes, which hold others too', () => {
    const own = sample.discover.filter((d) => d.mine);
    expect(own.map((d) => [d.id, d.level, d.subject, d.members])).toEqual(sample.squads.map((q) => [q.id, q.level, q.subject, q.members.length]));
    expect(sample.discover.filter((d) => !d.mine).map((d) => [d.name, d.level, d.subject])).toEqual([
      ['Equation Solvers', 'S3', 'Mathematics'],
      ['Life Science Circle', 'S3', 'Biology'],
    ]);
  });
});

describe('the squads of the learner’s classes from the API', () => {
  it('are read as the page draws them, and a server that sends none gives none', () => {
    const raw: ApiLearnerSquadsResponse = {
      me: 'u1',
      avatar: '',
      people: {},
      squads: [],
      discover: [{ id: 'profit-and-loss-5', name: 'Profit and loss', level: 'S1', subject: 'Mathematics', icon: '', members: 5, max: 12, mine: false, asking: 'may' }],
    };
    expect(adaptSquadRoom(raw).room.discover).toEqual([expect.objectContaining({ id: 'profit-and-loss-5', name: 'Profit and loss', level: 'S1', subject: 'Mathematics', members: 5, max: 12, mine: false })]);
    expect(adaptSquadRoom({ ...raw, discover: undefined }).room.discover).toEqual([]);
  });
});

// The design draws its interface icons as vectors (components/picture.tsx); a picture the server names is not in the
// design's table, so the adapter says which icon each one is.
test('a real build draws the same vector icons as the design', () => {
  const { room } = adaptSquadRoom({
    me: 'daniel',
    avatar: '',
    people: {},
    squads: [{ ...sample.squads[0], icon: '/api/v1/site/assets/learner/sq-sq-maths.png', chat: [], sessions: [{ ...sample.squads[0].sessions[0], icon: '/api/v1/site/assets/learner/sq-cal-1.png' }] }],
  } as unknown as ApiLearnerSquadsResponse);
  const designed = (icons: Record<string, unknown>) =>
    Object.entries(icons)
      .filter(([, asset]) => iconArt.has(asset))
      .map(([key, asset]) => [key, { art: iconArt.get(asset) }]);
  for (const group of ['icons', 'resourceIcons', 'activityIcons'] as const) {
    const want = designed(sample[group]);
    expect(want.length).toBeGreaterThan(3);
    expect(want.map(([key]) => [key, (room[group] as Record<string, unknown>)[key as string]])).toEqual(want);
  }
  expect(room.squads[0].sessions[0].icon).toEqual({ art: iconArt.get(sample.squads[0].sessions[0].icon) });
});

// What a teacher gives the squad opens where it is read; a file named in words alone still opens the library.
test('a shared resource opens itself', () => {
  expect(resourceHref('item:0f3c')).toEqual({ pathname: '/learn/library/[id]', params: { id: '0f3c' } });
  expect(resourceHref('lesson:12')).toBe('/learn/lesson?id=12');
  expect(resourceHref('paper:uneb-uce/mathematics/2025')).toEqual(paperHref({ board: 'uneb-uce', subject: 'mathematics', year: 2025 }));
  for (const ref of ['r1', 'lesson:', 'lesson:x', 'item:', 'paper:7']) expect(resourceHref(ref)).toBe('/learn/library');
});

// A squad a teacher has just made: no weekly goal yet, no picture of its own, and messages from earlier days.
describe('a squad its teacher made', () => {
  const now = new Date('2026-12-25T08:00:00+03:00');
  const said = (id: string, sent: string) => ({ id, who: 'daniel', time: '3:01 PM', text: `Message ${id}`, reactions: {}, sent });
  const { room } = adaptSquadRoom({
    me: 'daniel',
    avatar: '',
    people: { daniel: { name: 'Daniel O.', face: null } },
    squads: [{ ...sample.squads[0], icon: '', members: ['daniel'], goal: { label: '', done: 0, target: 0, daysLeft: 0, mine: 0 }, sessions: [], chat: [said('1', '2026-12-23T13:05:00Z'), said('2', '2026-12-24T12:01:00Z'), said('3', '2026-12-24T12:04:00Z'), said('4', '2026-12-24T21:30:00Z')] }],
  } as unknown as ApiLearnerSquadsResponse);
  function Card() {
    return <GoalCard room={room} s={useSquad(room, room.squads[0])} />;
  }
  function Chat() {
    return <SquadChat s={useSquad(room, room.squads[0])} onAttach={() => undefined} />;
  }

  beforeEach(() => jest.useFakeTimers({ now, doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'nextTick'] }));
  afterEach(() => jest.useRealTimers());

  it('shows an empty bar where no goal is set', async () => {
    await render(<Card />);
    expect(screen.getByTestId('goal-bar')).toHaveStyle({ width: '0%' });
  });

  it('shows what each member looks after', async () => {
    function Roles() {
      return <Members s={useSquad(room, { ...room.squads[0], roles: { [room.squads[0].members[0]]: 'Coordinator' } })} />;
    }
    await render(<Roles />);
    expect(screen.getAllByText('Coordinator')).toHaveLength(1);
  });

  // Finding F-62: "Moderated by .", "Squad Streak 0 days. Great consistency, squad!" and "0 days left".
  it('says only what is so', async () => {
    const bare = { ...room.squads[0], moderator: '', max: 5, offBoard: ['daniel'], goal: { ...room.squads[0].goal, daysLeft: 1 }, streak: { days: 0, week: ['missed', 'done', 'today', 'next', 'next', 'next', 'next'] as const } };
    function All() {
      const s = useSquad(room, bare);
      return (
        <>
          <GoalCard room={room} s={s} />
          <StreakCard room={room} s={s} />
          <Members s={s} />
          <SquadChat s={s} onAttach={() => undefined} />
        </>
      );
    }
    await render(<All />);
    for (const words of ['1 day left', '0 days', 'Practise together to start one.', 'Members (1 of 5)', 'This squad holds up to 5 learners.']) expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByText(/^No teacher looks after this squad yet, so its chat is closed\./)).toBeTruthy();
    expect(screen.getByLabelText('Mon: missed')).toBeTruthy();
    for (const untrue of [/Great consistency/, /Moderated by/, /questions this week$/]) expect(screen.queryByText(untrue)).toBeNull();
  });

  it('puts each message under the day it was sent', async () => {
    await render(<Chat />);
    expect(screen.getAllByText(/^(Today|Yesterday|23 Dec)$/).map((n) => n.props.children)).toEqual(['23 Dec', 'Yesterday', 'Today']);
  });

  it('is drawn with the squad icon in the list', () => {
    expect(room.squads[0].icon).toEqual({ art: { icon: 'people', tone: 'blue' } });
  });
});
