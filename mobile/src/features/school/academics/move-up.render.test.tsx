/** Moving learners up from Academic Structure when a year is over: a class at a time, and each learner as the school chose. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { academicStructure } from '@/mock/school-academics';

import { MoveUpBox } from './MoveUpBox';
import type { StructureLive } from './structure';
import { CalendarCard } from './StructureRail';
import { choicesOf, firstLevel, levelChip, outcome, type YearMove } from './year-move';

const YEAR: YearMove = {
  year_id: 4,
  year: '2027',
  next_year: '2028',
  levels: [
    {
      id: 11,
      name: 'S1',
      next: 'S2',
      streams: [{ id: 21, name: 'S2' }],
      learners: [
        { id: 1, name: 'Liam Okello', class: 'S1', average: 78, stream_id: 21 },
        { id: 2, name: 'Moses Kato', class: 'S1', average: null, stream_id: 21 },
      ],
    },
    { id: 14, name: 'S4', next: '', streams: [], learners: [] },
  ],
};

const moveUp = jest.fn();
const open = async (year: YearMove) => {
  const onClose = jest.fn();
  await render(<MoveUpBox year={year} live={{ moveUp } as unknown as StructureLive} onClose={onClose} />);
  return onClose;
};

describe('moving learners up', () => {
  beforeEach(() => moveUp.mockReset().mockResolvedValue(null));
  afterEach(async () => {
    await screen.unmount();
  });

  it('moves everyone up but the ones the school chose otherwise for', async () => {
    const onClose = await open(YEAR);
    expect(screen.getByText('Move learners up to 2028')).toBeTruthy();
    expect(screen.getByText('78%')).toBeTruthy();
    expect(screen.getByText('Not assessed')).toBeTruthy();
    expect(screen.getByText(/^2 move up\. Past work/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Moses Kato next year: Moves to S2' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Stays in S1' }));
    expect(screen.getByText(/^1 moves up, 1 stays\. Past work/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Move 2 learners' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(moveUp).toHaveBeenCalledWith({ year_id: 4, learners: [{ learner_id: 1, next: 'up', stream_id: 21 }, { learner_id: 2, next: 'stay' }] });
  });

  it('keeps the box open with the reason when the server refuses', async () => {
    moveUp.mockResolvedValue('S2 has no place left for Liam Okello.');
    const onClose = await open(YEAR);
    await fireEvent.press(screen.getByRole('button', { name: 'Move 2 learners' }));
    expect(await screen.findByText('S2 has no place left for Liam Okello.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks for a class to move to before anyone moves', async () => {
    const [s1, s4] = YEAR.levels;
    await open({ ...YEAR, levels: [{ ...s1, streams: [], learners: s1.learners.map((x) => ({ ...x, stream_id: null })) }, s4] });
    expect(screen.getByText(/no S2 class yet/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Move 2 learners' }));
    expect(moveUp).not.toHaveBeenCalled();
  });

  it('is opened from the calendar only while someone is waiting', async () => {
    const onMoveUp = jest.fn();
    const today = new Date('2026-12-31T09:00:00Z');
    await render(<CalendarCard s={academicStructure} today={today} moving={YEAR} onMoveUp={onMoveUp} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Move learners up to 2028' }));
    expect(onMoveUp).toHaveBeenCalled();
    await screen.rerender(<CalendarCard s={academicStructure} today={today} moving={{ ...YEAR, levels: [YEAR.levels[1]] }} onMoveUp={onMoveUp} />);
    expect(screen.queryByText('Move learners up to 2028')).toBeNull();
  });
});

test('the last class leaves, and the highest class with learners comes first', () => {
  const s4 = { ...YEAR.levels[1], learners: [{ id: 9, name: 'Amos Opio', class: 'S4', average: 60, stream_id: null }] };
  expect(levelChip(s4)).toBe('S4 leavers (1)');
  expect(outcome(s4, {})).toBe('1 leaves');
  expect(choicesOf(s4).map((c) => c.label)).toEqual(['Stays in S4', 'Leaves the school']);
  expect(firstLevel(YEAR)).toBe(11);
  expect(firstLevel({ ...YEAR, levels: [YEAR.levels[0], s4] })).toBe(14);
});

test('two classes at the next level are told apart by name', () => {
  const level = { ...YEAR.levels[0], streams: [{ id: 21, name: 'S2 East' }, { id: 22, name: 'S2 West' }] };
  expect(choicesOf(level).map((c) => c.label)).toEqual(['Moves to S2 East', 'Moves to S2 West', 'Stays in S1', 'Leaves the school']);
});
