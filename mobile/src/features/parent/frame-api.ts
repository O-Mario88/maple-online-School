import { useQuery } from '@tanstack/react-query';

import { useCurrentChild } from '@/features/portal/PortalFrame';
import { API_URL, session } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { usePortal } from '@/lib/portal-context';

import { type ApiParentFrame, childLearner, type ParentFrame, parentFrame } from './frame-data';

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

/**
 * For a parent, the learner account of the child chosen in the top bar (undefined until it is known); undefined for
 * anyone else. waiting is true while the account or a parent's child is still loading, so a page asks for nothing on their behalf yet.
 */
export function useChosenChildLearner(): { learner: number | undefined; waiting: boolean } {
  const { portal } = usePortal();
  const parent = portal === 'parent';
  const frame = useParentFrame(parent);
  const [current] = useCurrentChild();
  const me = useMe();
  const learner = parent ? childLearner(frame, current) : undefined;
  // Until the account loads, the portal is only the default, so it isn't yet known whose context to ask for.
  return { learner, waiting: me.data === undefined || (parent && learner === undefined) };
}
