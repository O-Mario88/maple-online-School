/** "Completed interest assessment" is said only to a learner who has finished it: a new learner has nothing ticked. */
import { act, renderHook } from '@testing-library/react-native';

import { mock } from '@/mock';

import { useCompass } from './useCompass';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), setParams: jest.fn() }, useIsFocused: () => true }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ hasFeature: () => true }) }));

const cc = mock.learner.careerCompass;
const fresh = { ...cc, answers: { interests: [], strengths: [], environments: [] }, preferences: {} };
const ticked = (x: ReturnType<typeof useCompass>) => x.progress.steps.find((s) => s.label === 'Completed interest assessment')?.done;

it('is not ticked for a learner who has never taken it', async () => {
  const { result } = await renderHook(() => useCompass(fresh));
  expect(result.current.assessed).toBe(false);
  expect(ticked(result.current)).toBe(false);
  expect(result.current.progress.journey[0].status).toBe('current');
});

it('is not ticked while the learner is still picking', async () => {
  const { result } = await renderHook(() => useCompass(fresh));
  await act(async () => result.current.startAssessment());
  await act(async () => result.current.setAnswers(cc.answers));
  expect(ticked(result.current)).toBe(false);
});

it('is ticked for a learner whose finished answers are kept', async () => {
  const { result } = await renderHook(() => useCompass(cc));
  expect(ticked(result.current)).toBe(true);
});
