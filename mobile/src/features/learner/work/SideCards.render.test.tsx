/** The checklist card beside a learner's work: a greyed Submit assignment says why. */
import { render, screen } from '@testing-library/react-native';

import { assignmentWork } from '@/mock/assignment-work';

import { ChecklistCard } from './SideCards';
import { useWorkspace } from './useWorkspace';
import type { WorkActions, WorkPage } from './workspace';

const CLOSED = 'This assignment has closed, so work can no longer be submitted.';
const actions = { save: jest.fn(async () => 'v2'), submit: jest.fn(async () => undefined) } as unknown as WorkActions;

function Card({ closed, tab = 'work' }: { closed: boolean; tab?: 'work' | 'submit' }) {
  const work = { ...assignmentWork, version: 'v1', thinking: null, final_answer: '10 m', code: '', code_language: '', checklist: [], uploads: [], viva: { required: false }, editable: true, closed } as unknown as WorkPage;
  const s = useWorkspace(work, actions);
  return <ChecklistCard s={s} tab={tab} onTab={jest.fn()} onWork={jest.fn()} />;
}

describe('the checklist card', () => {
  it('says why Submit assignment is off once the assignment has closed', async () => {
    await render(<Card closed />);
    expect(screen.getByRole('button', { name: 'Submit assignment' })).toBeDisabled();
    expect(screen.getByText(CLOSED)).toBeTruthy();
  });

  it('says it once: on the Submit tab the work itself says it, and open work says nothing', async () => {
    await render(<Card closed tab="submit" />);
    expect(screen.queryByText(CLOSED)).toBeNull();
    await screen.unmount();
    await render(<Card closed={false} />);
    expect(screen.queryByText(CLOSED)).toBeNull();
  });
});
