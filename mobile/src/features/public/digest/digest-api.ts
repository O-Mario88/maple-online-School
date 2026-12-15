/** A family's weekly digest from its link (GET /api/v1/digests/:token/), for a real build of /p/digest/<token>. */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type DigestWeek = components['schemas']['Digest'];

export type DigestState =
  | { status: 'loading' }
  | { status: 'invalid' }
  | { status: 'expired' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; week: DigestWeek };

const NOT_FOUND = 404;
const GONE = 410;

/** A real link's token: 32 random bytes, base64url without padding. */
export const isDigestToken = (token: string | undefined): token is string => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

type Read = { kind: 'week'; week: DigestWeek } | { kind: 'invalid' } | { kind: 'expired' };

export function useDigest(token: string | undefined): DigestState {
  const valid = isDigestToken(token);
  const query = useQuery({
    enabled: valid,
    queryKey: ['digests', token],
    queryFn: async (): Promise<Read> => {
      const { data, error, response } = await api.GET('/api/v1/digests/{token}/', { params: { path: { token: token ?? '' } } });
      if (response.status === NOT_FOUND) return { kind: 'invalid' };
      if (response.status === GONE) return { kind: 'expired' };
      if (error || !data) throw new Error('Could not open the digest.');
      return { kind: 'week', week: data };
    },
    // A private link: read it fresh, never from a cache another visit left.
    gcTime: 0,
    retry: 1,
  });
  if (!valid) return { status: 'invalid' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (!query.data) return { status: 'loading' };
  if (query.data.kind === 'invalid') return { status: 'invalid' };
  if (query.data.kind === 'expired') return { status: 'expired' };
  return { status: 'ready', week: query.data.week };
}
