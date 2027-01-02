/** The Headteacher's decision when a year is over: a class at a time, from what the class teacher recommended. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { academicStructure } from '@/mock/school-academics';

import { MoveUpBox } from './MoveUpBox';
import type { StructureLive } from './structure';
import { CalendarCard } from './StructureRail';
import { choicesOf, deciding, firstLevel, levelChip, type MoveLearner, type MoveLevel, outcome, type YearMove } from './year-move';

const learner = (id: number, name: string, over: Partial<MoveLearner>): MoveLearner => ({ id, name, class: 'S2 East', average: 78, stream_id: 21, suggested: 'promote', recommended: 'promote', reason: '', decided: '', condition: '', due_on: null, ...over });
const AGREED = { class_id: 5, class: 'S2 East', teacher_id: 7, status: 'agreed', sent_by: 'Tessa', sent_at: '2027-11-28T09:00:00Z', agreed_by: 'Dorothy', agreed_at: '2027-12-01T09:00:00Z' } as const;
const S2: MoveLevel = {
  id: 12,
  name: 'S2',
  next: 'S3',
  streams: [{ id: 21, name: 'S3 East' }],
  reviews: [AGREED],
  learners: [learner(1, 'Liam Okello', {}), learner(2, 'Mark Okot', { average: 46, suggested: 'repeat', recommended: 'repeat' }), learner(3, 'Joy Namono', { average: null, suggested: 'insufficient', recommended: 'insufficient' })],
};
const S4: MoveLevel = { id: 14, name: 'S4', next: '', streams: [], learners: [], reviews: [] };
const YEAR: YearMove = { year_id: 4, year: '2027', next_year: '2028', levels: [S2, S4] };

const moveUp = jest.fn();
const open = async (year: YearMove) => {
  const onClose = jest.fn();
  await render(<MoveUpBox year={year} live={{ moveUp } as unknown as StructureLive} onClose={onClose} />);
  return onClose;
};
const approve = () => fireEvent.press(screen.getByRole('button', { name: 'Approve and tell families' }));

describe('the Headteacher’s decision', () => {
  beforeEach(() => moveUp.mockReset().mockResolvedValue(null));
  afterEach(async () => {
    await screen.unmount();
  });

  it('starts from what was recommended, and sends one decision for each learner', async () => {
    const onClose = await open(YEAR);
    expect(screen.getByText('Senior 2 East · Class teacher recommended 28 Nov 2027 · Director of Studies agreed 1 Dec 2027')).toBeTruthy();
    expect(screen.getByText(/^1 promoted, 1 to repeat, 1 waiting for marks\. Parents and learners are told/)).toBeTruthy();
    expect(screen.getByText(/^Mark Okot repeats Senior 2 only if you approve it\..*Joy Namono isn’t moved: marks are missing\.$/)).toBeTruthy();
    await approve();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(moveUp).toHaveBeenCalledWith({ year_id: 4, learners: [{ learner_id: 1, decision: 'promote', stream_id: 21 }, { learner_id: 2, decision: 'repeat' }, { learner_id: 3, decision: 'insufficient' }] });
  });

  it('asks what must be met for a remedial assessment before it is approved', async () => {
    await open(YEAR);
    await fireEvent.press(screen.getByRole('button', { name: 'Your decision for Mark Okot: Repeat Senior 2' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Remedial assessment first' }));
    await approve();
    expect(screen.getByText('Say what Mark Okot must do.')).toBeTruthy();
    expect(moveUp).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('What Mark must do'), 'Pass the Physics paper');
    expect(screen.queryByText('Say what Mark Okot must do.')).toBeNull();
    await approve();
    await waitFor(() => expect(moveUp).toHaveBeenCalled());
    expect(moveUp.mock.calls[0][0].learners[1]).toMatchObject({ learner_id: 2, decision: 'remedial', condition: 'Pass the Physics paper', due_on: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  });

  it('keeps the box open with the reason when the server refuses', async () => {
    moveUp.mockResolvedValue('S3 East has no place left for Liam Okello.');
    const onClose = await open(YEAR);
    await approve();
    expect(await screen.findByText('S3 East has no place left for Liam Okello.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('decides nobody in a class whose review is not agreed yet', async () => {
    await open({ ...YEAR, levels: [{ ...S2, reviews: [{ ...AGREED, status: 'sent', agreed_at: null }] }, S4] });
    expect(screen.getByText('3 learners can’t be decided until their class’s review is agreed.')).toBeTruthy();
    await approve();
    expect(moveUp).not.toHaveBeenCalled();
  });

  it('asks for a class to move to before anyone is promoted', async () => {
    await open({ ...YEAR, levels: [{ ...S2, streams: [], learners: [learner(1, 'Liam Okello', { stream_id: null })] }, S4] });
    expect(screen.getByText(/no Senior 3 class yet/)).toBeTruthy();
    await approve();
    expect(screen.getByText('Choose the class Liam Okello moves to.')).toBeTruthy();
    expect(moveUp).not.toHaveBeenCalled();
  });

  it('is opened from the calendar only while someone is waiting', async () => {
    const onMoveUp = jest.fn();
    const today = new Date('2026-12-31T09:00:00Z');
    await render(<CalendarCard s={academicStructure} today={today} moving={YEAR} onMoveUp={onMoveUp} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Move learners up to 2028' }));
    expect(onMoveUp).toHaveBeenCalled();
    await screen.rerender(<CalendarCard s={academicStructure} today={today} moving={{ ...YEAR, levels: [S4] }} onMoveUp={onMoveUp} />);
    expect(screen.queryByText('Move learners up to 2028')).toBeNull();
  });
});

test('the last class leaves, and the highest class with learners comes first', () => {
  const s4 = { ...S4, learners: [learner(9, 'Amos Opio', { class: 'S4', stream_id: null, recommended: '', suggested: '' })] };
  expect(levelChip(s4)).toBe('Senior 4 · 1');
  expect(outcome(s4, {})).toBe('1 leaving the school');
  expect(firstLevel(YEAR)).toBe(12);
  expect(firstLevel({ ...YEAR, levels: [S2, s4] })).toBe(14);
});

test('all eight decisions are offered once the review is agreed, and only leaving before', () => {
  expect(choicesOf(S2, S2.learners[0]).map((c) => c.label)).toEqual(['Promoted', 'Promoted with enrichment', 'Promoted with support', 'Conditionally promoted', 'Remedial assessment first', 'Academic review first', 'Waiting for marks', 'Repeat Senior 2', 'Leaves the school']);
  expect(choicesOf({ ...S2, reviews: [] }, S2.learners[0]).map((c) => c.label)).toEqual(['Leaves the school']);
});

test('a learner still waiting on the same thing is not decided and told again', () => {
  const musa = learner(4, 'Musa Wafula', { decided: 'remedial', condition: 'Pass the paper', due_on: '2028-01-18' });
  const level = { ...S2, learners: [musa] };
  expect(deciding(level, {})).toEqual([]);
  expect(deciding(level, { 4: { decision: 'promote' } })).toHaveLength(1);
});
