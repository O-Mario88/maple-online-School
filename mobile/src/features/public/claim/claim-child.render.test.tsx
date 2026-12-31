/**
 * /claim-child for someone who isn't signed in (audit J01f-claim): the code they typed goes with them to sign-in or to
 * a new parent account, and brings them back. "Create a parent account" used to open sign-up as a learner, codeless.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { takeAfterSignIn } from '@/lib/auth/after-sign-in';
import { scannedClaimCode } from '@/lib/auth/claim-code';

jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), MOCK_DATA: false, mockData: () => null, mockApi: () => null }));
let mockStatus = 'signedOut';
let mockAllowed = true;
let mockScanned: ((read: { data: string }) => void) | undefined;
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [null, async () => ({ granted: mockAllowed, canAskAgain: false })],
  CameraView: (props: { onBarcodeScanned?: (read: { data: string }) => void }) => {
    mockScanned = props.onBarcodeScanned;
    return null;
  },
}));
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ ...jest.requireActual('@/lib/api/client'), api: { POST: (...a: unknown[]) => mockPost(...a) } }));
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
  mockAllowed = true;
  mockScanned = undefined;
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

// The approved design scans the card; a real build asked for its code typed (acceptance audit A108).
it('scans the card with the camera and asks whether the child is theirs', async () => {
  mockStatus = 'signedIn';
  mockPost.mockResolvedValue({ data: { learner: 'Liam Okello', class_level: 'S1', school: 'Acceptance High School' } });
  await render(page());
  await fireEvent.press(screen.getByText('Open Camera and Scan QR Code'));
  await act(async () => mockScanned?.({ data: 'https://example.org/win-a-prize' }));
  expect(screen.getByText(/isn’t a Parent Claim card/)).toBeTruthy();
  expect(mockPost).not.toHaveBeenCalled();
  await act(async () => mockScanned?.({ data: 'https://maple.example/claim-child?code=ABCD-EFG2' }));
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPost).toHaveBeenCalledWith('/api/v1/family/claim-codes/check/', { body: { code: 'ABCDEFG2' } });
  expect(await screen.findByText('Liam Okello')).toBeTruthy();
});

it('says how to go on when the camera is not allowed', async () => {
  mockAllowed = false;
  await render(page());
  await fireEvent.press(screen.getByText('Open Camera and Scan QR Code'));
  expect(await screen.findByText(/The camera is off for Maple/)).toBeTruthy();
  expect(screen.getByLabelText('Claim code')).toBeTruthy();
});

it('reads a claim code only from a claim card', () => {
  expect(scannedClaimCode('https://maple.example/claim-child?code=ABCD-EFG2')).toBe('ABCDEFG2');
  expect(scannedClaimCode('ABCD-EFG2')).toBe('ABCDEFG2');
  expect(scannedClaimCode('https://elsewhere.example/?code=ABCD-EFG2')).toBeNull();
  expect(scannedClaimCode('ABCDEFGHJK23')).toBeNull();
});
