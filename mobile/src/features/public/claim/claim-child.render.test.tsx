/**
 * /claim-child for someone who isn't signed in (audit J01f-claim): the code they typed goes with them to sign-in or to
 * a new parent account, and brings them back. "Create a parent account" used to open sign-up as a learner, codeless.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { takeAfterSignIn } from '@/lib/auth/after-sign-in';

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
let mockStatus = 'signedOut';
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useAuth: () => ({ status: mockStatus }) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => '/claim-child',
}));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import ClaimChildScreen from '@/app/claim-child';

const page = () => (
  <QueryClientProvider client={new QueryClient()}>
    <ClaimChildScreen />
  </QueryClientProvider>
);

async function typeCode() {
  await fireEvent.changeText(screen.getByLabelText('Claim code'), 'abcd-efg2');
  await fireEvent.press(screen.getByText('Continue'));
}

beforeEach(() => {
  mockStatus = 'signedOut';
  jest.clearAllMocks();
  takeAfterSignIn();
});

it('opens sign-up as a parent with the code typed', async () => {
  await render(page());
  await typeCode();
  await fireEvent.press(screen.getByText('Create a parent account'));
  expect(router.push).toHaveBeenCalledWith('/sign-up?role=parent&code=ABCDEFG2');
  expect(takeAfterSignIn()).toBe('/claim-child?code=ABCDEFG2');
});

it('comes back with the code after signing in', async () => {
  await render(page());
  await typeCode();
  await fireEvent.press(screen.getByText('Sign in'));
  expect(router.push).toHaveBeenCalledWith('/sign-in');
  expect(takeAfterSignIn()).toBe('/claim-child?code=ABCDEFG2');
});

it('stops asking for an account once they are signed in', async () => {
  const view = await render(page());
  await typeCode();
  expect(screen.getByText('Create a parent account')).toBeTruthy();
  mockStatus = 'signedIn';
  await view.rerender(page());
  expect(screen.queryByText('Create a parent account')).toBeNull();
});
