import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ExerciseSheet } from './ExerciseSheet';

const mockGet = jest.fn();
const mockPut = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), PUT: (...a: unknown[]) => mockPut(...a) } }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const question = { type: 'calculation', style: 'foundation', stimulus: '', options: [], answer: null, pairs: [], accepted: [], number: 450, tolerance: 0, unit: 'shillings', model_answer: '', explanation: '', marks: 1, outcome_id: null };
const exercise = {
  id: 5, title: 'Simple interest', class_name: 'S1', subject_name: 'Mathematics', topic_id: 3, topic_name: 'Business Arithmetic', outcome_id: null,
  outcomes_checked_by: '', outcomes_checked_at: null, questions: [{ ...question, id: 1, prompt: 'Find the profit.' }, { ...question, id: 2, prompt: 'Find the interest.' }],
};

async function open(outcomes: { id: number; description: string }[]) {
  mockGet.mockImplementation((path: string) => Promise.resolve({ data: path.includes('competencies') ? { results: outcomes } : exercise }));
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ExerciseSheet id={5} onClose={jest.fn()} />
    </QueryClientProvider>,
  );
}

describe('confirming what one of Maple’s exercises teaches', () => {
  beforeEach(() => mockPut.mockReset().mockResolvedValue({ data: exercise }));

  it('sends a person’s choice for the exercise and for the one question that differs', async () => {
    await open([{ id: 7, description: 'Finds profit' }, { id: 8, description: 'Finds interest' }]);
    await screen.findByText('Finds profit');
    expect(screen.getByText('Nobody has confirmed these yet.')).toBeTruthy();
    expect(screen.getAllByText('Answer: 450 shillings')).toHaveLength(2);
    await fireEvent.press(screen.getByText('I have read them. Confirm'));
    expect(mockPut).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Finds profit'));
    await fireEvent.press(screen.getByLabelText('What question 2 teaches: The same as the exercise'));
    await fireEvent.press(screen.getAllByRole('radio', { name: 'Finds interest' })[1]);
    await fireEvent.press(screen.getByText('I have read them. Confirm'));
    await waitFor(() => expect(mockPut).toHaveBeenCalled());
    expect(mockPut.mock.calls[0][1].body).toEqual({ outcome_id: 7, questions: [{ id: 1, outcome_id: null }, { id: 2, outcome_id: 8 }] });
  });

  it('says so where the topic has no outcomes, and offers nothing to confirm', async () => {
    await open([]);
    expect(await screen.findByText(/Business Arithmetic has no learning outcomes in Maple yet/)).toBeTruthy();
    expect(screen.queryByText('I have read them. Confirm')).toBeNull();
  });
});
