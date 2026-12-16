/**
 * The lesson's Quick Check: in a real build the API marks the learner's pick and keeps it; in a sample
 * build the sample's answer marks it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { LessonCheck } from './lesson-data';
import { QuickCheck } from './LessonParts';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
const { toast } = jest.requireMock<{ toast: jest.Mock }>('@/lib/toast');

const check: LessonCheck = { question: 'Complete the square: x² + 10x + ___', options: ['5', '10', '25', '100'] };

describe('the quick check in a real build', () => {
  it('sends the pick to be marked and shows what came back', async () => {
    const mark = jest.fn().mockResolvedValue({ choice: 2, correct: true, note: 'Half of 10 is 5, and 5² = 25.' });
    await render(<QuickCheck check={check} mark={mark} />);
    await fireEvent.press(screen.getByText('25'));
    expect(mark).toHaveBeenCalledWith(2);
    expect(await screen.findByText('Correct')).toBeTruthy();
    expect(screen.getByText('Half of 10 is 5, and 5² = 25.')).toBeTruthy();
  });

  it('says so when the pick could not be marked', async () => {
    await render(<QuickCheck check={check} mark={jest.fn().mockRejectedValue(new Error('offline'))} />);
    await fireEvent.press(screen.getByText('10'));
    await screen.findByText('10');
    expect(toast).toHaveBeenCalledWith("Couldn't check that answer. Please try again.");
    expect(screen.queryByText('Correct')).toBeNull();
  });
});

describe('the quick check in a sample build', () => {
  it("marks the pick against the sample's answer", async () => {
    await render(<QuickCheck check={{ ...check, answer: 2, right: 'Right.', wrong: 'Halve it first.' }} />);
    await fireEvent.press(screen.getByText('5'));
    expect(screen.getByText('Not quite')).toBeTruthy();
    expect(screen.getByText('Halve it first.')).toBeTruthy();
  });
});
