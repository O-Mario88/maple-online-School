/** A learner's final defence of a project: told from the start, answered once the report is in, and then only read. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { Defence, type ProjectDefence } from './ProjectDefence';
import type { ProjectWorkApi } from './ProjectSteps';

const QUESTION = 'Which part did you do?';
const HAND_IN = { name: 'Hand In Your Defence' };
const defend = jest.fn().mockResolvedValue(undefined);
const work = { defend: { error: null, mutateAsync: defend } } as unknown as ProjectWorkApi;
const given = (over: Partial<ProjectDefence> = {}): ProjectDefence => ({ submission: 1, question: QUESTION, mode: 'written', answer: 'I weighed bed A.', recorded_by: '', created_at: '2027-02-12T08:00:00Z', ...over });

const draw = (defence: ProjectDefence | null, open: boolean) => render(<Defence team={3} question={QUESTION} defence={defence} open={open} reviewed work={work} />);

test('the question is told before the report is in, with nowhere to answer yet', async () => {
  await draw(null, false);
  expect(screen.getByText(QUESTION)).toBeTruthy();
  expect(screen.queryByRole('button', HAND_IN)).toBeNull();
});

test('the learner hands in their answer once the report is in', async () => {
  await draw(null, true);
  await fireEvent.press(screen.getByRole('button', HAND_IN));
  expect(defend).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText(QUESTION), ' I weighed bed A. ');
  await fireEvent.press(screen.getByRole('button', HAND_IN));
  expect(defend).toHaveBeenCalledWith('I weighed bed A.');
});

test('a record that none was given leaves the learner able to answer until they are assessed', async () => {
  const none = given({ mode: 'not_given', answer: 'Away since Monday.', recorded_by: 'Sarah Namuli' });
  await draw(none, true);
  expect(screen.getByText(/^No defence given, .*Away since Monday\./)).toBeTruthy();
  expect(screen.getByRole('button', HAND_IN)).toBeTruthy();
  await screen.unmount();
  await draw(none, false);
  expect(screen.queryByRole('button', HAND_IN)).toBeNull();
});

test('a defence that is in can only be read, and says who heard a spoken one', async () => {
  await draw(given({ mode: 'spoken', recorded_by: 'Sarah Namuli' }), false);
  expect(screen.getByText('I weighed bed A.')).toBeTruthy();
  expect(screen.getByText(/^Told to Sarah Namuli, /)).toBeTruthy();
  expect(screen.queryByRole('button', HAND_IN)).toBeNull();
});
