import { useQuery } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import { type ApiParentFrame, type ParentFrame, parentFrame } from './frame-data';

export const PARENT_FRAME_KEY = ['family', 'frame'] as const;

/** The signed-in parent and their children for the parent top bar; undefined until it loads. */
export function useParentFrame(enabled = true): ParentFrame | undefined {
  const q = useQuery({
    queryKey: PARENT_FRAME_KEY,
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<ApiParentFrame> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/family/frame/`, { headers: { Accept: 'application/json' } }));
      if (!res.ok) throw new Error(`Could not load the parent frame (${res.status}).`);
      return (await res.json()) as ApiParentFrame;
    },
  });
  return q.data ? parentFrame(q.data, API_URL) : undefined;
}
