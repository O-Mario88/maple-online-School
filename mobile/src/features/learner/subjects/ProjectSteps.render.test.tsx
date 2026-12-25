/** A learner's own part of group work: one still missing stays open after the team hands in, one that is in does not. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ActivityAttempt, ActivityDetail } from './activity';
import { Contribution, type ProjectWorkApi } from './ProjectSteps';

const activity = { status: 'published', rubric: { criteria: [] } } as unknown as ActivityDetail;
const attempt = (status: string) => ({ status, self_assessment: {} }) as unknown as ActivityAttempt;
const save = jest.fn().mockResolvedValue(undefined);
const work = { saveContribution: { error: null, mutateAsync: save } } as unknown as ProjectWorkApi;
const BOX = 'What did you do yourself?';

const draw = (status: string, contribution: string) => render(<Contribution activity={activity} attempt={attempt(status)} contribution={contribution} work={work} />);

test('a missing part can be written after the team has handed in', async () => {
  await draw('submitted', '');
  await fireEvent.changeText(screen.getByLabelText(BOX), ' I drew the table. ');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(save).toHaveBeenCalledWith({ contribution: 'I drew the table.', self_assessment: {} });
});

test('a part that was handed in can only be read', async () => {
  await draw('submitted', 'I measured the beds.');
  expect(screen.getByText('I measured the beds.')).toBeTruthy();
  expect(screen.queryByLabelText(BOX)).toBeNull();
});

test('nothing is asked for once the learner is assessed', async () => {
  await draw('assessed', '');
  expect(screen.queryByLabelText(BOX)).toBeNull();
});
