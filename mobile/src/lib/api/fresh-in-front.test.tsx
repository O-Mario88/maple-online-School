import { renderHook } from '@testing-library/react-native';

import { useFreshInFront } from './fresh-in-front';

let mockInFront = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockInFront }));

it('reads again when the page comes back into view, and not when it first opens', async () => {
  mockInFront = true;
  const refetch = jest.fn();
  const page = await renderHook(() => useFreshInFront({ refetch }));
  expect(refetch).not.toHaveBeenCalled();
  mockInFront = false;
  await page.rerender({});
  expect(refetch).not.toHaveBeenCalled();
  mockInFront = true;
  await page.rerender({});
  expect(refetch).toHaveBeenCalledTimes(1);
  await page.rerender({});
  expect(refetch).toHaveBeenCalledTimes(1);
});

it('leaves alone a read that is switched off', async () => {
  mockInFront = false;
  const refetch = jest.fn();
  const page = await renderHook(() => useFreshInFront({ refetch, isEnabled: false }));
  mockInFront = true;
  await page.rerender({});
  expect(refetch).not.toHaveBeenCalled();
});
