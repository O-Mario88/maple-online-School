/**
 * A real build of /pay, opened without a link: it can't know which invoice to show, so it says how a school's
 * payment link arrives and offers to sign in to the fees page, rather than showing a sample family's invoice.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PayLinkScreen from '@/app/pay';

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/pay',
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <PayLinkScreen />
    </SafeAreaProvider>,
  );

describe('the payment page without a link on a real build', () => {
  it("says how a school's payment link arrives and offers to sign in to pay fees", async () => {
    await draw();
    expect(screen.getByText('Open the payment link the school sent')).toBeTruthy();
    expect(screen.queryByText(/Kampala Hill School|Amina/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in to pay fees' }));
    expect(router.push).toHaveBeenCalledWith('/sign-in');
  });
});
