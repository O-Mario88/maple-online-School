/**
 * A real build of quick sign-in, on the API:
 * - /qr-sign-in: a shared computer shows the approved design on a code from the API: a QR code a phone can scan,
 *   the code itself and how long it lasts (Edwin, 23 Dec 2026: a real code in the design's box);
 * - More: a signed-in phone scans that code, or types it, and confirms to sign the computer in;
 * - /qr-login: a learner scans their school badge with the camera, or types the code printed on it, then its 4-digit PIN.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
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
let mockWidth = 390;
jest.mock('@/lib/window-size', () => ({ ...jest.requireActual('@/lib/window-size'), useWindowDimensions: () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 }) }));
let mockScanned: ((read: { data: string }) => void) | undefined;

jest.mock('./quick-api', () => ({
  ...jest.requireActual('./quick-api'),
  useQrSignIn: () => ({ state: mockQr, renew: mockRenew }),
  useApproveCode: () => ({ submit: mockApprove, busy: false, error: null }),
  useBadgeSignIn: () => ({ submit: mockBadge, busy: false, error: null }),
}));
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()],
  CameraView: (props: { onBarcodeScanned?: (read: { data: string }) => void }) => {
    mockScanned = props.onBarcodeScanned;
    return null;
  },
}));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null, DESIGN_DATA: false }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: 'learner' }) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/qr-login',
  router: { push: jest.fn(), navigate: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a), back: jest.fn(), canGoBack: () => false },
}));

const frame = (width: number) => ({ frame: { x: 0, y: 0, width, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } });
const draw = (page: React.ReactElement, width = 390) => {
  mockWidth = width;
  return render(<SafeAreaProvider initialMetrics={frame(width)}>{page}</SafeAreaProvider>);
};

beforeEach(() => {
  mockQr = { status: 'starting' };
  mockRenew.mockReset();
  mockApprove.mockReset().mockResolvedValue({ status: 'done', value: undefined });
  mockBadge.mockReset().mockResolvedValue({ status: 'done', value: undefined });
  mockReplace.mockReset();
  mockScanned = undefined;
});

describe('a shared computer signs in with a phone', () => {
  it('shows the approved design on the API’s code: a QR code to scan, the code and how long it lasts', async () => {
    mockQr = { status: 'showing', code: 'MPL-4K7Q', device: 'Chrome on a Mac', expiresAt: Date.now() + 90_000 };
    await draw(<QrSignInScreen />);
    expect(screen.getByText('Chrome on a Mac')).toBeTruthy();
    expect(screen.getByText('MPL-4K7Q')).toBeTruthy();
    expect(screen.getByLabelText('Sign-in code MPL-4K7Q')).toBeTruthy();
    expect(screen.getByText(/Open Maple on your phone, tap Scan, and point it here\. The code changes in \d+ seconds\./)).toBeTruthy();
    expect(screen.getByText('Signing in on a phone?')).toBeTruthy();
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

  it('fills in the code a phone scanned, and signs the computer in only once they confirm', async () => {
    await draw(<MoreScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Scan' }));
    await act(async () => mockScanned?.({ data: 'MPL-4K7Q' }));
    expect(screen.getByLabelText('Code on the computer').props.value).toBe('MPL-4K7Q');
    expect(mockApprove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign the computer in' }));
    expect(mockApprove).toHaveBeenCalledWith('MPL-4K7Q');
  });

  it('says when a scanned QR code is not a Maple sign-in code', async () => {
    await draw(<MoreScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Scan' }));
    await act(async () => mockScanned?.({ data: 'https://example.org/win-a-prize' }));
    expect(screen.getByText(/isn’t a Maple sign-in code/)).toBeTruthy();
    expect(screen.getByLabelText('Code on the computer').props.value).toBe('');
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
    it(`sends the badge's code as typed and its PIN, asking for no class code (${name})`, async () => {
      await draw(<QrLoginScreen />, width);
      expect(screen.queryByText(/class code/i)).toBeNull();
      if (width < 900) await fireEvent.press(screen.getByRole('button', { name: 'Or enter your badge code' }));
      await fireEvent.changeText(screen.getByLabelText('Badge code'), 'abcd efgh jk23');
      for (const [i, d] of ['1', '2', '3', '4'].entries()) await fireEvent.changeText(screen.getByLabelText(`PIN digit ${i + 1}`), d);
      await fireEvent.press(screen.getByRole('button', { name: /Log in to My Class/ }));
      expect(mockBadge).toHaveBeenCalledWith({ badge: 'ABCDEFGHJK23', pin: '1234' });
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
  }

  it('scans the badge inside the design’s frame, then asks only for the PIN', async () => {
    await draw(<QrLoginScreen />);
    expect(screen.getByText('Scan Your QR Badge')).toBeTruthy();
    expect(mockScanned).toBeUndefined();
    await fireEvent.press(screen.getByRole('button', { name: 'Open the camera to scan your badge' }));
    await act(async () => mockScanned?.({ data: 'https://example.org/win-a-prize' }));
    expect(screen.getByText(/isn’t a Maple badge/)).toBeTruthy();
    await act(async () => mockScanned?.({ data: 'ABCDEFGHJK23' }));
    expect(screen.queryByText(/isn’t a Maple badge/)).toBeNull();
    expect(screen.getByLabelText('Badge code').props.value).toBe('ABCDEFGHJK23');
    expect(mockBadge).not.toHaveBeenCalled();
    for (const [i, d] of ['1', '2', '3', '4'].entries()) await fireEvent.changeText(screen.getByLabelText(`PIN digit ${i + 1}`), d);
    await fireEvent.press(screen.getByRole('button', { name: /Log in to My Class/ }));
    expect(mockBadge).toHaveBeenCalledWith({ badge: 'ABCDEFGHJK23', pin: '1234' });
  });

  it('says why a badge was refused', async () => {
    mockBadge.mockResolvedValue({ status: 'failed', error: new Error('That badge and PIN don’t match. Check them and try again.') });
    await draw(<QrLoginScreen />, 1280);
    await fireEvent.changeText(screen.getByLabelText('Badge code'), 'ABCDEFGHJK23');
    for (const [i, d] of ['1', '2', '3', '4'].entries()) await fireEvent.changeText(screen.getByLabelText(`PIN digit ${i + 1}`), d);
    await fireEvent.press(screen.getByRole('button', { name: /Log in to My Class/ }));
    expect(await screen.findByText(/don’t match/)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
