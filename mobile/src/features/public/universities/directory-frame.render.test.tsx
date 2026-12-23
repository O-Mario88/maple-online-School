/**
 * /universities is outside the signed-in app, so nothing above it says which portal a signed-in person is using. On a
 * phone the page draws the signed-in top bar, which needs to know: the frame supplies it instead of failing to load.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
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
  return { SignedInPhoneTop: () => <T>{`Top bar for the ${usePortal().portal}`}</T> };
});
jest.mock('@/components/shell/LearnerChrome', () => ({ LearnerChrome: ({ children }: { children: React.ReactNode }) => children }));

describe('the directory frame for a signed-in person on a phone', () => {
  it('draws the signed-in top bar and the page', async () => {
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <DirectoryFrame title="Universities" description="The directory">
            {(phone) => <Text>{phone ? 'The directory on a phone' : 'The directory on a laptop'}</Text>}
          </DirectoryFrame>
        </SafeAreaProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText('Top bar for the learner')).toBeTruthy();
    expect(screen.getByText('The directory on a phone')).toBeTruthy();
  });
});
