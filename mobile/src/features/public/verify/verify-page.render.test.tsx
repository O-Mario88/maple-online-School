/**
 * A real build of /verify checks a certificate by the ID typed in, or the one its QR opens (?id=), and shows it
 * as Maple holds it: genuine, withdrawn, or no Maple certificate at all.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import VerifyScreen from '@/app/verify';

import type { CertificateState } from './verify-api';

const genuine = { code: 'CERT-7F3K-21', holder: 'Daniel Okello', title: 'Algebra Foundations', issuer: 'Maple Online School', issued_on: '2026-08-14', competencies: ['Factorising'], status: 'valid' as const };
let mockParams: { id?: string } = {};
const mockStates: Record<string, CertificateState> = {
  'CERT-7F3K-21': { status: 'ready', certificate: genuine },
  'CERT-OLD-1': { status: 'ready', certificate: { ...genuine, code: 'CERT-OLD-1', status: 'withdrawn' } },
  'CERT-NONE-1': { status: 'missing' },
};

jest.mock('./verify-api', () => ({ ...jest.requireActual('./verify-api'), useCertificate: (code: string | null) => (code ? (mockStates[code] ?? { status: 'loading' }) : { status: 'idle' }) }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/verify',
  useLocalSearchParams: () => mockParams,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <VerifyScreen />
    </SafeAreaProvider>,
  );

const check = async (id: string) => {
  await fireEvent.changeText(screen.getByLabelText('Certificate ID'), id);
  await fireEvent.press(screen.getByRole('button', { name: 'Check certificate' }));
};

describe('the certificate check on a real build', () => {
  beforeEach(() => {
    mockParams = {};
  });

  it('shows a genuine certificate as Maple holds it, whatever case the ID is typed in', async () => {
    await draw();
    await check(' cert-7f3k-21 ');
    expect(await screen.findByText('This certificate is genuine')).toBeTruthy();
    expect(screen.getByText('Daniel Okello')).toBeTruthy();
    expect(screen.getByText('Algebra Foundations')).toBeTruthy();
    expect(screen.getByText('14 Aug 2026')).toBeTruthy();
  });

  it('checks the certificate its QR opens', async () => {
    mockParams = { id: 'CERT-7F3K-21' };
    await draw();
    expect(screen.getByText('This certificate is genuine')).toBeTruthy();
  });

  it('says when Maple has withdrawn a certificate', async () => {
    await draw();
    await check('CERT-OLD-1');
    expect(await screen.findByText('This certificate was withdrawn')).toBeTruthy();
    expect(screen.queryByText('This certificate is genuine')).toBeNull();
  });

  it('says when no Maple certificate has the ID', async () => {
    await draw();
    await check('CERT-NONE-1');
    expect(await screen.findByText('No Maple certificate has that ID')).toBeTruthy();
  });
});
