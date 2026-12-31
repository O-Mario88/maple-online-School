/** A group's mark is given once: the next member's assessment opens with it, and their own lines still to choose. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { AssessMembers } from './AssessMembers';
import type { StaffTeam } from './projects-api';

const mockAssess = jest.fn().mockResolvedValue(undefined);
jest.mock('./projects-api', () => ({
  useHearDefence: () => ({ error: null, mutateAsync: jest.fn() }),
  useAssessMember: () => ({ error: null, mutateAsync: mockAssess }),
  useTeamReview: () => ({ giveBack: { error: null, mutateAsync: jest.fn() } }),
}));

const line = (id: number, name: string, aspect: string) => ({ id, position: id, name, aspect, competency_id: null, competency: '', evidence: '', max_marks: 6, second_part: false, part: '', descriptors: { further_practice: 'a', developing: 'b', demonstrating: 'c' } });
const team = {
  id: 4,
  final_submissions: 1,
  marks: [{ criterion_id: 1, level: 'developing', marks: 5, comment: 'Delivery is missing', reason: '', marked_by: 'Naomi', marked_at: '2027-02-12T08:00:00Z' }],
  activity: { project: { defence_question: '' }, rubric: { criteria: [line(1, 'Team solution', 'team'), line(2, 'Reasoning', 'reasoning')] } },
  members: [{ learner_id: 7, name: 'Joel', responsibility: '', contribution: 'Made the table', attempt_status: 'submitted', attempt: { id: 9, self_assessment: {}, reflection: '' }, defences: [], own_part: true }],
} as unknown as StaffTeam;

test('the group’s mark is there already, and the member’s own is not', async () => {
  await render(<AssessMembers team={team} onDone={jest.fn()} />);
  expect(screen.getByRole('radio', { name: 'Team solution: Developing' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Reasoning: Developing' })).not.toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: 'Reasoning: Developing' }));
  await fireEvent.changeText(screen.getAllByLabelText('Marks out of 6')[1], '2');
  await fireEvent.press(screen.getByRole('button', { name: 'Assess Joel' }));
  expect(mockAssess.mock.calls[0][0].body.criteria).toEqual([
    { criterion_id: 1, level: 'developing', marks: 5, comment: 'Delivery is missing' },
    { criterion_id: 2, level: 'developing', marks: 2, comment: '' },
  ]);
});
