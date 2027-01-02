import { fireEvent, render, screen } from '@testing-library/react-native';

import { ExerciseWorkspace } from './ExerciseWorkspace';

const mockSight = jest.fn();
let mockParams: { again?: string } = {};
jest.mock('@/components/shell/bring-into-view', () => ({ useNextInSight: (who: string, arrived: boolean, follow: boolean) => (mockSight(who, arrived, follow), { current: null }) }));

let mockPractice: Record<string, unknown> = {
  exercise: {
    id: 2, title: 'Count every cost first', topic_name: 'Business Arithmetic', outcome: 'Calculate profit.', instructions: '', difficulty: 'standard', max_score: 1, status: 'published',
    questions: [{ id: 6, type: 'multiple_choice', style: 'foundation', prompt: 'What has she spent?', stimulus: '', options: ['1', '2'], lefts: [], rights: [], unit: '', marks: 1 }],
  },
  attempts: 0, best: null, attempt: null,
};

jest.mock('@/lib/api/client', () => ({ api: {} }));
jest.mock('expo-router', () => ({ router: { setParams: jest.fn(), push: jest.fn() }, useIsFocused: () => true, useLocalSearchParams: () => mockParams }));
jest.mock('./subjects-api', () => ({
  useLearnerExercise: () => ({ data: mockPractice, isPending: false, isError: false }),
  useExerciseTries: () => ({ check: { isPending: false, error: null, mutateAsync: jest.fn() }, selfCheck: { error: null, mutate: jest.fn() }, think: { isPending: false, error: null, mutate: jest.fn() } }),
  useProgress: () => ({ data: undefined }),
  useSubjectTopic: () => ({ data: undefined }),
}));

// Edwin, 31 December 2026: what a learner does alone counts in their progress, and their teacher sees it.
test('an exercise says its first try can count, and never that it counts for nothing', async () => {
  await render(<ExerciseWorkspace subjectKey="class-112" exercise={2} />);
  expect(screen.getByText(/first try can count in your Skill Tree, and your teacher sees it/)).toBeTruthy();
  expect(screen.queryByText(/never counts/)).toBeNull();
});

test('a learner studying alone is not told of a teacher they do not have', async () => {
  await render(<ExerciseWorkspace subjectKey="subject-2" exercise={2} />);
  expect(screen.getByText(/first try can count in your Skill Tree\. After that/)).toBeTruthy();
});

test('checking the work and trying again each start at the top of what opens', async () => {
  const marked = { id: 11, score: 1, max_score: 1, percent: 100, status: 'secure', answers: { 6: { choice: 1 } }, self_checks: {}, results: [{ question: 6, correct: true, marks: 1 }], thoughts: [] };
  const view = await render(<ExerciseWorkspace subjectKey="class-112" exercise={2} />);
  const answering = mockSight.mock.lastCall?.[0];
  mockPractice = { ...mockPractice, attempts: 1, best: 100, attempt: marked };
  await view.rerender(<ExerciseWorkspace subjectKey="class-112" exercise={2} />);
  const shown = mockSight.mock.lastCall?.[0];
  expect(screen.getByText('1 out of 1 (100%)')).toBeTruthy();
  await fireEvent.press(screen.getByText('Try again'));
  const again = mockSight.mock.lastCall?.[0];
  expect(screen.getByText('Check my work')).toBeTruthy();
  expect(new Set([answering, shown, again]).size).toBe(3);
  await fireEvent.press(screen.getByText('Back to my last try'));
  expect(mockSight.mock.lastCall).toEqual([shown, true, true]);
});

test('a later check opens on the questions, with the last answers out of sight', async () => {
  mockParams = { again: '1' };
  await render(<ExerciseWorkspace subjectKey="class-112" exercise={2} />);
  expect(screen.getByText('Check my work')).toBeTruthy();
  expect(screen.queryByText('1 out of 1 (100%)')).toBeNull();
  mockParams = {};
});
