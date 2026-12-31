import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { learnerPlan } from '@/mock/learner-plan';

import type { Kept } from './plan-api';
import { PlanSaveContext } from './plan-save';
import { usePlan } from './PlanViews';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), setParams: jest.fn() } }));

function withSaver(saved: Kept[]) {
  return function Saver({ children }: { children: ReactNode }) {
    return <PlanSaveContext.Provider value={(k) => saved.push(k)}>{children}</PlanSaveContext.Provider>;
  };
}

describe('the real page keeps each change to the plan', () => {
  it('saves a ticked focus item, a goal, a session, a subject and an adjusted plan', async () => {
    const saved: Kept[] = [];
    const { result } = await renderHook(() => usePlan(learnerPlan, []), { wrapper: withSaver(saved) });

    await act(() => result.current.toggle('f2'));
    expect(saved.at(-1)?.focus.find((f) => f.id === 'f2')?.done).toBe(true);

    await act(() => result.current.toggleGoal('g2'));
    expect(saved.at(-1)?.milestones.find((g) => g.id === 'g2')?.done).toBe(true);
    await act(() => result.current.addGoal('Sit a mock paper', 9));
    expect(saved.at(-1)?.milestones.at(-1)).toMatchObject({ title: 'Sit a mock paper', week: 9, done: false });

    await act(() => result.current.addSession({ day: 'Sun', start: '10:00', end: '10:40', subject: 'ICT', topic: 'Spreadsheets', kind: 'study' }));
    expect(saved.at(-1)?.sessions.at(-1)?.topic).toBe('Spreadsheets');

    await act(() => result.current.addSubject('ICT'));
    expect(saved.at(-1)?.subjects.at(-1)?.name).toBe('ICT');

    await act(() => {
      result.current.setGoal('UNEB UACE (S5–S6)');
      result.current.setWeeks(12);
    });
    const before = saved.length;
    await act(() => result.current.save());
    expect(saved).toHaveLength(before + 1);
    // Everything kept so far rides along with the new goal and length.
    expect(saved.at(-1)).toMatchObject({ goal: 'UNEB UACE (S5–S6)', weeks: 12, target: 'Oct 2027', style: 'Visual + Practice' });
    expect(saved.at(-1)?.subjects.at(-1)?.name).toBe('ICT');
    expect(saved.at(-1)?.focus.find((f) => f.id === 'f2')?.done).toBe(true);
  });

  it('puts the settings back when the sheet closes without saving, and moves late milestones into a shorter plan', async () => {
    const saved: Kept[] = [];
    const { result } = await renderHook(() => usePlan(learnerPlan, []), { wrapper: withSaver(saved) });
    await act(() => result.current.setAdjusting(true));
    await act(() => result.current.setGoal('UNEB UACE (S5–S6)'));
    await act(() => result.current.setAdjusting(false));
    expect(result.current.goal).toBe(learnerPlan.goal);
    expect(saved).toHaveLength(0);

    await act(() => result.current.addGoal('Sit a mock paper', learnerPlan.weeks));
    await act(() => result.current.setAdjusting(true));
    await act(() => result.current.setWeeks(8));
    await act(() => result.current.save());
    expect(saved.at(-1)?.weeks).toBe(8);
    expect(saved.at(-1)?.milestones.every((m) => m.week <= 8)).toBe(true);
    expect(result.current.adjusting).toBe(false);
  });

  it('keeps changes on screen only in the design build', async () => {
    const { result } = await renderHook(() => usePlan(learnerPlan, []));
    await act(() => result.current.toggle('f2'));
    expect(result.current.focus.find((f) => f.id === 'f2')?.done).toBe(true);
  });
});
