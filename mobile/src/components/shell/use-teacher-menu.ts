import { QueryClient, QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useMemo, useSyncExternalStore } from 'react';

import { api } from '@/lib/api/client';
import { useOptionalAccess } from '@/lib/access/access-context';
import { useCanOpen, useIsLearnerAccount, useOptionalCanOpen } from '@/lib/access/use-role';
import { DESIGN_DATA, mockApi } from '@/lib/mock';
import { useParentKind } from '@/features/parent/parent-menu';
import { forLearnerContext, forWorkspace, learnerMenuContext, type NavItem, navFor, onlyAllowed, openSections, parentMenu, type Portal } from '@/lib/navigation';
import type { components } from '@/lib/api/schema';
import {
  type ContextSidebarScope,
  fetchContextSidebar,
  LEARNER_SIDEBAR_SCOPE,
  saveContextSidebar,
  type SidebarNavigationPayload,
  TEACHER_SIDEBAR_SCOPE,
} from '@/lib/navigation-prefs-api';
import type { TeacherWorkspaces } from '@/lib/switcher-modes';
import { subscribeTeacherWorkspace, teacherWorkspace, workspaceCapabilities } from '@/lib/teacher-workspace';

/** The teacher's chosen workspace, redrawing whoever reads it when the teacher opens another one. */
export function useChosenWorkspace(): string | null {
  return useSyncExternalStore(subscribeTeacherWorkspace, teacherWorkspace, teacherWorkspace);
}

/** The schools a teacher works at and whether they teach on their own (the real app only). */
export function useTeacherWorkspaces(enabled: boolean): TeacherWorkspaces | undefined {
  // The More page also draws in isolated tests with no query client; there the list is simply unknown.
  const client = useContext(QueryClientContext);
  const { data } = useQuery(
    {
      queryKey: ['teacher', 'workspaces'],
      enabled: enabled && client !== undefined && !mockApi(),
      staleTime: 5 * 60_000,
      queryFn: async () => {
        const { data: body, error } = await api.GET('/api/v1/teacher/workspaces/');
        if (error) throw new Error('Could not load your schools.');
        return body;
      },
    },
    client ?? NO_CLIENT,
  );
  return data;
}

const NO_CLIENT = new QueryClient();

export type LearnerWorkspaces = components['schemas']['LearnerWorkspaces'];

/**
 * A learner's learning contexts (the real app only): independent learning, always, and the schools they learn at.
 * Unknown (undefined) while loading, on failure and in the design build, where the menu stays the whole design.
 */
export function useLearnerWorkspaces(enabled: boolean): LearnerWorkspaces | undefined {
  const client = useContext(QueryClientContext);
  // Only a learner has learner contexts; a parent or teacher drawing a learner menu doesn't ask (the API answers 403).
  const learner = useIsLearnerAccount();
  const { data } = useQuery(
    {
      queryKey: ['learner', 'workspaces'],
      enabled: enabled && learner && client !== undefined && !mockApi(),
      staleTime: 5 * 60_000,
      queryFn: async () => {
        const { data: body, error } = await api.GET('/api/v1/learner/workspaces/');
        if (error) throw new Error('Could not load your schools.');
        return body;
      },
    },
    client ?? NO_CLIENT,
  );
  return data;
}

/**
 * A portal's menu: what this account may open; for a teacher, what belongs in the workspace they chose and what their
 * roles at that school carry; for a learner, what their learning contexts hold (school fees only with a school). The
 * sidebar, top bar, phone tabs and More all draw from it.
 */
export function usePortalMenu(portal: Portal): NavItem[] {
  return useMenuFor(portal, useCanOpen());
}

/** usePortalMenu for screens that can also draw outside the signed-in app (More): without a person, no role filter. */
export function useOptionalPortalMenu(portal: Portal): NavItem[] {
  return useMenuFor(portal, useOptionalCanOpen());
}

function useMenuFor(portal: Portal, may: ((href: string) => boolean) | null): NavItem[] {
  const workspace = useChosenWorkspace();
  const teacher = portal === 'teacher';
  const chosen = teacher ? workspace : null;
  const caps = workspaceCapabilities(useTeacherWorkspaces(teacher), chosen);
  const learner = portal === 'learner';
  const schools = useLearnerWorkspaces(learner)?.schools ?? null;
  // A parent's menu is the school parent's or the independent parent's, as the API decides from the chosen child.
  const parentKind = useParentKind(portal === 'parent');
  const lockFor = useOptionalAccess()?.lockFor;
  return useMemo(() => {
    const menu = portal === 'parent' ? parentMenu(parentKind, DESIGN_DATA) : navFor(portal, DESIGN_DATA);
    const scoped = forWorkspace(menu, chosen, caps);
    const items = learner ? forLearnerContext(scoped, schools) : scoped;
    const mine = may ? onlyAllowed(items, may) : items;
    return lockFor ? openSections(mine, (href) => lockFor(href.split('?')[0]) !== null) : [...mine];
  }, [portal, chosen, caps, learner, schools, parentKind, may, lockFor]);
}

const MORE_GROUP = 'more';

/** Which saved menu a portal's More belongs to: a school teacher's school, or a learner's context; null for none. */
function useMenuStateTarget(portal: Portal): { scope: ContextSidebarScope; school: number | null } | null {
  const workspace = useChosenWorkspace();
  const learnerContext = learnerMenuContext(useLearnerWorkspaces(portal === 'learner'));
  if (mockApi()) return null;
  if (portal === 'teacher' && workspace !== null && /^\d+$/.test(workspace)) return { scope: TEACHER_SIDEBAR_SCOPE, school: Number(workspace) };
  if (portal === 'learner' && learnerContext !== undefined) return { scope: LEARNER_SIDEBAR_SCOPE, school: learnerContext };
  return null;
}

/**
 * Whether a menu's More group is open, as last saved for its context (the institution_teacher and learner sidebar
 * APIs): a school teacher's school, or a learner's school or independent learning. null until known, or where nothing
 * is saved. Each context keeps its own; a save that loses to another device, or fails, falls back to the last state
 * the server confirmed.
 */
export function useSavedMoreGroup(portal: Portal): { open: boolean | null; setOpen: (open: boolean) => void } {
  const target = useMenuStateTarget(portal);
  const scope = target?.scope ?? null;
  const school = target?.school ?? null;
  const client = useQueryClient();
  // The context is in the key, so one context's state never shows in another, and a switch drops it (openTeacherWorkspace).
  const key = useMemo(() => ['navigation', scope, school] as const, [scope, school]);
  const { data } = useQuery({
    queryKey: key,
    enabled: scope !== null,
    staleTime: 5 * 60_000,
    queryFn: () => fetchContextSidebar(scope as ContextSidebarScope, school),
  });
  const setOpen = useCallback(
    (open: boolean) => {
      const confirmed = client.getQueryData<SidebarNavigationPayload>(key);
      if (scope === null || !confirmed) return;
      const groups = open ? [MORE_GROUP] : [];
      client.setQueryData<SidebarNavigationPayload>(key, { ...confirmed, expanded_groups: groups });
      saveContextSidebar(scope, school, { collapsed: confirmed.collapsed, expanded_groups: groups }, confirmed.revision ?? 0)
        .then((saved) => {
          if (saved === 'stale') void client.invalidateQueries({ queryKey: key });
          else client.setQueryData(key, saved);
        })
        .catch(() => client.setQueryData(key, confirmed));
    },
    [client, key, scope, school],
  );
  return { open: data ? data.expanded_groups.includes(MORE_GROUP) : null, setOpen };
}
