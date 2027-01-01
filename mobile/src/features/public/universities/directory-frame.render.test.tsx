/**
 * /universities is outside the signed-in app, so nothing above it says which portal a signed-in person is using. On a
 * phone the page draws the signed-in top bar, which needs to know: the frame supplies it instead of failing to load.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DirectoryFrame } from './DirectoryFrame';

jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ status: 'signedIn' }),
  useMe: () => ({ data: undefined, isLoading: false }),
}));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null, mockApi: () => null }));
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: 390, height: 844 }) }));
jest.mock('@/components/shell/PhoneTop', () => {
  const { Text: T } = jest.requireActual('react-native');
  const { usePortal } = jest.requireActual('@/lib/portal-context');
  const { useSwitcher } = jest.requireActual('@/lib/switcher-context');
  return {
    SignedInPhoneTop: () => {
      const account = useSwitcher();
      return (
        <>
          <T>{`Top bar for the ${usePortal().portal}`}</T>
          <T onPress={account?.open}>Profile</T>
        </>
      );
    },
  };
});
let mockPhoneApp = false;
jest.mock('@/lib/phone-app', () => ({ usePhoneApp: () => mockPhoneApp }));
jest.mock('@/components/shell/PortalTabs', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { PortalTabs: ({ path }: { path: string }) => <T>{`Bottom bar on ${path}`}</T> };
});
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), usePathname: () => '/universities' }));
jest.mock('@/components/shell/LearnerChrome', () => ({ LearnerChrome: ({ children }: { children: React.ReactNode }) => children }));

describe('the directory frame for a signed-in person on a phone', () => {
  const draw = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <DirectoryFrame title="Universities" description="The directory">
            {(phone) => <Text>{phone ? 'The directory on a phone' : 'The directory on a laptop'}</Text>}
          </DirectoryFrame>
        </SafeAreaProvider>
      </QueryClientProvider>,
    );

  it('draws the signed-in top bar and the page', async () => {
    mockPhoneApp = false;
    await draw();
    expect(screen.getByText('Top bar for the learner')).toBeTruthy();
    expect(screen.getByText('The directory on a phone')).toBeTruthy();
    // Mobile web and tablets keep the menu button in the top bar, and no bottom bar here.
    expect(screen.queryByText(/Bottom bar/)).toBeNull();
  });

  // The top bar's profile button did nothing here: the account menu was only inside the signed-in app.
  it('opens the account menu from the top bar', async () => {
    await draw();
    expect(screen.queryByText('Sign out')).toBeNull();
    await act(async () => fireEvent.press(screen.getByText('Profile')));
    expect(screen.getByText('Sign out')).toBeTruthy();
  });

  // In the phone apps the top bar has no menu button, so without the bottom bar this page would have no menu at all.
  it('has the bottom bar in the phone apps', async () => {
    mockPhoneApp = true;
    await draw();
    expect(screen.getByText('Bottom bar on /universities')).toBeTruthy();
  });
});
