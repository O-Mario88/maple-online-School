/** "Explore related careers" from a subject's progress: the explorer opens on that subject, and says so when Maple links no career to it. */
import { act, renderHook } from '@testing-library/react-native';

import { mock } from '@/mock';

import { useCompass } from './useCompass';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), setParams: jest.fn() }, useIsFocused: () => true }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ hasFeature: () => true }) }));

const cc = mock.learner.careerCompass;
const subject = cc.careers[0].strengths[0];
const withIt = cc.careers.filter((c) => c.strengths.includes(subject)).length;

it('shows the careers that build on the subject, then all of them once cleared', async () => {
  const { result } = await renderHook(() => useCompass(cc, 'explorer', undefined, subject.toUpperCase()));
  expect(result.current.asked).toEqual({ subject: subject.toUpperCase(), linked: true });
  expect(result.current.found).toHaveLength(withIt);
  await act(async () => result.current.clearExplorer());
  expect(result.current.found).toHaveLength(cc.careers.length);
});

it('hides no career when none is linked to the subject', async () => {
  const { result } = await renderHook(() => useCompass(cc, 'explorer', undefined, 'Kiswahili'));
  expect(result.current.asked).toEqual({ subject: 'Kiswahili', linked: false });
  expect(result.current.found).toHaveLength(cc.careers.length);
});

it('opens as before without a subject', async () => {
  const { result } = await renderHook(() => useCompass(cc, 'explorer'));
  expect(result.current.asked).toBeNull();
});
