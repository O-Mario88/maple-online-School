/** After a try the learner is now and then asked about one question. They may answer or leave it. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { ExerciseAttempt } from './exercise';
import { ThinkAgain } from './ThinkAgain';

const attempt = (ask: ExerciseAttempt['ask'], thought = '') => ({ ask, thought }) as unknown as ExerciseAttempt;
const questions = [{ id: 7 }, { id: 9 }] as never;

test('a wrong answer asks what went wrong, by its number', async () => {
  const save = jest.fn();
  await render(<ThinkAgain attempt={attempt({ question: 9, kind: 'correct' })} questions={questions} busy={false} onSave={save} />);
  await fireEvent.changeText(screen.getByLabelText('Question 2: what went wrong, and how would you put it right?'), ' I forgot the 3. ');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(save).toHaveBeenCalledWith('I forgot the 3.');
  expect(screen.getByText('You can leave this. It never changes your score.')).toBeTruthy();
});

test('a right answer asks why it is right, and keeps what was written', async () => {
  await render(<ThinkAgain attempt={attempt({ question: 7, kind: 'explain' }, 'Both are halves.')} questions={questions} busy={false} onSave={jest.fn()} />);
  expect(screen.getByLabelText('Question 1: how do you know your answer is right?').props.value).toBe('Both are halves.');
});

test('most tries ask nothing', async () => {
  await render(<ThinkAgain attempt={attempt(null)} questions={questions} busy={false} onSave={jest.fn()} />);
  expect(screen.queryByText('Think again')).toBeNull();
});
