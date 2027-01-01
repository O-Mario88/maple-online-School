/** From a saved program to My Plan: nothing is added until the learner says so, and only what they ticked. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { mock } from '@/mock';

import { PlanStepsSheet, StepSheet } from './PlanStepsSheet';
import { savesNow, seedSaves, useCareerSaves } from './saved';

jest.mock('@/lib/today', () => ({ todayISO: () => '2027-01-01' }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const base = mock.learner.careerCompass.programs[0];
const program = { ...base, deadline: '2027-03-31' };

function Steps({ of = program, onView = jest.fn() }: { of?: typeof program; onView?: jest.Mock }) {
  const saves = useCareerSaves();
  return <PlanStepsSheet program={of} institution="Lake University" fit={{ status: 'meets', missing: [] }} actions={saves.actions} onView={onView} onClose={jest.fn()} />;
}

const seed = (owner: string) => seedSaves({ careers: [], programs: [program.id], actions: [] }, owner);

it('adds only the ticked steps, each for this program, then offers My Plan', async () => {
  seed('steps-1');
  const onView = jest.fn();
  await render(<Steps onView={onView} />);
  expect(screen.getByText(`${program.title}, Lake University`)).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox', { name: /Prepare your results slip/ }));
  expect(savesNow().actions).toEqual([]);
  await fireEvent.press(screen.getByRole('button', { name: 'Add 2 steps' }));
  expect(savesNow().actions.map((a) => [a.text, a.due, a.source])).toEqual([
    [`Check entry requirements: ${program.title}`, '2027-03-03', { kind: 'program', id: program.id }],
    [`Apply: ${program.title}`, '2027-03-31', { kind: 'program', id: program.id }],
  ]);
  await fireEvent.press(screen.getByRole('button', { name: 'View in My Plan' }));
  expect(onView).toHaveBeenCalledTimes(1);
});

it('says which steps are in the plan already, and adds none of them again', async () => {
  seed('steps-2');
  const first = await render(<Steps />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add 3 steps' }));
  await first.unmount();
  await render(<Steps />);
  expect(screen.getAllByText('In My Plan')).toHaveLength(3);
  expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'View in My Plan' })).toBeTruthy();
  expect(savesNow().actions).toHaveLength(3);
});

it('once the deadline has passed it waits for the learner’s own days', async () => {
  seed('steps-3');
  await render(<Steps of={{ ...program, deadline: '2026-12-01' }} />);
  expect(screen.getByText(/It has passed, so choose your own days/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add 3 steps' }));
  expect(savesNow().actions).toEqual([]);
});

it('changes a step’s words and removes it, leaving the saved program', async () => {
  seedSaves({ careers: [], programs: [program.id], actions: [{ id: 'a1', text: 'Apply', due: '2027-03-31', done: true }] }, 'steps-4');
  const shown = await render(<StepSheet step={savesNow().actions[0]} onClose={jest.fn()} />);
  await fireEvent.changeText(screen.getByLabelText('What to do'), ' Apply early ');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(savesNow().actions).toEqual([{ id: 'a1', text: 'Apply early', due: '2027-03-31', done: true }]);
  await shown.rerender(<StepSheet step={savesNow().actions[0]} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Remove step' }));
  expect(savesNow().actions).toEqual([]);
  expect(savesNow().programs).toEqual([program.id]);
});
