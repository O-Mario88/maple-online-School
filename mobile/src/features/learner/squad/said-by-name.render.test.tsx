/** Days and ranks of a study squad are each read as one thing: TalkBack said "Mon", "LO", "5", "2" (1 January 2027). */
import { render, screen } from '@testing-library/react-native';

import type { Room, SquadState } from './useSquad';
import { Leaderboard, StreakCard } from './SquadCards';

const room = { icons: {} } as unknown as Room;
const s = {
  me: 'a', period: 'week', setPeriod: () => {}, person: () => ({ id: 'a', name: 'Liam Okello', photo: null }),
  squad: { streak: { days: 1, week: ['done', 'missed', 'done', 'open', 'open', 'open', 'open'] }, members: [] },
  board: [{ id: 'a', name: 'Liam O.', rank: 1, score: 5 }],
} as unknown as SquadState;

it('reads each day of the streak with whether it counted', async () => {
  await render(<StreakCard room={room} s={s} />);
  expect(screen.getByLabelText(/^Mon: /).props.accessible).toBe(true);
});

it('reads each rank with the name and the questions', async () => {
  await render(<Leaderboard room={room} s={s} />);
  expect(screen.getByLabelText('1. Liam O. (you): 5 questions').props.accessible).toBe(true);
});
