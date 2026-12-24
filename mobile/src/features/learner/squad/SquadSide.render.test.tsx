/**
 * The learner's Squad menu and its list of squads (Edwin, 24 December 2026). Asked whether Discover Squads, Join by
 * Code and Create a Squad should go, he answered: "leave only discover squads (Onthe menu it should be Study
 * Squads)", and of the squads it lists: "they should belong to a class and discover squad should only show study
 * squads for the class the learner is in. if a learner is in S3 the discover squads will only show study squads of S3
 * not any other class". A squad is made by the class's teacher, who places the learners, so the list opens the
 * learner's own squads and only names the others.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { adaptSquadRoom, type ApiLearnerSquadsResponse } from '@/features/learner/records-api';
import { mock } from '@/mock';
import { iconArt } from '@/mock/icon-art';

import { type Dialog, SquadDialogs, SquadSide } from './SquadSide';
import { type Room, useSquad } from './useSquad';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to) } }));

const sample = mock.learner.squadRoom;

function Side({ room }: { room: Room }) {
  const s = useSquad(room, room.squads[0]);
  const [dialog, setDialog] = useState<Dialog>(null);
  return (
    <>
      <SquadSide room={room} s={s} onDialog={setDialog} />
      <SquadDialogs room={room} s={s} dialog={dialog} onClose={() => setDialog(null)} />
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
    for (const gone of ['Discover Squads', 'Join by Code', 'Create a Squad']) expect(screen.queryByText(gone)).toBeNull();
  });

  it('lists the other squads of the learner’s classes, and opens one that is the learner’s', async () => {
    await render(<Side room={sample} />);
    await press('Study Squads');
    expect(screen.getByText('Discover Squads')).toBeTruthy();
    expect(screen.queryByText('Join Squad')).toBeNull();
    expect(screen.queryByText('Ask My Teacher')).toBeNull();
    expect(screen.getByText('7 of 8 members • S3 • Biology')).toBeTruthy();
    // The squad that is open is not listed again.
    expect(screen.queryByText('6 of 8 members • S3 • Mathematics')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: /Science Explorers.*7 of 8 members/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/squads/[id]', params: { id: 'science-explorers' } });
  });

  it('names a squad of the class that is not the learner’s without opening it', async () => {
    const room: Room = {
      ...sample,
      discover: [...sample.discover, { id: 'linear-equations-9', name: 'Linear Equations', level: 'S3', subject: 'Mathematics', icon: sample.squads[0].icon, members: 5, mine: false }],
    };
    await render(<Side room={room} />);
    await press('Study Squads');
    expect(screen.getByText('Linear Equations')).toBeTruthy();
    expect(screen.getByText('5 of 8 members • S3 • Mathematics')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Linear Equations/ })).toBeNull();
  });

  it('says so where the learner’s classes have no other squad', async () => {
    await render(<Side room={{ ...sample, discover: [] }} />);
    await press('Study Squads');
    expect(screen.getByText('Your classes have no other study squads yet.')).toBeTruthy();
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

  it('are the squads the learner discovers, each their own', () => {
    expect(sample.discover.map((d) => [d.id, d.level, d.subject, d.members, d.mine])).toEqual(
      sample.squads.map((q) => [q.id, q.level, q.subject, q.members.length, true]),
    );
  });
});

describe('the squads of the learner’s classes from the API', () => {
  it('are read as the page draws them, and a server that sends none gives none', () => {
    const raw: ApiLearnerSquadsResponse = {
      me: 'u1',
      avatar: '',
      people: {},
      squads: [],
      discover: [{ id: 'profit-and-loss-5', name: 'Profit and loss', level: 'S1', subject: 'Mathematics', icon: '', members: 5, mine: false }],
    };
    expect(adaptSquadRoom(raw).room.discover).toEqual([expect.objectContaining({ id: 'profit-and-loss-5', name: 'Profit and loss', level: 'S1', subject: 'Mathematics', members: 5, mine: false })]);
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
