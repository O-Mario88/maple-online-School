/**
 * Guardian consent on the API, for a real build:
 * - a learner under 18 asks a parent or guardian by email (GET and POST /api/v1/guardian-consent/);
 * - the guardian opens the emailed link without signing in (GET …/{token}/), chooses what the learner may do and
 *   agrees or declines (POST …/decision/). No name is asked.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components, paths } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';

export type ConsentStatus = components['schemas']['GuardianConsentStatus'];
export type ConsentLink = components['schemas']['GuardianConsentLink'];
/** The guardian's answer: agree or not, and the switches as they left them. */
export type Answered = paths['/api/v1/guardian-consent/{token}/decision/']['post']['requestBody']['content']['application/json'];
export interface Decided {
  status: 'approved' | 'declined';
  learner: string;
}

export type ConsentStatusState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'ready'; consent: ConsentStatus };
export type ConsentLinkState = { status: 'loading' } | { status: 'invalid' } | { status: 'gone' } | { status: 'failed'; retry: () => void } | { status: 'ready'; link: ConsentLink };

const NOT_FOUND = 404;
const GONE = 410;
const STATUS_KEY = ['guardian-consent'] as const;

/** A real link's token: 32 random bytes, base64url without padding. */
export const isConsentToken = (token: string | undefined): token is string => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** The signed-in learner's newest request to a guardian. */
export function useConsentStatus(enabled: boolean): ConsentStatusState {
  const query = useQuery({
    enabled,
    queryKey: STATUS_KEY,
    queryFn: async (): Promise<ConsentStatus> => {
      const { data, error } = await api.GET('/api/v1/guardian-consent/');
      if (error || !data) throw new Error(detailOf(error, 'Could not load your request.'));
      return data;
    },
  });
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (!query.data) return { status: 'loading' };
  return { status: 'ready', consent: query.data };
}

/** Emails a guardian the link; the newest request is read again afterwards. */
export function useAskGuardian() {
  const client = useQueryClient();
  return useSubmit(
    async (body: { email: string; message: string }, key: string): Promise<ConsentStatus> => {
      const { data, error } = await api.POST('/api/v1/guardian-consent/', { body, headers: { 'Idempotency-Key': key } });
      if (error || !data) throw new Error(detailOf(error, 'Could not send the link. Please try again.'));
      return data;
    },
    () => client.invalidateQueries({ queryKey: STATUS_KEY }),
  );
}

type Read = { kind: 'link'; link: ConsentLink } | { kind: 'invalid' } | { kind: 'gone' };

/** What the guardian's link asks. */
export function useConsentLink(token: string | undefined): ConsentLinkState {
  const valid = isConsentToken(token);
  const query = useQuery({
    enabled: valid,
    queryKey: ['guardian-consent-link', token],
    queryFn: async (): Promise<Read> => {
      const { data, error, response } = await api.GET('/api/v1/guardian-consent/{token}/', { params: { path: { token: token ?? '' } } });
      if (response.status === NOT_FOUND) return { kind: 'invalid' };
      if (response.status === GONE) return { kind: 'gone' };
      if (error || !data) throw new Error('Could not open the link.');
      return { kind: 'link', link: data };
    },
    // A private link: read it fresh, never from a cache another visit left.
    gcTime: 0,
    retry: 1,
  });
  if (!valid) return { status: 'invalid' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (!query.data) return { status: 'loading' };
  if (query.data.kind !== 'link') return { status: query.data.kind };
  return { status: 'ready', link: query.data.link };
}

/** Records the guardian's answer. */
export function useDecideConsent(token: string) {
  return useSubmit(async (body: Answered): Promise<Decided> => {
    const { data, error, response } = await api.POST('/api/v1/guardian-consent/{token}/decision/', { params: { path: { token } }, body });
    if (response.status === GONE) throw new Error('This link has expired or was already used. Ask the learner to send a new one.');
    if (error || !data) throw new Error(detailOf(error, 'Your answer didn’t go through. Please try again.'));
    return data;
  });
}
