/**
 * The questions a teacher puts in a lesson's video: each opens when the video reaches it and waits for the learner,
 * the video never stops by itself, and the teacher's note shows only beside the learner's own answer.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { LessonPrompt } from './lesson-data';
import { WatchPrompts } from './WatchPrompts';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
const { toast } = jest.requireMock<{ toast: jest.Mock }>('@/lib/toast');

const prompt = (over: Partial<LessonPrompt>): LessonPrompt => ({ id: 1, at: 100, kind: 'predict', prompt: 'What do we add to both sides?', caption: 'We need a perfect square.', reply: null, note: '', ...over });
const two = [prompt({}), prompt({ id: 2, at: 400, kind: 'takeaway', prompt: 'What will you remember?', caption: '' })];
const said = (text: string, skipped = false) => ({ text, skipped, at: '2026-12-25T08:00:00Z' });

describe("a video's questions", () => {
  it('say where the first one comes until the video reaches it', async () => {
    await render(<WatchPrompts prompts={two} pos={0} onWrite={jest.fn()} answer={jest.fn()} />);
    expect(screen.getByText('Your teacher put 2 questions in this video. The first comes at 1:40.')).toBeTruthy();
    expect(screen.queryByLabelText('What do we add to both sides?')).toBeNull();
    await screen.rerender(<WatchPrompts prompts={two} pos={100} onWrite={jest.fn()} answer={jest.fn()} />);
    expect(screen.getByLabelText('What do we add to both sides?')).toBeTruthy();
    expect(screen.getByText('At 1:40: “We need a perfect square.”')).toBeTruthy();
  });

  it('pause the video when the learner starts to write, and keep their answer before showing the note', async () => {
    const onWrite = jest.fn();
    const answer = jest.fn().mockResolvedValue({ ...two[0], reply: said('25'), note: 'Half of b, squared.' });
    await render(<WatchPrompts prompts={two} pos={120} onWrite={onWrite} answer={answer} />);
    const box = screen.getByLabelText('What do we add to both sides?');
    await fireEvent(box, 'focus');
    expect(onWrite).toHaveBeenCalled();
    await fireEvent.changeText(box, ' 25 ');
    await fireEvent.press(screen.getByText('Keep My Answer'));
    expect(answer).toHaveBeenCalledWith(1, '25', false);
    expect(await screen.findByText('Half of b, squared.')).toBeTruthy();
    expect(screen.getByText('25')).toBeTruthy();
    expect(screen.queryByLabelText('What do we add to both sides?')).toBeNull();
  });

  it('wait on the same question while the video runs on to the next or is wound back', async () => {
    await render(<WatchPrompts prompts={two} pos={110} onWrite={jest.fn()} answer={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText('What do we add to both sides?'), 'Half of');
    await screen.rerender(<WatchPrompts prompts={two} pos={500} onWrite={jest.fn()} answer={jest.fn()} />);
    expect(screen.getByLabelText('What do we add to both sides?').props.value).toBe('Half of');
    await screen.rerender(<WatchPrompts prompts={two} pos={10} onWrite={jest.fn()} answer={jest.fn()} />);
    expect(screen.getByLabelText('What do we add to both sides?').props.value).toBe('Half of');
  });

  it('may be left, and answered later', async () => {
    const answer = jest.fn().mockResolvedValue({ ...two[0], reply: said('', true) });
    await render(<WatchPrompts prompts={two} pos={110} onWrite={jest.fn()} answer={answer} />);
    await fireEvent.press(screen.getByText('Leave It'));
    expect(answer).toHaveBeenCalledWith(1, '', true);
    await fireEvent.press(await screen.findByLabelText('Answer: What do we add to both sides?'));
    expect(screen.getByLabelText('What do we add to both sides?')).toBeTruthy();
  });

  it('keep what was written when it could not be saved', async () => {
    await render(<WatchPrompts prompts={two} pos={110} onWrite={jest.fn()} answer={jest.fn().mockRejectedValue(new Error("You've already answered this question."))} />);
    await fireEvent.changeText(screen.getByLabelText('What do we add to both sides?'), '25');
    await act(async () => {
      await fireEvent.press(screen.getByText('Keep My Answer'));
    });
    expect(toast).toHaveBeenCalledWith("You've already answered this question.");
    expect(screen.getByLabelText('What do we add to both sides?').props.value).toBe('25');
  });

  it('are not there for a video without any', async () => {
    await render(<WatchPrompts prompts={[]} pos={0} onWrite={jest.fn()} answer={jest.fn()} />);
    expect(screen.toJSON()).toBeNull();
  });
});
