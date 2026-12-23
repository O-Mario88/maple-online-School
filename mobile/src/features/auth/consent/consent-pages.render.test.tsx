/**
 * A real build of the guardian consent pages, on the API:
 * - /guardian-consent: a learner under 18 who signed up asks a parent or guardian by email (no WhatsApp or SMS
 *   sender exists), and sees who was asked and whether they answered;
 * - /consent?token=…: the guardian opens the emailed link without signing in, chooses what the learner may do on
 *   the approved design's three switches, and agrees or not. No name is asked and no age is stated (Edwin, 23 Dec
 *   2026): the answer is kept against the address the link went to.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ConsentScreen from '@/app/consent';
import GuardianConsentScreen from '@/app/guardian-consent';

import type { ConsentLinkState, ConsentStatusState } from './consent-api';

let mockAuth = { status: 'signedIn' as 'signedIn' | 'signedOut' };
let mockStatus: ConsentStatusState = { status: 'ready', consent: { status: 'not_asked' } };
let mockLink: ConsentLinkState = { status: 'loading' };
const mockAsk = jest.fn();
const mockDecide = jest.fn();
const mockSignOut = jest.fn();
const mockReplace = jest.fn();

jest.mock('./consent-api', () => ({
  ...jest.requireActual('./consent-api'),
  useConsentStatus: () => mockStatus,
  useAskGuardian: () => ({ submit: mockAsk, busy: false, error: null }),
  useConsentLink: () => mockLink,
  useDecideConsent: () => ({ submit: mockDecide, busy: false, error: null }),
}));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useAuth: () => ({ ...mockAuth, signOut: mockSignOut }) }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/consent',
  useLocalSearchParams: () => ({ token: 'MCA5NtU2Yyga7KUe8L2vSoywPcevS9LaV7ZmYyU_F68' }),
  router: { push: jest.fn(), replace: (...a: unknown[]) => mockReplace(...a), back: jest.fn(), canGoBack: () => false },
}));

const frame = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const draw = (page: 'ask' | 'answer') =>
  render(<SafeAreaProvider initialMetrics={frame}>{page === 'ask' ? <GuardianConsentScreen /> : <ConsentScreen />}</SafeAreaProvider>);

beforeEach(() => {
  mockAuth = { status: 'signedIn' };
  mockStatus = { status: 'ready', consent: { status: 'not_asked' } };
  mockAsk.mockReset().mockResolvedValue({ status: 'done', value: { status: 'pending', sent_to: 'g***@home.test', expires_at: '2026-12-15T10:00:00Z' } });
  mockDecide.mockReset().mockResolvedValue({ status: 'done', value: { status: 'approved', learner: 'Joseph' } });
  mockReplace.mockReset();
});

describe('a learner asks a parent or guardian', () => {
  it('sends the link by email only, with their note', async () => {
    await draw('ask');
    for (const missing of [/WhatsApp/, /SMS/, /Thousands of families/i, /Control what your child can access/i]) expect(screen.queryByText(missing)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Parent or guardian’s email address'), 'grace@home.test');
    await fireEvent.press(screen.getByRole('button', { name: 'Send verification link' }));
    expect(mockAsk).toHaveBeenCalledWith({ email: 'grace@home.test', message: expect.any(String) });
    expect(await screen.findByText(/g\*\*\*@home\.test/)).toBeTruthy();
  });

  it('shows who was asked, and lets them ask again after a no or once the link expires', async () => {
    mockStatus = { status: 'ready', consent: { status: 'pending', sent_to: 'g***@home.test', expires_at: '2026-12-15T10:00:00Z' } };
    await draw('ask');
    expect(screen.getByText(/We sent a link to g\*\*\*@home\.test/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send again' })).toBeTruthy();

    mockStatus = { status: 'ready', consent: { status: 'declined', sent_to: 'g***@home.test' } };
    await draw('ask');
    expect(screen.getByText(/said no/i)).toBeTruthy();

    mockStatus = { status: 'ready', consent: { status: 'expired', sent_to: 'g***@home.test' } };
    await draw('ask');
    expect(screen.getByText(/link expired/i)).toBeTruthy();
  });

  it('tells a learner whose account is open, or who is signed out, what to do instead', async () => {
    mockStatus = { status: 'ready', consent: { status: 'approved' } };
    await draw('ask');
    expect(screen.getByText('Your account is open')).toBeTruthy();
    expect(screen.queryByLabelText('Parent or guardian’s email address')).toBeNull();

    mockAuth = { status: 'signedOut' };
    await draw('ask');
    expect(screen.getByText(/Sign in to ask/)).toBeTruthy();
  });

  it('offers to try again when the API does not answer', async () => {
    const retry = jest.fn();
    mockStatus = { status: 'failed', retry };
    await draw('ask');
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});

const ASKS = [
  { key: 'video_off' as const, label: 'Join live classes with video off by default', on: true },
  { key: 'message_teachers' as const, label: 'Message teachers (you can read every message)', on: true },
  { key: 'leaderboards' as const, label: 'Appear on class leaderboards', on: false },
];

describe('a guardian answers from the link', () => {
  it('shows whose account it is and the three switches, with no name box and no age line', async () => {
    mockLink = { status: 'ready', link: { learner: 'Joseph', age: 11, school: 'Mengo Primary School', status: 'pending', expires_at: '2026-12-15T10:00:00Z', asks: ASKS } };
    await draw('answer');
    expect(screen.getByText('Joseph (11) wants to join Maple')).toBeTruthy();
    expect(screen.getByText(/Through Mengo Primary School/)).toBeTruthy();
    expect(screen.getByText('What you allow')).toBeTruthy();
    for (const ask of ASKS) expect(screen.getByLabelText(ask.label).props.value).toBe(ask.on);
    expect(screen.queryByLabelText('Your full name')).toBeNull();
    for (const age of [/under 13/i, /under 18/i]) expect(screen.queryByText(age)).toBeNull();
  });

  it('records their yes with the switches as they left them, then sends them to sign in', async () => {
    mockLink = { status: 'ready', link: { learner: 'Joseph', age: 11, school: '', status: 'pending', expires_at: '2026-12-15T10:00:00Z', asks: ASKS } };
    await draw('answer');
    await fireEvent(screen.getByLabelText('Appear on class leaderboards'), 'valueChange', true);
    await fireEvent(screen.getByLabelText('Message teachers (you can read every message)'), 'valueChange', false);
    await fireEvent.press(screen.getByRole('button', { name: 'I agree, open the account' }));
    expect(mockDecide).toHaveBeenCalledWith({ agree: true, permissions: { video_off: true, message_teachers: false, leaderboards: true } });
    expect(mockReplace).toHaveBeenCalledWith('/sign-in');
  });

  it('records a no from Not now', async () => {
    mockLink = { status: 'ready', link: { learner: 'Joseph', age: 11, school: 'Mengo Primary School', status: 'pending', expires_at: '2026-12-15T10:00:00Z', asks: ASKS } };
    mockDecide.mockResolvedValue({ status: 'done', value: { status: 'declined', learner: 'Joseph' } });
    await draw('answer');
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(mockDecide).toHaveBeenCalledWith({ agree: false });
    expect(mockReplace).toHaveBeenCalledWith('/welcome');
  });

  it('stays on the page and says why when the answer does not go through', async () => {
    mockLink = { status: 'ready', link: { learner: 'Joseph', school: '', status: 'pending', expires_at: '2026-12-15T10:00:00Z', asks: ASKS } };
    mockDecide.mockResolvedValue({ status: 'failed', error: new Error('This link has expired or was already used. Ask the learner to send a new one.') });
    await draw('answer');
    await fireEvent.press(screen.getByRole('button', { name: 'I agree, open the account' }));
    expect(await screen.findByText(/expired or was already used/)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('says when a link is not recognised, has gone, or did not load', async () => {
    mockLink = { status: 'invalid' };
    await draw('answer');
    expect(screen.getByText(/isn’t recognised/)).toBeTruthy();

    mockLink = { status: 'gone' };
    await draw('answer');
    expect(screen.getByText(/expired or was already used/)).toBeTruthy();

    const retry = jest.fn();
    mockLink = { status: 'failed', retry };
    await draw('answer');
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});
