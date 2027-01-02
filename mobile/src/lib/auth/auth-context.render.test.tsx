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
    ranOut: jest.fn(() => false),
    unreached: jest.fn(() => false),
    hasSession: jest.fn(() => false),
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
// eslint-disable-next-line import/first -- the provider must load after the mocks above
import { pageOnScreen, takeAfterSignIn } from './after-sign-in';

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
  return (
    <>
      <Text>{auth.status}</Text>
      {auth.unreached ? <Text onPress={auth.unreached.tryAgain}>Maple was not reached</Text> : null}
    </>
  );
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

describe('opening Maple when it cannot be reached', () => {
  const { session } = jest.requireMock('@/lib/api/client') as { session: { restore: jest.Mock; unreached: jest.Mock; hasSession: jest.Mock } };
  const open = async () => {
    session.restore.mockResolvedValueOnce(false);
    session.unreached.mockReturnValue(true);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await act(async () => jest.advanceTimersByTimeAsync(0));
    session.restore.mockClear();
  };
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    session.restore.mockReset().mockResolvedValue(true);
    session.unreached.mockReset().mockReturnValue(false);
    session.hasSession.mockReset().mockReturnValue(false);
  });

  it('says so, and does not take the person for signed out', async () => {
    await open();
    expect(screen.getByText('restoring')).toBeTruthy();
    expect(screen.getByText('Maple was not reached')).toBeTruthy();
  });

  it('tries again by itself, and opens when Maple answers', async () => {
    await open();
    session.restore.mockResolvedValueOnce(false);
    await act(async () => jest.advanceTimersByTimeAsync(3_000));
    expect(session.restore).toHaveBeenCalledTimes(1);
    expect(screen.getByText('restoring')).toBeTruthy();

    session.restore.mockResolvedValueOnce(true);
    await act(async () => jest.advanceTimersByTimeAsync(6_000));
    expect(screen.getByText('signedIn')).toBeTruthy();
    expect(screen.queryByText('Maple was not reached')).toBeNull();

    session.restore.mockClear();
    await act(async () => jest.advanceTimersByTimeAsync(120_000));
    expect(session.restore).not.toHaveBeenCalled();
  });

  it('tries at once when asked to', async () => {
    await open();
    session.restore.mockResolvedValueOnce(true);
    await act(async () => screen.getByText('Maple was not reached').props.onPress());
    expect(screen.getByText('signedIn')).toBeTruthy();
  });

  it('goes to sign-in once the saved sign-in is refused', async () => {
    await open();
    session.restore.mockResolvedValueOnce(false);
    session.unreached.mockReturnValue(false);
    await act(async () => jest.advanceTimersByTimeAsync(3_000));
    expect(screen.getByText('signedOut')).toBeTruthy();
  });

  it('stops trying once the person has signed in again themselves', async () => {
    await open();
    await act(async () => latest.signInWithTokens({ access: 'a', refresh: 'r' }));
    session.hasSession.mockReturnValue(true);
    await act(async () => jest.advanceTimersByTimeAsync(60_000));
    expect(session.restore).not.toHaveBeenCalled();
    expect(screen.getByText('signedIn')).toBeTruthy();
  });
});

describe('signing in again where the sign-in ran out (audit A20)', () => {
  const again = async (who: number) => {
    const client = await signedIn();
    client.setQueryData(['me'], { id: 7 });
    pageOnScreen('/learn/assignments/201');
    await act(async () => mockEndSession());
    const { api } = jest.requireMock('@/lib/api/client') as { api: { GET: jest.Mock } };
    api.GET.mockResolvedValue({ data: { id: who }, error: undefined });
    await act(async () => latest.signInWithTokens({ access: 'a', refresh: 'b' }));
    expect(screen.getByText('signedIn')).toBeTruthy();
    return takeAfterSignIn();
  };

  it('takes the same person back to their page', async () => {
    expect(await again(7)).toBe('/learn/assignments/201');
  });

  it('takes somebody else to their own home', async () => {
    expect(await again(8)).toBeNull();
  });

  it('leaves nothing to go back to after signing out', async () => {
    await signedIn();
    pageOnScreen('/learn/assignments/201');
    await act(async () => latest.signOut());
    expect(takeAfterSignIn()).toBeNull();
  });
});
