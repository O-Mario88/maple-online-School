/** Work written in the older workspace, such as a practical's record, when another device saved the same work first. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ChangedElsewhereError } from '@/lib/work/changed-elsewhere';

import { ActivityWorkspace } from './ActivityWorkspace';

const mockRead = jest.fn();
const mockWork = { start: {}, save: { mutateAsync: jest.fn(), isPending: false } as Record<string, unknown>, submit: {}, reflect: {}, readAgain: jest.fn() };
jest.mock('./subjects-api', () => ({ useLearnerActivity: () => mockRead(), useActivityWork: () => mockWork }));

const read = (revision: number, observations: string) => ({
  isPending: false,
  isError: false,
  data: {
    activity: {
      id: 12, kind: 'practical', status: 'published', title: 'Does salt speed up rusting?', framing: '', scenario: '', supporting_info: '', expected_output: '', materials: '', origin: 'school', school_name: '',
      subject_name: 'Chemistry', class_name: 'Senior 1', minutes: null, due_at: null, outcomes_verified: true, outcomes: [], tasks: [], elements: [],
      practical: null, evidence_kinds: ['observations'], rubric: { objective: '', criteria: [], score_grid: null, bases: [] },
    },
    attempt: { id: 5, status: 'in_progress', revision, plan: '', response: '', evidence: { observations: { text: observations } }, self_assessment: {}, reflection: '', saved_at: 'a', started_at: 'a', assessment: null, verification: null },
  },
});

it('shows the words of both devices, so the next save replaces neither', async () => {
  mockRead.mockReturnValue(read(1, ''));
  const page = <ActivityWorkspace subjectKey="class-13" activity={12} practical />;
  const { rerender } = await render(page);
  await fireEvent.changeText(screen.getByLabelText('Observations'), 'The nail in salt water rusted first.');

  const save = mockWork.save.mutateAsync as jest.Mock;
  const refused = new ChangedElsewhereError('You changed this work on another device.');
  save.mockImplementationOnce(async () => {
    mockWork.save = { ...mockWork.save, isError: true, error: refused };
    throw refused;
  });
  mockWork.readAgain.mockImplementationOnce(async () => void mockRead.mockReturnValue(read(2, 'Day 1: no rust yet.')));
  await fireEvent.press(screen.getByRole('button', { name: 'Save Draft' }));
  await act(async () => rerender(<ActivityWorkspace subjectKey="class-13" activity={12} practical />));

  const both = 'Day 1: no rust yet.\n\nThe nail in salt water rusted first.';
  expect(screen.getByDisplayValue(both)).toBeTruthy();
  expect(screen.getByText(/You also wrote in this work on another device/)).toBeTruthy();
  save.mockResolvedValueOnce({});
  await fireEvent.press(screen.getByRole('button', { name: 'Save Draft' }));
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ evidence: { observations: { text: both } } }));
});
