/**
 * Quick sign-in on the API, for a real build:
 * - a shared computer shows a code (POST /api/v1/auth/qr-sessions/), as a QR code and in letters, and polls until a
 *   signed-in phone scans or types it and approves it (POST …/approve/), then takes over the tokens handed to it
 *   once (GET …/{poll}/);
 * - a school learner signs in with their badge's code and PIN (POST /api/v1/auth/badge/), which the school's
 *   leaders make and take away on Rosters (POST and DELETE /api/v1/schools/{school}/learners/{learner}/badge/).
 */
import { useEffect, useState } from 'react';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';
import { useAuth } from '@/lib/auth/auth-context';
import type { TokenPair } from '@/lib/auth/session';

export const POLL_MS = 2_000;
const CODE = /^[A-HJ-NP-Z2-9]{4}$/;
const SHOWN_CODE = /^MPL-[A-HJ-NP-Z2-9]{4}$/;

export type QrState =
  | { status: 'starting' }
  | { status: 'showing'; code: string; device: string; expiresAt: number }
  | { status: 'expired' }
  | { status: 'failed' }
  | { status: 'signedIn' };

export interface IssuedBadge {
  badge: string;
  pin: string;
}

/** What one poll answered: signed in, still waiting, the code ran out, or something went wrong. */
export function pollOutcome(status: number): 'signedIn' | 'waiting' | 'expired' | 'failed' {
  if (status === 200) return 'signedIn';
  if (status === 202) return 'waiting';
  if (status === 404 || status === 410) return 'expired';
  return 'failed';
}

/** The code a computer shows, however it was typed ("mpl-4k7q", "4K7Q"), or null when it isn't one. */
export function typedCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[\s-]/g, '').replace(/^MPL/, '');
  return CODE.test(s) ? `MPL-${s}` : null;
}

/**
 * The code in a QR code a phone scanned, or null when it isn't a sign-in code. Only the code as the computer shows it
 * counts: a link is never followed or read for one, so a QR code sent by someone else can't fill this in.
 */
export function scannedCode(raw: string): string | null {
  const s = raw.trim();
  return SHOWN_CODE.test(s) ? s : null;
}

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const MACHINES: readonly (readonly [RegExp, string])[] = [
  [/CrOS/, 'a Chromebook'],
  [/Windows/, 'a Windows computer'],
  [/iPhone|iPad/, 'an iPhone or iPad'],
  [/Android/, 'an Android device'],
  [/Macintosh/, 'a Mac'],
  [/Linux/, 'a Linux computer'],
];
const named = (ua: string, names: readonly (readonly [RegExp, string])[]) => names.find(([seen]) => seen.test(ua))?.[1];

/** What to call the computer showing the code, from its browser: "Chrome on a Mac". It isn't signed in, so it has no other name. */
export function deviceLabel(userAgent: string): string {
  const browser = named(userAgent, BROWSERS);
  const machine = named(userAgent, MACHINES);
  if (browser && machine) return `${browser} on ${machine}`;
  return browser ?? 'This device';
}

const thisDevice = () => deviceLabel(typeof navigator === 'undefined' ? '' : (navigator.userAgent ?? ''));

const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** A shared computer's code: shown until a phone approves it, then this computer is signed in. `renew` shows a new one. */
export function useQrSignIn(): { state: QrState; renew: () => void } {
  const { signInWithTokens } = useAuth();
  const [round, setRound] = useState(0);
  const [state, setState] = useState<QrState>({ status: 'starting' });

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async (secret: string) => {
      if (!live) return;
      try {
        const { data, response } = await api.GET('/api/v1/auth/qr-sessions/{poll}/', { params: { path: { poll: secret } } });
        if (!live) return;
        const outcome = pollOutcome(response.status);
        if (outcome === 'waiting') {
          timer = setTimeout(() => void poll(secret), POLL_MS);
          return;
        }
        if (outcome === 'signedIn') {
          await signInWithTokens(data as TokenPair);
          if (live) setState({ status: 'signedIn' });
          return;
        }
        setState({ status: outcome });
      } catch {
        // Offline for a moment: ask again.
        if (live) timer = setTimeout(() => void poll(secret), POLL_MS);
      }
    };
    (async () => {
      setState({ status: 'starting' });
      try {
        const { data, error } = await api.POST('/api/v1/auth/qr-sessions/');
        if (!live) return;
        if (error || !data) return setState({ status: 'failed' });
        setState({ status: 'showing', code: data.code, device: thisDevice(), expiresAt: Date.parse(data.expires_at) });
        timer = setTimeout(() => void poll(data.poll), POLL_MS);
      } catch {
        if (live) setState({ status: 'failed' });
      }
    })();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [round, signInWithTokens]);

  return { state, renew: () => setRound((r) => r + 1) };
}

/** A signed-in phone approves the code a computer shows. */
export function useApproveCode() {
  return useSubmit(async (code: string): Promise<void> => {
    const { error } = await api.POST('/api/v1/auth/qr-sessions/approve/', { body: { code } });
    if (error) throw new Error(detailOf(error, 'The code didn’t go through. Please try again.'));
  });
}

/** A learner signs in with their badge's code and PIN. */
export function useBadgeSignIn() {
  const { signInWithTokens } = useAuth();
  return useSubmit(async (body: { badge: string; pin: string }): Promise<void> => {
    const { data, error } = await api.POST('/api/v1/auth/badge/', { body });
    if (error || !data) throw new Error(detailOf(error, 'Could not sign in. Please try again.'));
    await signInWithTokens(data);
  });
}

type BadgeTarget = { school: number; learner: number };

/** The school makes a learner a new badge; the code and PIN are answered once. */
export function useIssueBadge() {
  return useSubmit(async ({ school, learner }: BadgeTarget): Promise<IssuedBadge> => {
    const { data, error } = await api.POST('/api/v1/schools/{school}/learners/{learner}/badge/', { params: { path: { school, learner } } });
    if (error || !data) throw new Error(detailOf(error, 'Could not make the badge. Please try again.'));
    return data;
  });
}

/** The school takes a learner's badge away. */
export function useRevokeBadge() {
  return useSubmit(async ({ school, learner }: BadgeTarget): Promise<void> => {
    const { error } = await api.DELETE('/api/v1/schools/{school}/learners/{learner}/badge/', { params: { path: { school, learner } } });
    if (error) throw new Error(detailOf(error, 'Could not take the badge away. Please try again.'));
  });
}
