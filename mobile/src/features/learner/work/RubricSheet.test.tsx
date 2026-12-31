import { render, screen } from '@testing-library/react-native';

import { RubricSheet } from './RubricSheet';

const line = (over: object) => ({ key: 'c1', name: 'Method', description: 'Shows the steps.', max_marks: 12, levels: 4, outcome_id: null, outcome: '', ...over });

describe('how the work is marked', () => {
  it('shows the rubric the teacher wrote, with the marks each part carries', async () => {
    await render(<RubricSheet visible title="Assignment rubric" rubric={[line({}), line({ key: 'c2', name: 'Answer', description: '', max_marks: 1 })]} onClose={() => {}} />);
    expect(screen.getByText('Method')).toBeTruthy();
    expect(screen.getByText('Shows the steps. Up to 12 marks.')).toBeTruthy();
    expect(screen.getByText('Up to 1 mark.')).toBeTruthy();
    expect(screen.queryByText('Relevance')).toBeNull();
  });

  it('shows RACE where the teacher wrote none', async () => {
    await render(<RubricSheet visible title="RACE rubric" rubric={[]} onClose={() => {}} />);
    expect(screen.getByText('Relevance')).toBeTruthy();
    expect(screen.getByText('Excellence')).toBeTruthy();
  });
});
