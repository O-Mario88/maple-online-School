/** Assessing a project's members: nobody before their own defence, which the teacher may hear and write down. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { AssessMembers } from './AssessMembers';
import type { StaffTeam } from './projects-api';

const mockHear = jest.fn().mockResolvedValue(undefined);
jest.mock('./projects-api', () => ({
  useHearDefence: () => ({ error: null, mutateAsync: mockHear }),
  useAssessMember: () => ({ error: null, mutateAsync: jest.fn() }),
  useTeamReview: () => ({ giveBack: { error: null, mutateAsync: jest.fn() } }),
}));

const defence = (submission: number) => ({ submission, question: 'Which part did you do?', mode: 'written', answer: `Answer ${submission}`, recorded_by: '', created_at: '2027-02-12T08:00:00Z' });
const team = (defences: ReturnType<typeof defence>[], question = 'Which part did you do?', ownPart = true) =>
  ({
    id: 4,
    final_submissions: 2,
    marks: [],
    activity: { project: { defence_question: question }, rubric: { criteria: [] } },
    members: [{ learner_id: 7, name: 'Amina', responsibility: '', contribution: 'Weighed', attempt_status: 'submitted', attempt: { id: 9, self_assessment: {}, reflection: '' }, defences, own_part: ownPart }],
  }) as unknown as StaffTeam;
const ASSESS = { name: 'Assess Amina' };

test('a member is assessed only once they have defended the latest report', async () => {
  await render(<AssessMembers team={team([defence(1)])} onDone={jest.fn()} />);
  expect(screen.getByText('Defence of hand-in 1')).toBeTruthy();
  expect(screen.queryByRole('button', ASSESS)).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('What Amina said'), ' She explained the table. ');
  await fireEvent.press(screen.getByRole('button', { name: 'Keep the Defence' }));
  expect(mockHear).toHaveBeenCalledWith({ learner: 7, text: 'She explained the table.', given: true });
  await fireEvent.press(screen.getByRole('button', { name: 'No Defence Given' }));
  expect(mockHear).toHaveBeenLastCalledWith({ learner: 7, text: 'She explained the table.', given: false });
});

test('the defence sits beside the rubric once it is in', async () => {
  await render(<AssessMembers team={team([defence(2), defence(1)])} onDone={jest.fn()} />);
  expect(screen.getByText('Final defence')).toBeTruthy();
  expect(screen.getByRole('button', ASSESS)).toBeTruthy();
});

test('a project with no defence is assessed as before', async () => {
  await render(<AssessMembers team={team([], '')} onDone={jest.fn()} />);
  expect(screen.getByRole('button', ASSESS)).toBeTruthy();
  expect(screen.queryByLabelText('What Amina said')).toBeNull();
});

test('a silent member of a group is asked what they did before they are assessed', async () => {
  await render(<AssessMembers team={team([], '', false)} onDone={jest.fn()} />);
  expect(screen.queryByRole('button', ASSESS)).toBeNull();
  expect(screen.getByText('What was your own part in this project?')).toBeTruthy();
  expect(screen.getByText(/hasn’t given anything of their own yet/)).toBeTruthy();
});
