/**
 * A real build of quick sign-in, on the API:
 * - /qr-sign-in: a shared computer shows a code from the API, to type on a signed-in phone (no stand-in QR pattern);
 * - More: a signed-in phone types that code to sign the computer in;
 * - /qr-login: a learner types the code printed on their school badge and its 4-digit PIN (no camera, no class code).
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import MoreScreen from '@/app/(app)/more';
import QrLoginScreen from '@/app/qr-login';
import QrSignInScreen from '@/app/qr-sign-in';

import type { QrState } from './quick-api';

let mockQr: QrState = { status: 'starting' };
const mockRenew = jest.fn();
const mockApprove = jest.fn();
const mockBadge = jest.fn();
const mockReplace = jest.fn();

jest.mock('./quick-api', () => ({
  ...jest.requireActual('./quick-api'),
  useQrSignIn: () => ({ state: mockQr, renew: mockRenew }),
  useApproveCode: () => ({ submit: mockApprove, busy: false, error: null }),
  useBadgeSignIn: () => ({ submit: mockBadge, busy: false, error: null }),
}));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null, DESIGN_DATA: false }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: 'learner' }) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/qr-login',
  router: { push: jest.fn(), navigate: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a), back: jest.fn(), canGoBack: () => false },
}));

const frame = (width: number) => ({ frame: { x: 0, y: 0, width, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } });
const draw = (page: React.ReactElement, width = 390) => render(<SafeAreaProvider initialMetrics={frame(width)}>{page}</SafeAreaProvider>);

beforeEach(() => {
  mockQr = { status: 'starting' };
  mockRenew.mockReset();
  mockApprove.mockReset().mockResolvedValue({ status: 'done', value: undefined });
  mockBadge.mockReset().mockResolvedValue({ status: 'done', value: undefined });
  mockReplace.mockReset();
});

describe('a shared computer signs in with a phone', () => {
  it('shows the code from the API and how to approve it, with no stand-in QR pattern', async () => {
    mockQr = { status: 'showing', code: 'MPL-4K7Q', expiresAt: Date.now() + 90_000 };
    await draw(<QrSignInScreen />);
    expect(screen.getByText('MPL-4K7Q')).toBeTruthy();
    expect(screen.getByText(/go to More, choose “Sign in on a computer”/)).toBeTruthy();
    expect(screen.queryByText(/Classroom laptop/)).toBeNull();
    expect(screen.queryByText(/tap Scan/)).toBeNull();
  });

  it('offers a new code once one runs out', async () => {
    mockQr = { status: 'expired' };
    await draw(<QrSignInScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Show a new code' }));
    expect(mockRenew).toHaveBeenCalled();
  });

  it('goes home once the phone approved it', async () => {
    mockQr = { status: 'signedIn' };
    await draw(<QrSignInScreen />);
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('lets a signed-in phone approve the code it was shown, however it was typed', async () => {
    await draw(<MoreScreen />);
    await fireEvent.changeText(screen.getByLabelText('Code on the computer'), ' mpl-4k7q ');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign the computer in' }));
    expect(mockApprove).toHaveBeenCalledWith('MPL-4K7Q');
    expect(await screen.findByText(/The computer is signing in as you/)).toBeTruthy();
  });

  it('says when a typed code is not one, without sending it', async () => {
    await draw(<MoreScreen />);
    await fireEvent.changeText(screen.getByLabelText('Code on the computer'), 'MPL-12');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign the computer in' }));
    expect(mockApprove).not.toHaveBeenCalled();
    expect(screen.getByText(/MPL- and four letters or numbers/)).toBeTruthy();
  });
});

describe('a learner signs in with their school badge', () => {
  for (const [name, width] of [['phone', 390], ['desk', 1280]] as const) {
    it(`sends the badge's code and PIN, with no camera or class code (${name})`, async () => {
      await draw(<QrLoginScreen />, width);
      for (const missing of [/class code/i, /Open the camera/, /Point your camera/, /Scan Your QR Badge/]) expect(screen.queryByText(missing)).toBeNull();
      await fireEvent.changeText(screen.getByLabelText('Badge code'), 'abcd efgh jk23');
      for (const [i, d] of ['1', '2', '3', '4'].entries()) await fireEvent.changeText(screen.getByLabelText(`PIN digit ${i + 1}`), d);
      await fireEvent.press(screen.getByRole('button', { name: /Log in to My Class/ }));
      expect(mockBadge).toHaveBeenCalledWith({ badge: 'ABCDEFGHJK23', pin: '1234' });
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
  }

  it('says why a badge was refused', async () => {
    mockBadge.mockResolvedValue({ status: 'failed', error: new Error('That badge and PIN don’t match. Check them and try again.') });
    await draw(<QrLoginScreen />);
    await fireEvent.changeText(screen.getByLabelText('Badge code'), 'ABCDEFGHJK23');
    for (const [i, d] of ['1', '2', '3', '4'].entries()) await fireEvent.changeText(screen.getByLabelText(`PIN digit ${i + 1}`), d);
    await fireEvent.press(screen.getByRole('button', { name: /Log in to My Class/ }));
    expect(await screen.findByText(/don’t match/)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
