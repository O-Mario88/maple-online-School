import { QueryClient, QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { guestEnabled } from '@/lib/access/guest';
import { api, type Me, onSignedOut, session } from '@/lib/api/client';
import { forgetAfterSignIn, signInRanOut, whoRanOut } from '@/lib/auth/after-sign-in';
import { createAppContext } from '@/lib/dev-context';
import { setLearnerContext } from '@/lib/learner-context';
import { DESIGN_DATA, mockApi } from '@/lib/mock';
import { anyUnsent, clearUnsent } from '@/lib/work/unsent';
import { openUnsent } from '@/lib/work/unsent-shared';
import { startingSession } from '@/lib/landing';
import type { TokenPair } from './session';

type AuthStatus = 'restoring' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: AuthStatus;
  /** Set while a saved sign-in waits because Maple cannot be reached. It is tried again by itself, and when asked. */
  unreached: { tryAgain: () => void } | null;
  /** Browsing free without an account: the catalogues and free resources open, everything else asks them to sign up. */
  guest: boolean;
  /** Start browsing free; null where it isn't offered (a deployment build, until the free resources come from the API). */
  browseFree: (() => void) | null;
  /** Signed in during this visit after browsing free: their free month starts today. */
  joinedFromGuest: boolean;
  /** The design sample signed this visitor in as its demo learner; nobody signed in themselves. */
  demo: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Signs in with the tokens a quick sign-in handed over: a phone approving this computer, or a school badge. */
  signInWithTokens: (pair: TokenPair) => Promise<void>;
  signOut: () => Promise<void>;
}

/** How long to wait before trying Maple again when it could not be reached at the start; the last repeats. */
const RETRY_MS: readonly number[] = [3_000, 6_000, 12_000, 20_000];

const AuthContext = createAppContext<AuthValue | null>('AUTH', null);

/** On the web, browsing free lasts the browser tab's session, so a reload doesn't send the visitor back to the homepage. */
const GUEST_KEY = 'maple.browsingFree';
function rememberGuest(on: boolean) {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (on) sessionStorage.setItem(GUEST_KEY, '1');
    else sessionStorage.removeItem(GUEST_KEY);
  } catch {
    // Storage can be blocked (a private window); browsing free then lasts until the page reloads.
  }
}
function rememberedGuest(): boolean {
  try {
    return guestEnabled(DESIGN_DATA) && typeof sessionStorage !== 'undefined' && sessionStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

async function loadMe(): Promise<Me> {
  const { data, error } = await api.GET('/api/v1/auth/me/');
  if (error || !data) {
    throw new Error(error?.detail ?? 'Could not load your account.');
  }
  return data;
}

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [guest, setGuest] = useState(rememberedGuest);
  useEffect(() => rememberGuest(guest), [guest]);
  const [joinedFromGuest, setJoinedFromGuest] = useState(false);
  const [demo, setDemo] = useState(false);
  const [unreached, setUnreached] = useState<AuthValue['unreached']>(null);

  useEffect(() => {
    let active = true;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const start = (attempt: number) => {
      clearTimeout(waiting);
      session.restore().then((ok) => started(ok, attempt));
    };
    const started = async (ok: boolean, attempt: number) => {
      const mock = mockApi();
      if (!active) return;
      if (!ok && !mock && session.unreached()) {
        setUnreached({ tryAgain: () => start(attempt) });
        waiting = setTimeout(() => (session.hasSession() ? undefined : start(attempt + 1)), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
        return;
      }
      setUnreached(null);
      const begins = startingSession(ok, mock !== null);
      if (mock && begins.signInDemo) await session.signIn(mock.shared.getActiveDemoAccount().email, 'demo1234');
      if (!active) return;
      if (!ok && !mock && session.ranOut()) signInRanOut({ kept: anyUnsent() });
      setDemo(begins.session === 'demo');
      setStatus(begins.session === 'signedOut' ? 'signedOut' : 'signedIn');
    };
    start(0);
    const unsubscribe = onSignedOut(() => {
      const person = queryClient.getQueryData<Me>(['me'])?.id;
      signInRanOut({ person, kept: anyUnsent(person) });
      queryClient.clear();
      setDemo(false);
      setStatus('signedOut');
    });
    return () => {
      active = false;
      clearTimeout(waiting);
      unsubscribe();
    };
  }, [queryClient]);

  const signedIn = useCallback(async () => {
    openUnsent();
    // The person before may have been studying on their own; this one starts where the switcher starts them.
    setLearnerContext(null);
    await queryClient.invalidateQueries({ queryKey: ['me'] });
    // Someone else signing in where a person's sign-in ran out starts at their own home, not on that person's page.
    const before = whoRanOut();
    if (before !== undefined) {
      const me = await queryClient.fetchQuery({ queryKey: ['me'], queryFn: loadMe }).catch(() => null);
      if (me?.id !== before) forgetAfterSignIn();
    }
    setJoinedFromGuest(guest);
    setGuest(false);
    setDemo(false);
    setUnreached(null);
    setStatus('signedIn');
  }, [queryClient, guest]);

  const signIn = useCallback(async (email: string, password: string) => {
    await session.signIn(email.trim(), password);
    await signedIn();
  }, [signedIn]);

  const signInWithTokens = useCallback(async (pair: TokenPair) => {
    await session.adopt(pair);
    await signedIn();
  }, [signedIn]);

  const signOut = useCallback(async () => {
    // Online now ends at once rather than when the reports stop (lib/presence.ts).
    await api.DELETE('/api/v1/presence/').catch(() => undefined);
    await session.signOut();
    // Work kept on the device goes too: the next person at a shared one never sees it.
    clearUnsent();
    forgetAfterSignIn();
    queryClient.clear();
    setGuest(false);
    setJoinedFromGuest(false);
    setDemo(false);
    setStatus('signedOut');
  }, [queryClient]);

  const browseFree = useMemo(() => (guestEnabled(DESIGN_DATA) ? () => setGuest(true) : null), []);
  const value = useMemo(
    () => ({ status, unreached: status === 'restoring' ? unreached : null, guest: guest && status === 'signedOut', browseFree, joinedFromGuest, demo, signIn, signInWithTokens, signOut }),
    [status, unreached, guest, browseFree, joinedFromGuest, demo, signIn, signInWithTokens, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return value;
}

/** Start browsing free and open Explore; null where browsing free isn't offered. */
export function useStartFree(): (() => void) | null {
  const { browseFree } = useAuth();
  return useMemo(
    () =>
      browseFree
        ? () => {
            browseFree();
            // The signed-in pages open to guests once the flag is set, so go there on the next tick.
            setTimeout(() => router.push('/learn/explore'), 0);
          }
        : null,
    [browseFree],
  );
}

const FALLBACK_QUERY_CLIENT = new QueryClient();

/** The signed-in user, or undefined when rendered outside AuthProvider / QueryClientProvider (e.g., isolated component tests). */
export function useOptionalMe(): Me | undefined {
  const auth = useContext(AuthContext);
  const client = useContext(QueryClientContext);
  const query = useQuery(
    {
      queryKey: ['me'],
      enabled: Boolean(client && auth?.status === 'signedIn'),
      queryFn: loadMe,
    },
    client ?? FALLBACK_QUERY_CLIENT,
  );
  return client && auth ? query.data : undefined;
}

/** The signed-in user, loaded from GET /api/v1/auth/me/. */
export function useMe() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['me'],
    enabled: status === 'signedIn',
    queryFn: loadMe,
  });
}
