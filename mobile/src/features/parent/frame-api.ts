import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useGlobalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useCurrentChild } from '@/features/portal/PortalFrame';
import { API_URL, session } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { mockApi } from '@/lib/mock';
import { PARENT_SIDEBAR_SCOPE, saveContextSidebar, type SidebarNavigationPayload } from '@/lib/navigation-prefs-api';
import { usePortal } from '@/lib/portal-context';

import { type ApiParentFrame, childLearner, childSync, linkedChild, type ParentFrame, parentFrame } from './frame-data';
import { PARENT_MENU_KEY, useParentMenu } from './parent-menu';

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

/**
 * Keeps the child chosen in the parent top bar across devices (the parent menu's saved state, checked by the API):
 * a parent opens on the child they last chose while that child is still theirs, and each new pick is saved. A pick
 * that loses to another device takes the state the server confirms. A link about one child (?learner=…, as
 * notifications carry) opens on that child instead. Real builds only; mounted once by the shell.
 */
export function useSavedChild(enabled: boolean): void {
  const live = enabled && !mockApi();
  const client = useQueryClient();
  const { data, isError } = useParentMenu(live);
  const [current, setCurrent] = useCurrentChild();
  const lastSeen = useRef<string | null>(null);
  useEffect(() => {
    if (!live || !data) return;
    const step = childSync(lastSeen.current, current, data.parent_context?.child);
    lastSeen.current = step.lastSeen;
    if (step.restore) setCurrent(step.restore);
    if (!step.save) return;
    saveContextSidebar(PARENT_SIDEBAR_SCOPE, null, { collapsed: data.collapsed, expanded_groups: [], child: step.save }, data.revision ?? 0)
      .then((saved) => {
        if (saved !== 'stale') {
          client.setQueryData<SidebarNavigationPayload>(PARENT_MENU_KEY, saved);
          return;
        }
        lastSeen.current = null;
        void client.invalidateQueries({ queryKey: PARENT_MENU_KEY });
      })
      // A failed save leaves the pick on this device; the next pick or visit tries again.
      .catch(() => undefined);
  }, [live, data, current, setCurrent, client]);

  const { learner } = useGlobalSearchParams<{ learner?: string }>();
  const linked = linkedChild(useParentFrame(live), learner);
  const opened = useRef<string | null>(null);
  // After the effect above, so the link wins over the restored choice; once per link, so the parent can switch away.
  useEffect(() => {
    if (!learner) opened.current = null;
    if (!linked || (!data && !isError) || opened.current === linked) return;
    opened.current = linked;
    setCurrent(linked);
  }, [learner, linked, data, isError, setCurrent]);
}

/** The parent menu's counts (messages, the chosen child's assignments) from the API; undefined until read, or on failure. */
export function useParentMenuCounts(): Readonly<Record<string, number>> | undefined {
  const { data } = useParentMenu(!mockApi());
  return data?.badges;
}
