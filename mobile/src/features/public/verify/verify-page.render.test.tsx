/**
 * A real build of /verify checks a certificate by the ID typed in, or the one its QR opens (?id=), and shows it
 * as Maple holds it: genuine, withdrawn, or no Maple certificate at all.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import VerifyScreen from '@/app/verify';

import type { CertificateState, ReportCardState } from './verify-api';

const genuine = { code: 'CERT-7F3K-21', holder: 'Daniel Okello', title: 'Algebra Foundations', issuer: 'Maple Online School', issued_on: '2026-08-14', competencies: ['Factorising'], status: 'valid' as const, signature: 'Ed25519 · valid' as const, kind: 'skills' as const };
let mockParams: { id?: string } = {};
const mockStates: Record<string, CertificateState> = {
  'CERT-7F3K-21': { status: 'ready', certificate: genuine },
  'CERT-OLD-1': { status: 'ready', certificate: { ...genuine, code: 'CERT-OLD-1', status: 'withdrawn' } },
  'CERT-NONE-1': { status: 'missing' },
};

const issued = {
  valid: true,
  verification: 'MLP-2026-T3-MLP-UG-2026-0-7KQ2M',
  learner: 'Daniel Okello',
  admission: 'MLP-UG-2026-004812',
  school: 'Kampala Hill School',
  class: 'Primary 4A',
  term: 'Term 3 2026',
  year: 2026,
  average: 82.67,
  grade: 'A',
  position: 3,
  size: 10,
  issued: '2026-12-14',
  subjects: [{ name: 'Mathematics', mark: 86, grade: 'A' }],
};
const mockCards: Record<string, ReportCardState> = {
  'MLP-2026-T3-MLP-UG-2026-0-7KQ2M': { status: 'ready', check: issued },
  'MLP-2026-T3-CHANGED-1': { status: 'ready', check: { valid: false, verification: 'MLP-2026-T3-CHANGED-1' } },
  'MLP-2026-T3-OLD-1': { status: 'ready', check: { ...issued, verification: 'MLP-2026-T3-OLD-1', replaced: '2026-12-20' } },
  'MLP-2026-T3-NONE-1': { status: 'missing' },
};

jest.mock('./verify-api', () => ({
  ...jest.requireActual('./verify-api'),
  useCertificate: (code: string | null) => (code ? (mockStates[code] ?? { status: 'loading' }) : { status: 'idle' }),
  useReportCardCheck: (code: string | null) => (code ? (mockCards[code] ?? { status: 'loading' }) : { status: 'idle' }),
}));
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

  it('shows the approved page for the ID its QR opens, with Maple’s signature check and no ID field', async () => {
    mockParams = { id: 'CERT-7F3K-21' };
    await draw();
    expect(screen.getByText('Signature check: Ed25519 · valid')).toBeTruthy();
    expect(screen.queryByLabelText('Certificate ID')).toBeNull();
  });

  it('lists a year-end certificate’s subjects and grades as such', async () => {
    mockStates['CERT-YEAR-1'] = {
      status: 'ready',
      certificate: { ...genuine, code: 'CERT-YEAR-1', title: 'S2 2026: certificate of completion', competencies: ['Physics: B, Very Good (77.1 of 100)'], kind: 'year' },
    };
    mockParams = { id: 'CERT-YEAR-1' };
    await draw();
    expect(screen.getByText('Subjects and grades')).toBeTruthy();
    expect(screen.getByText('Physics: B, Very Good (77.1 of 100)')).toBeTruthy();
    expect(screen.queryByText('Skills shown')).toBeNull();
  });

  it('says when a certificate no longer matches Maple’s signature', async () => {
    mockStates['CERT-EDIT-1'] = { status: 'ready', certificate: { ...genuine, code: 'CERT-EDIT-1', signature: 'Ed25519 · does not match' } };
    await draw();
    await check('CERT-EDIT-1');
    expect(await screen.findByText('This certificate can’t be confirmed')).toBeTruthy();
    expect(screen.getByText('Signature check: Ed25519 · does not match')).toBeTruthy();
    expect(screen.queryByText('This certificate is genuine')).toBeNull();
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

describe('the report card check on a real build', () => {
  beforeEach(() => {
    mockParams = {};
  });

  it('shows a genuine report card as it was signed, from the ID its QR opens', async () => {
    mockParams = { id: 'MLP-2026-T3-MLP-UG-2026-0-7KQ2M' };
    await draw();
    expect(screen.getByText('This report card is genuine')).toBeTruthy();
    expect(screen.getByText('Daniel Okello')).toBeTruthy();
    expect(screen.getByText('Kampala Hill School')).toBeTruthy();
    expect(screen.getByText('82.67% · A')).toBeTruthy();
    expect(screen.getByText('3 of 10')).toBeTruthy();
    expect(screen.getByText('86 · A')).toBeTruthy();
  });

  it('says when a report card was changed after it was signed', async () => {
    await draw();
    await check('mlp-2026-t3-changed-1');
    expect(await screen.findByText('This report card has been changed')).toBeTruthy();
    expect(screen.queryByText('This report card is genuine')).toBeNull();
  });

  it('says when a report card was replaced by a corrected one, and never calls it genuine', async () => {
    await draw();
    await check('MLP-2026-T3-OLD-1');
    expect(await screen.findByText('This report card was replaced')).toBeTruthy();
    expect(screen.getByText(/corrected edition on 20 Dec 2026/)).toBeTruthy();
    expect(screen.queryByText('This report card is genuine')).toBeNull();
  });

  it('says when no Maple report card has the ID', async () => {
    await draw();
    await check('MLP-2026-T3-NONE-1');
    expect(await screen.findByText('No Maple report card has that ID')).toBeTruthy();
  });
});
