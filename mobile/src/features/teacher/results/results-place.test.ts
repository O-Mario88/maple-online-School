import { renderHook } from '@testing-library/react-native';

import { activityKey, exerciseKey, openResults, useResultsHere, workKey } from './results-place';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockSet = jest.fn();
let mockParams: Record<string, string> = {};
let mockCanGoBack = true;
jest.mock('expo-router', () => ({
  router: { push: (to: string) => mockPush(to), back: () => mockBack(), canGoBack: () => mockCanGoBack, setParams: (p: object) => mockSet(p) },
  useLocalSearchParams: () => mockParams,
}));
beforeEach(() => jest.clearAllMocks());

const here = async (params: Record<string, string>) => {
  mockParams = params;
  return (await renderHook(() => useResultsHere())).result.current;
};

test('results open on Assignments, under the tab the work is marked from', () => {
  openResults('marking', workKey(12));
  openResults('projects', activityKey(3));
  openResults('exercises', exerciseKey(7));
  expect(mockPush.mock.calls.map(([to]) => to)).toEqual([
    '/teach/assignments?tab=marking&assignmentId=12&results=work-12&from=marking',
    '/teach/assignments?tab=projects&results=activity-3&from=marking',
    '/teach/assignments?tab=exercises&results=exercise-7&from=marking',
  ]);
});

test('an address that names no piece of work opens no results', async () => {
  expect((await here({ results: 'exercise-7' })).work).toBe('exercise-7');
  expect((await here({ results: 'anything/else' })).work).toBe('');
  expect((await here({})).work).toBe('');
});

test('they close to the page that opened them, or to their tab from a link', async () => {
  (await here({ results: 'work-1', from: 'marking' })).close();
  expect(mockBack).toHaveBeenCalledTimes(1);
  mockCanGoBack = false;
  (await here({ results: 'work-1', from: 'marking' })).close();
  mockCanGoBack = true;
  (await here({ results: 'work-1' })).close();
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(mockSet).toHaveBeenCalledTimes(2);
});
