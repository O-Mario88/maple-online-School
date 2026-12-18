import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
// The parent sidebar lists the parent's own menu (every page open here; a parent, not a learner).
jest.mock('@/lib/access/use-role', () => ({ useCanOpen: () => () => true, useOptionalCanOpen: () => () => true, useIsLearnerAccount: () => false }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/family/settings',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveParentSettings } from './LiveParentSettings';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiParentSettingsResponse } from './settings-data';

const mockPayload: ApiParentSettingsResponse = {
  me: {
    name: 'Mary N.',
    email: 'parent@maple.school',
    phone: '+256 772 345 678',
    mode: 'Parent Mode',
    avatar: '/api/v1/site/assets/parent/pp-mary.png',
    notifications: 3,
    unread_messages: 3,
  },
  children: [
    {
      id: 'daniel',
      student_user_id: 5,
      name: 'Daniel',
      level: 'O-Level',
      school: 'Maple Online School',
      avatar: '/api/v1/site/assets/parent/pp-daniel.png',
      active_term: 'Term 2, 2026',
    },
  ],
  guardians: [
    {
      id: 0,
      name: 'Mary N. (You)',
      role: 'Parent (Primary)',
      contact: '+256 772 345 678',
      access: 'Full Access',
      you: true,
      verified: true,
      avatar: '/api/v1/site/assets/parent/pp-mary.png',
    },
    {
      id: 11,
      name: 'John O.',
      role: 'Guardian (Father)',
      contact: '',
      access: 'View Only',
      you: false,
      verified: true,
      avatar: '/api/v1/site/assets/parent/pp-john.png',
    },
  ],
  preferences: {
    photos: true,
    names: true,
    contact: true,
    digest: true,
    whatsapp_phone: '+256 772 345 678',
    digest_note: 'Weekly digest will be sent every Sunday at 7:00 PM.',
    announcements: true,
    reminders: true,
    grades: true,
    messages: true,
  },
  assets: {
    qr_phone: '/api/v1/site/assets/parent/pp-qr-phone.png',
    whatsapp: '/api/v1/site/assets/parent/consent-whatsapp.png',
    flag: '/api/v1/site/assets/parent/consent-flag-ug.png',
  },
};

function renderLive() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        <LiveParentSettings />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveParentSettings', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders approved SettingsDesk from Go API and submits Add Guardian mutation', async () => {
    const calls: { url: string; method: string }[] = [];
    mockFetch.mockImplementation(async (req: Request) => {
      const url = req.url;
      const method = req.method;
      calls.push({ url, method });
      if (method === 'POST' && url.includes('/guardians/')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 99,
            name: 'Peter K.',
            role: 'Guardian (Uncle)',
            contact: '+256 772 888 999',
            access: 'View Only',
            you: false,
            verified: false,
            avatar: '/api/v1/site/assets/parent/pp-john.png',
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => mockPayload,
      } as Response;
    });

    await renderLive();

    expect(await screen.findByText('My Children')).toBeTruthy();
    expect(screen.getByText('Parent & Guardian Access')).toBeTruthy();
    expect(screen.getByText('Sunday WhatsApp Digest')).toBeTruthy();
    expect(screen.getByText('John O.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Add Guardian'));
    expect(await screen.findByText('Add Trusted Guardian')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Guardian name'), 'Peter K.');
    await fireEvent.press(screen.getByText('Save Guardian'));

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('/api/v1/family/settings/guardians/'))).toBe(true);
    });
  });
});
