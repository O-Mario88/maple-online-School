/**
 * A real build of /digest, opened without a link: it can't know whose week to show, so it says how the weekly
 * digest arrives and offers to sign in, rather than showing a sample family's week.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DigestScreen from '@/app/digest';

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/digest',
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <DigestScreen />
    </SafeAreaProvider>,
  );

describe('the digest without a link on a real build', () => {
  it('says how the weekly digest arrives and offers to sign in', async () => {
    await draw();
    expect(screen.getByText('Open your digest from its link')).toBeTruthy();
    expect(screen.queryByText(/Aisha/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in to see every week' }));
    expect(router.push).toHaveBeenCalledWith('/sign-in');
  });
});
