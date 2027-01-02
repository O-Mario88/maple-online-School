/**
 * Work that opens the next person when one is done: the page goes up to them, so a mark meant for one learner is
 * never given to another (iPhone, 1 January 2027).
 */
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ScrollHost, useNextInSight } from './bring-into-view';

const scrollTo = jest.fn();
const host = { current: { getInnerViewRef: () => ({}), scrollTo } } as never;
const wrapper = ({ children }: { children: ReactNode }) => <ScrollHost.Provider value={host}>{children}</ScrollHost.Provider>;
const card = { measureLayout: (_inside: unknown, at: (x: number, y: number) => void) => at(0, 640) };

interface Open {
  readonly who: string;
  readonly arrived: boolean;
}

const open = async (first: Open, follow = true) => {
  const drawn = await renderHook(
    ({ who, arrived }: Open) => {
      const place = useNextInSight(who, arrived, follow);
      return place;
    },
    { initialProps: first, wrapper },
  );
  drawn.result.current.current = card as never;
  return drawn;
};

beforeEach(() => scrollTo.mockClear());

test('goes to the next person once, and not when the page opens', async () => {
  const drawn = await open({ who: 'amina', arrived: true });
  expect(scrollTo).not.toHaveBeenCalled();

  await drawn.rerender({ who: 'brian', arrived: true });
  await drawn.rerender({ who: 'brian', arrived: true });
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 640 }));
});

test('goes again once the next person’s work has arrived, but not for the first person’s', async () => {
  const drawn = await open({ who: 'amina', arrived: false });
  await drawn.rerender({ who: 'amina', arrived: true });
  expect(scrollTo).not.toHaveBeenCalled();

  await drawn.rerender({ who: 'brian', arrived: false });
  await drawn.rerender({ who: 'brian', arrived: true });
  expect(scrollTo).toHaveBeenCalledTimes(2);
});

test('moves nothing where the page does not follow', async () => {
  const drawn = await open({ who: 'amina', arrived: true }, false);
  await drawn.rerender({ who: 'brian', arrived: true });
  expect(scrollTo).not.toHaveBeenCalled();
});
