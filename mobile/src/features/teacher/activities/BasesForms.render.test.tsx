/**
 * Bases of assessment as teachers and learners see them: the builder words the bases for the task and names the
 * construct the activity assesses, Marking scores each basis 4 to 1 and reads the total as a performance level, and
 * the learner reads the bases before they start and their scores, total and level afterwards.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { BasesGuide, BasesScoresView } from '@/features/learner/subjects/BasesParts';
import { BASES_NOTE, mapleBases } from '@/lib/curriculum/bases';

import { BasesEditor, BasisScoring } from './BasesForms';

const constructs = [
  { id: 101, number: 1, name: 'Animal production' },
  { id: 102, number: 2, name: 'Crop production' },
];

describe('bases of assessment', () => {
  it('names the construct, words each basis and adds or removes bases in the builder', async () => {
    const onChange = jest.fn();
    const onConstruct = jest.fn();
    const bases = mapleBases();
    await render(<BasesEditor bases={bases} onChange={onChange} constructs={constructs} construct={null} onConstruct={onConstruct} topicsChosen />);
    await fireEvent.press(screen.getByText('Construct 2 · Crop production'));
    expect(onConstruct).toHaveBeenCalledWith(102);
    expect(screen.getByText('5 to 20')).toBeTruthy();
    await fireEvent.press(screen.getByText('Add a basis'));
    expect(onChange).toHaveBeenLastCalledWith([...bases, { name: '', four: '', three: '', two: '', one: '' }]);
    await fireEvent.press(screen.getByLabelText('Remove basis 1'));
    expect(onChange).toHaveBeenLastCalledWith(bases.slice(1));
  });

  it('says why no construct can be chosen yet', async () => {
    const props = { bases: mapleBases(), onChange: jest.fn(), construct: null, onConstruct: jest.fn() };
    const { rerender } = await render(<BasesEditor {...props} constructs={[]} topicsChosen={false} />);
    expect(screen.getByText('Choose the activity’s topics to see the constructs they count towards.')).toBeTruthy();
    await rerender(<BasesEditor {...props} constructs={[]} topicsChosen />);
    expect(screen.getByText('These topics count towards no construct yet: the subject’s constructs await its assessment guidelines.')).toBeTruthy();
  });

  it('scores each basis in Marking and reads the total as a performance level', async () => {
    const onChange = jest.fn();
    const bases = mapleBases();
    const { rerender } = await render(<BasisScoring bases={bases} scores={[null, null, null, null, null]} onChange={onChange} />);
    expect(screen.getByText('From 5 to 20')).toBeTruthy();
    expect(screen.getByText(bases[1].three)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Generating ideas: 3'));
    expect(onChange).toHaveBeenCalledWith(1, 3);
    await rerender(<BasisScoring bases={bases} scores={[4, 3, 3, 2, 3]} onChange={onChange} />);
    expect(screen.getByText('15 of 20 · Outstanding')).toBeTruthy();
    expect(screen.getByText(BASES_NOTE)).toBeTruthy();
  });

  it('shows the learner the bases before they start and their scores afterwards', async () => {
    const bases = mapleBases();
    await render(<BasesGuide bases={bases} construct={{ id: 101, number: 1, name: 'Animal production' }} />);
    expect(screen.getByText('Construct 1: Animal production')).toBeTruthy();
    expect(screen.getByText(bases[4].four)).toBeTruthy();
    expect(screen.getByText(BASES_NOTE)).toBeTruthy();
    await render(<BasesScoresView bases={bases} scores={[4, 3, 3, 2, 3]} result={{ total: 15, min: 5, max: 20, level: 'outstanding' }} />);
    expect(screen.getByText('15 of 20 (from 5) · Outstanding')).toBeTruthy();
    expect(screen.getByLabelText('Presenting ideas coherently 2 of 4')).toBeTruthy();
  });
});
