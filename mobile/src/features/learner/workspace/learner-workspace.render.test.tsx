import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/save-text', () => ({ saveText: jest.fn(), sharePage: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/learn/passport',
}));

// eslint-disable-next-line import/first -- load after mocks
import PassportScreen from '@/app/(app)/learn/passport';
// eslint-disable-next-line import/first -- load after mocks
import ShortsScreen from '@/app/(app)/learn/shorts';
// eslint-disable-next-line import/first -- load after mocks
import { resolveLearnerAssets } from './learner-workspace-api';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1200 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('Live Learner Workspace Suite', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('resolves learner site asset paths recursively', () => {
    expect(resolveLearnerAssets({ avatar: '/api/v1/site/assets/learner/a.png' }, 'http://api/')).toEqual({
      avatar: { uri: 'http://api/api/v1/site/assets/learner/a.png' },
    });
  });

  it('renders live Learning Passport from /api/v1/learner/workspace/passport/', async () => {
    const payload = {
      learner_id: 4,
      module: 'passport',
      avatar: '',
      home: {},
      section: {
        learner: 'Daniel Okello',
        id: 'MPL-PASS-2026',
        records: [{ term: 'Term 1', school: 'Kampala Hill', class: 'S3', average: 86 }],
        certificates: [{ title: 'Algebra Mastery', issuer: 'Maple', date: 'Oct 2026', credential: 'CERT-1' }],
        selfStudy: [{ title: 'Physics Motion', hours: 12, completed: true }],
      },
      live_records: [],
    };
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<PassportScreen />);

    expect(await screen.findByText('Daniel Okello')).toBeTruthy();
    expect(screen.getByText('MPL-PASS-2026')).toBeTruthy();
  });

  it('renders live Maple Shorts and saves a short to flashcards via POST', async () => {
    const payload = {
      learner_id: 4,
      module: 'shorts',
      avatar: '',
      home: {},
      section: {
        shorts: [{ id: 'sh-1', title: 'Quadratic Formula in 45s', subject: 'Mathematics', teacher: 'Ms. Sarah', seconds: 45, likes: 120 }],
      },
      live_records: [],
    };
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 1, short_ref: 'sh-1', saved: true }), { status: 201 }));

    await wrap(<ShortsScreen />);

    const saveBtn = await screen.findByText('Save to flashcards');
    await fireEvent.press(saveBtn);

    await waitFor(() => {
      expect(mockFetch.mock.calls.some(([r]) => (r as Request).url.endsWith('/api/v1/learner/workspace/shorts/save/'))).toBe(true);
    });
  });
});
