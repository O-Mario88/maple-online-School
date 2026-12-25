/** The learning steps above an assignment's solution: who sees them, and that what is written is saved and handed in. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { assignmentThinking } from '@/mock/assignment-thinking';
import { assignmentWork } from '@/mock/assignment-work';

import { ThinkFirst } from './ThinkFirst';
import { useWorkspace, type Workspace } from './useWorkspace';
import type { Thinking, WorkActions, WorkPage } from './workspace';

const workWith = (thinking: Thinking | null): WorkPage =>
  ({ ...assignmentWork, version: 'v1', thinking, final_answer: '10 m', code: '', code_language: '', checklist: [], uploads: [], viva: { required: false }, editable: true, closed: false }) as unknown as WorkPage;
const actionsFor = () => ({ save: jest.fn(async () => 'v2'), submit: jest.fn(async () => undefined) }) as unknown as WorkActions;

function Page({ thinking, actions = actionsFor() }: { thinking: Thinking | null; actions?: WorkActions }) {
  const s: Workspace = useWorkspace(workWith(thinking), actions);
  return <ThinkFirst s={s} phone={false} />;
}

it('shows nothing on work without the steps, or under exam conditions', async () => {
  await render(<Page thinking={null} />);
  expect(screen.queryByText('Before you start')).toBeNull();
  await render(<Page thinking={{ ...assignmentThinking.garden, mode: 'exam' }} />);
  expect(screen.queryByText('Before you start')).toBeNull();
});

it('shows the prompts of guided work, and folds those of light work until they are asked for', async () => {
  const prompt = 'Which quantity will you call x, and what will you find first?';
  await render(<Page thinking={assignmentThinking.garden} />);
  expect(screen.getByText(prompt)).toBeTruthy();
  await screen.unmount();
  await render(<Page thinking={{ ...assignmentThinking.garden, mode: 'light' }} />);
  expect(screen.queryByText(prompt)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Show a prompt for Plan' }));
  expect(screen.getByText(prompt)).toBeTruthy();
});

it('opens folded once both notes are written', async () => {
  await render(<Page thinking={{ ...assignmentThinking.garden, plan: 'Try a square.' }} />);
  expect(screen.queryByLabelText('Plan. How will you do it?')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Show your understanding and plan' }));
  expect(screen.getByDisplayValue('Try a square.')).toBeTruthy();
});

it('saves and hands in the plan with the work, and sends none for work without the steps', async () => {
  const actions = actionsFor();
  const { result } = await renderHook(() => useWorkspace(workWith(assignmentThinking.garden), actions));
  await act(async () => result.current.think({ plan: 'Try a square.' }));
  await act(async () => void (await result.current.submit()));
  expect(actions.save).toHaveBeenCalledWith({ plan: 'Try a square.' }, 'v1');
  expect(actions.submit).toHaveBeenCalledWith(expect.objectContaining({ plan: 'Try a square.', understanding: assignmentThinking.garden.understanding }), 'v2');

  const plain = actionsFor();
  const other = await renderHook(() => useWorkspace(workWith(null), plain));
  await act(async () => void (await other.result.current.submit()));
  expect(plain.submit).toHaveBeenCalledWith(expect.not.objectContaining({ plan: expect.anything() }), 'v1');
});
