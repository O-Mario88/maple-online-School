/**
 * NAV-15 (docs/curriculum-cbc-tests.md): switching learner accounts on one device never shows the next
 * learner what the last one's pages loaded. Signing out, or a session the API ends, empties the cache.
 */
import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

let mockEndSession: () => void = () => {};
jest.mock('@/lib/api/client', () => ({
  api: { GET: jest.fn(async () => ({ data: undefined, error: undefined })), DELETE: jest.fn(async () => ({})) },
  session: {
    restore: jest.fn(async () => true),
    signIn: jest.fn(async () => undefined),
    adopt: jest.fn(async () => undefined),
    signOut: jest.fn(async () => undefined),
  },
  onSignedOut: (fn: () => void) => {
    mockEndSession = fn;
    return () => {};
  },
}));
jest.mock('@/lib/mock', () => ({ DESIGN_DATA: false, mockApi: () => null }));

// eslint-disable-next-line import/first -- the provider must load after the mocks above
import { AuthProvider, useAuth } from './auth-context';

const PROGRESS = ['learner', 'progress'];
/** The provider's sign-out, kept by the probe after each render (in an effect, so rendering stays pure). */
const latest: { signOut: () => Promise<void>; signInWithTokens: (pair: { access: string; refresh: string }) => Promise<void> } = {
  signOut: async () => {},
  signInWithTokens: async () => {},
};

function Probe() {
  const auth = useAuth();
  useEffect(() => {
    latest.signOut = auth.signOut;
    latest.signInWithTokens = auth.signInWithTokens;
  });
  return <Text>{auth.status}</Text>;
}

async function signedIn() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(PROGRESS, { learner: 'Daniel', subjects: 15 });
  await render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText('signedIn')).toBeTruthy();
  return client;
}

test('signing out leaves nothing of the last learner for the next one to see', async () => {
  const client = await signedIn();
  await act(async () => latest.signOut());
  expect(screen.getByText('signedOut')).toBeTruthy();
  expect(client.getQueryData(PROGRESS)).toBeUndefined();
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  // A teacher's Online now ends at once.
  const { api } = jest.requireMock('@/lib/api/client') as { api: { DELETE: jest.Mock } };
  expect(api.DELETE).toHaveBeenCalledWith('/api/v1/presence/');
});

test('a session the API ends is emptied the same way', async () => {
  const client = await signedIn();
  await act(async () => mockEndSession());
  expect(screen.getByText('signedOut')).toBeTruthy();
  expect(client.getQueryData(PROGRESS)).toBeUndefined();
});

test('a quick sign-in takes over the tokens it was handed and signs the visitor in', async () => {
  const { session } = jest.requireMock('@/lib/api/client') as { session: { restore: jest.Mock; adopt: jest.Mock } };
  session.restore.mockResolvedValueOnce(false);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText('signedOut')).toBeTruthy();
  await act(async () => latest.signInWithTokens({ access: 'a', refresh: 'r' }));
  expect(session.adopt).toHaveBeenCalledWith({ access: 'a', refresh: 'r' });
  expect(screen.getByText('signedIn')).toBeTruthy();
});
