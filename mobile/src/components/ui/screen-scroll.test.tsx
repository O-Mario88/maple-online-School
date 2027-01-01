import { render, screen } from '@testing-library/react-native';
import { useContext, useEffect } from 'react';

import { ScrollHost } from '@/components/shell/bring-into-view';

import { Screen } from './screen';

jest.mock('expo-router', () => ({ router: {}, useIsFocused: () => true, usePathname: () => '/learn/subjects' }));
jest.mock('expo-router/head', () => () => null);

const seen = jest.fn();
function Part() {
  const host = useContext(ScrollHost);
  useEffect(() => void seen(host?.current));
  return null;
}

// A phone can only go to a part of the page through the page's own scroll. Without it, a result opened out of sight.
test('a page hands its scroll to the parts of it that come into view', async () => {
  await render(<Screen title="Mathematics"><Part /></Screen>);
  await screen.rerender(<Screen title="Mathematics"><Part /></Screen>);
  expect(seen.mock.lastCall?.[0]).toHaveProperty('scrollTo');
});
