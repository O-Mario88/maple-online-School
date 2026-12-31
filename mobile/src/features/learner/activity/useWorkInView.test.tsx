/** "Continue" opens the next step at its heading, not halfway down it (iPhone, 25 Dec 2026). */
import { act, renderHook } from '@testing-library/react-native';

import type { PageTab, StepKey } from './activity-page';
import { useWorkInView } from './useWorkInView';

const scrollTo = jest.fn();
const layout = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 300, height: 900 } } }) as never;
const scrolled = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y } } }) as never;

type Shown = { tab: PageTab; step: StepKey };
async function page(offset: number) {
  const hook = await renderHook(({ tab, step }: Shown) => useWorkInView(tab, step), { initialProps: { tab: 'activity', step: 'understand' } as Shown });
  await act(async () => {
    hook.result.current.scroller.current = { scrollTo } as never;
    hook.result.current.onColumns(layout(300));
    hook.result.current.onWork(layout(500));
    hook.result.current.onScroll(scrolled(offset));
  });
  return hook;
}

beforeEach(() => scrollTo.mockClear());

test('a step opened from below its start is brought back to its start', async () => {
  const hook = await page(1200);
  await hook.rerender({ tab: 'activity', step: 'plan' });
  expect(scrollTo).toHaveBeenCalledTimes(1);
  const { y } = scrollTo.mock.calls[0][0];
  expect(y).toBeLessThanOrEqual(800);
  expect(y).toBeGreaterThan(770);
});

test('nothing moves when the start of the step is on screen, or when only the page is drawn again', async () => {
  const hook = await page(600);
  await hook.rerender({ tab: 'activity', step: 'plan' });
  await hook.rerender({ tab: 'activity', step: 'plan' });
  expect(scrollTo).not.toHaveBeenCalled();
});

test('another tab opens at the top of the page', async () => {
  const hook = await page(1200);
  await hook.rerender({ tab: 'part2', step: 'understand' });
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 0 }));
});
