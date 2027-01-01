/**
 * Audit D-13 (Edwin, 22 Dec 2026): the approved design page serves each route that used to be drawn twice, and the
 * hand-drawn live versions are retired. Fed the same figures, the real build (API data) draws exactly what the
 * design build (sample data) draws.
 */
import { cleanup, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import CheckoutScreen from '@/app/(app)/checkout';
import ConsentScreen from '@/app/consent';
import ReportConcernScreen from '@/app/(app)/report-concern';
import EventScreen from '@/app/event';
import QrSignInScreen from '@/app/qr-sign-in';
import VerifyScreen from '@/app/verify';
import { mock as sample } from '@/mock';

let mockDesign = true;
let mockParams: Record<string, string> = {};

jest.mock('@/lib/mock', () => ({
  ...jest.requireActual('@/lib/mock'),
  mockData: () => (mockDesign ? jest.requireActual('@/mock').mock : null),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/here',
  useLocalSearchParams: () => mockParams,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const c = sample.shared.checkout;
const mockCheckout = {
  data: { item: c.item, seller: c.seller, price_ugx: c.priceUGX, wallet_ugx: c.walletUGX, methods: c.methods, guarantee: c.guarantee, orders: [] },
  isPending: false,
  isError: false,
};
const k = sample.shared.concern;
const mockConcerns = { data: { kinds: k.kinds, promise: k.promise, helpline: 'Call the Uganda child helpline on 116 (free).', reports: [] }, isPending: false, isError: false };

jest.mock('@/features/shared/shared-pages-api', () => ({
  ...jest.requireActual('@/features/shared/shared-pages-api'),
  useSharedCheckout: () => mockCheckout,
  usePaySharedCheckout: () => ({ mutate: jest.fn(), isPending: false }),
  useSharedConcerns: () => mockConcerns,
  useSubmitSharedConcern: () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false }),
}));

const cred = sample.publicPages.credential;
const mockCertificate = {
  status: 'ready',
  certificate: { code: cred.id, holder: cred.holder, title: cred.title, issuer: cred.issuer, issued_on: '2026-08-14', competencies: cred.competencies, status: 'valid', signature: cred.signature },
};
jest.mock('@/features/public/verify/verify-api', () => ({
  ...jest.requireActual('@/features/public/verify/verify-api'),
  useCertificate: (code: string | null) => (code ? mockCertificate : { status: 'idle' }),
}));

const live = sample.publicPages.liveSession;
const mockEvent = { status: 'ready', event: jest.requireActual('@/features/public/live/event').eventFromLive(live), page: live };
jest.mock('@/features/public/live/event', () => ({
  ...jest.requireActual('@/features/public/live/event'),
  useNextEventPage: () => mockEvent,
}));
jest.mock('@/features/public/live/live-register', () => ({ useRegister: () => () => undefined }));

const ask = sample.publicPages.consent;
const mockConsent = { status: 'ready', link: { learner: ask.child, age: ask.age, school: ask.school, status: 'pending', expires_at: '2026-12-30T10:00:00Z', asks: ask.asks } };
jest.mock('@/features/auth/consent/consent-api', () => ({
  ...jest.requireActual('@/features/auth/consent/consent-api'),
  useConsentLink: () => mockConsent,
  useDecideConsent: () => ({ submit: jest.fn(), busy: false, error: null }),
}));

const qr = sample.publicPages.qrSignIn;
/** The moment every page is drawn at: the sign-in code's countdown must not move between the two drawings. */
const NOW = Date.now();
const mockQr = { state: { status: 'showing', code: qr.code, device: qr.device, expiresAt: NOW + qr.expiresInSeconds * 1000 }, renew: jest.fn() };
jest.mock('@/features/auth/quick/quick-api', () => ({
  ...jest.requireActual('@/features/auth/quick/quick-api'),
  useQrSignIn: () => mockQr,
}));

const frame = { frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

async function drawn(page: () => ReactElement, design: boolean) {
  mockDesign = design;
  const view = await render(<SafeAreaProvider initialMetrics={frame}>{page()}</SafeAreaProvider>);
  const tree = JSON.stringify(view.toJSON());
  await cleanup();
  return tree;
}

describe.each([
  ['/checkout', {}, c.guarantee, () => <CheckoutScreen />],
  ['/report-concern', {}, k.kinds[0], () => <ReportConcernScreen />],
  ['/event', {}, live.syllabus[0].title, () => <EventScreen />],
  ['/consent?token=…', { token: 'MCA5NtU2Yyga7KUe8L2vSoywPcevS9LaV7ZmYyU_F68' }, ask.asks[0].label, () => <ConsentScreen />],
  ['/qr-sign-in', {}, qr.device, () => <QrSignInScreen />],
  ['/verify?id=CERT-7F3K-21', { id: 'CERT-7F3K-21' }, `Signature check: ${cred.signature}`, () => <VerifyScreen />],
])('%s', (_route, params, designText, page) => {
  beforeEach(() => void jest.spyOn(Date, 'now').mockReturnValue(NOW));
  afterEach(() => jest.restoreAllMocks());

  it('draws the approved design from the API', async () => {
    mockParams = params;
    const design = await drawn(page, true);
    expect(design).toContain(designText);
    expect(await drawn(page, false)).toEqual(design);
  });
});
