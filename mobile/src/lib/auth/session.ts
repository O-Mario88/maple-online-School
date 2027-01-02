/**
 * Holds the signed-in session: a short-lived access token in memory and the
 * refresh token in the platform's secure store. Every API request goes through
 * `fetch`, which adds the access token and, when it has expired, refreshes it
 * once (shared by all requests in flight) and retries.
 */

import { NO_CONNECTION } from '@/lib/api/connection';

export interface TokenStore {
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string | null): Promise<void>;
}

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface SessionOptions {
  baseUrl: string;
  store: TokenStore;
  fetchFn?: FetchFn;
  /** Called when the session ends without the user asking (refresh rejected). */
  onSignedOut?: () => void;
}

export interface TokenPair {
  access: string;
  refresh: string;
}

const UNAUTHORIZED = 401;
/** The answers that end a saved sign-in. Any other (Maple restarting, a network's own page) leaves it to try again. */
const REFUSALS: readonly number[] = [400, UNAUTHORIZED];

/** How checking the saved sign-in went: there was none, it was renewed or refused, or Maple was not reached. */
type Renewal = 'none' | 'renewed' | 'refused' | 'unreached';

export class SessionManager {
  private access: string | null = null;
  private refreshing: Promise<Renewal> | null = null;
  private readonly baseUrl: string;
  private last: Renewal = 'none';
  private readonly store: TokenStore;
  private readonly fetchFn: FetchFn;
  private readonly onSignedOut?: () => void;

  constructor(opts: SessionOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.store = opts.store;
    this.fetchFn = opts.fetchFn ?? ((input, init) => fetch(input, init));
    this.onSignedOut = opts.onSignedOut;
  }

  hasSession(): boolean {
    return this.access !== null;
  }

  /** Signs in, or throws an Error whose message is safe to show the user. */
  async signIn(email: string, password: string): Promise<void> {
    const res = await this.post('/api/v1/auth/token/', { email, password });
    if (!res.ok) {
      throw new Error(await errorMessage(res, 'Could not sign in. Please try again.'));
    }
    await this.accept((await res.json()) as TokenPair);
  }

  /** Takes over the tokens a quick sign-in (a phone approving this computer, or a school badge) handed over. */
  async adopt(pair: TokenPair): Promise<void> {
    await this.accept(pair);
  }

  /** Restores a session from the stored refresh token. Returns whether it worked. */
  async restore(): Promise<boolean> {
    return (await this.refresh()) === 'renewed';
  }

  /** Whether the server refused the sign-in this device had saved: it ran out, or was ended elsewhere. */
  ranOut(): boolean {
    return this.last === 'refused';
  }

  /** Whether this device has a saved sign-in that could not be checked, because Maple was not reached. */
  unreached(): boolean {
    return this.last === 'unreached';
  }

  /** Ends the session on this device and revokes the refresh token on the server. */
  async signOut(): Promise<void> {
    const refresh = await this.store.getRefreshToken();
    await this.clear();
    if (refresh) {
      try {
        await this.post('/api/v1/auth/logout/', { refresh });
      } catch {
        // Offline: the token is already gone from this device and expires on its own.
      }
    }
  }

  /** Sends an authenticated request, refreshing the access token once if needed. */
  async fetch(request: Request): Promise<Response> {
    const retry = request.clone();
    const usedToken = this.access;
    const res = await this.fetchFn(withBearer(request, usedToken));
    if (res.status !== UNAUTHORIZED || usedToken === null) {
      return res;
    }
    // Another request may already have refreshed while this one was in flight.
    const renewal = this.access !== usedToken && this.access !== null ? 'renewed' : await this.refresh();
    // The page is told Maple was not reached, not that the person is signed out: they are not.
    if (renewal === 'unreached') throw new Error(NO_CONNECTION);
    if (renewal !== 'renewed') return res;
    return this.fetchFn(withBearer(retry, this.access));
  }

  /**
   * The access token for a film, which is sent without fetch so that its progress shows. It is renewed first when it
   * is about to end: a film is not sent twice.
   */
  async token(): Promise<string> {
    if (!this.access || endsSoon(this.access)) {
      const renewal = await this.refresh();
      if (renewal === 'unreached') throw new Error(NO_CONNECTION);
    }
    if (!this.access) throw new Error('Sign in again, then try once more.');
    return this.access;
  }

  private refresh(): Promise<Renewal> {
    this.refreshing ??= this.doRefresh()
      .then((renewal) => (this.last = renewal))
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private async doRefresh(): Promise<Renewal> {
    const refresh = await this.store.getRefreshToken();
    if (!refresh) return 'none';
    const answer = await this.askToRenew(refresh);
    if (answer === 'refused') {
      // Someone signed in while this was asked: what was refused is the sign-in before theirs.
      if ((await this.store.getRefreshToken()) !== refresh) return this.access ? 'renewed' : 'none';
      const hadSession = this.access !== null;
      await this.clear();
      if (hadSession) {
        this.last = answer;
        this.onSignedOut?.();
      }
      return answer;
    }
    if (answer === 'unreached') return answer;
    await this.accept(answer);
    return 'renewed';
  }

  /** The new tokens, or why there are none. A saved sign-in that was not refused is kept, to try again. */
  private async askToRenew(refresh: string): Promise<TokenPair | 'refused' | 'unreached'> {
    try {
      const res = await this.post('/api/v1/auth/token/refresh/', { refresh });
      if (REFUSALS.includes(res.status)) return 'refused';
      const pair = res.ok ? ((await res.json()) as Partial<TokenPair>) : {};
      return pair.access && pair.refresh ? { access: pair.access, refresh: pair.refresh } : 'unreached';
    } catch {
      return 'unreached';
    }
  }

  private async accept(pair: TokenPair): Promise<void> {
    this.last = 'renewed';
    this.access = pair.access;
    await this.store.setRefreshToken(pair.refresh);
  }

  private async clear(): Promise<void> {
    this.access = null;
    await this.store.setRefreshToken(null);
  }

  private post(path: string, body: unknown): Promise<Response> {
    return this.fetchFn(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
}

const SOON_MS = 60_000;

/** Whether a token ends within a minute, by what is written in it. One that can't be read is renewed. */
function endsSoon(token: string): boolean {
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return !exp || exp * 1000 - Date.now() < SOON_MS;
  } catch {
    return true;
  }
}

function withBearer(request: Request, token: string | null): Request {
  if (!token) {
    return request;
  }
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return new Request(request, { headers });
}

async function errorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    return typeof body.detail === 'string' && body.detail ? body.detail : fallback;
  } catch {
    return fallback;
  }
}
