/**
 * NCDC's score grid as teachers and learners see it: the builder turns it on from Maple's wording, Marking scores each
 * part from the grid's own descriptions and totals it, and the learner reads their scores out of 10.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { GridScoresView } from '@/features/learner/subjects/ScoreGridParts';
import { mapleGrid } from '@/lib/curriculum/score-grid';

import { GridScoring, ScoreGridEditor } from './ScoreGridForms';

describe('the score grid', () => {
  it('turns on from Maple’s general wording and off again', async () => {
    const onChange = jest.fn();
    const { rerender } = await render(<ScoreGridEditor grid={null} onChange={onChange} />);
    expect(screen.queryByText('Earns the point')).toBeNull();
    await fireEvent.press(screen.getByText('Levels and the NCDC score grid'));
    expect(onChange).toHaveBeenLastCalledWith(mapleGrid());
    await rerender(<ScoreGridEditor grid={mapleGrid()} onChange={onChange} />);
    expect(screen.getByText('Earns the point')).toBeTruthy();
    await fireEvent.press(screen.getByText('Maple’s levels only'));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('scores each part in Marking from the grid’s descriptions and totals it once all four are scored', async () => {
    const onChange = jest.fn();
    const grid = mapleGrid();
    const { rerender } = await render(<GridScoring grid={grid} scores={{ relevance: null, accuracy: null, coherence: null, excellence: null }} onChange={onChange} />);
    expect(screen.getByText('Out of 10')).toBeTruthy();
    expect(screen.getByText(grid.accuracy.two)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Relevance: 3'));
    expect(onChange).toHaveBeenCalledWith('relevance', 3);
    await rerender(<GridScoring grid={grid} scores={{ relevance: 3, accuracy: 2, coherence: 2, excellence: 1 }} onChange={onChange} />);
    expect(screen.getByText('8 of 10')).toBeTruthy();
  });

  it('shows the learner their scores out of 10', async () => {
    await render(<GridScoresView scores={{ relevance: 3, accuracy: 2, coherence: 1, excellence: 0 }} />);
    expect(screen.getByText('6 of 10')).toBeTruthy();
    expect(screen.getByLabelText('Coherence 1 of 3')).toBeTruthy();
  });
});
