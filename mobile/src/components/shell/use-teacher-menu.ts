import { QueryClient, QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext, useMemo, useSyncExternalStore } from 'react';

import { api } from '@/lib/api/client';
import { useCanOpen, useOptionalCanOpen } from '@/lib/access/use-role';
import { DESIGN_DATA, mockApi } from '@/lib/mock';
import { forWorkspace, type NavItem, navFor, onlyAllowed, type Portal } from '@/lib/navigation';
import { fetchTeacherSidebar, saveTeacherSidebar, type SidebarNavigationPayload } from '@/lib/navigation-prefs-api';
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

/**
 * A portal's menu: what this account may open and, for a teacher, what belongs in the workspace they chose and
 * what their roles at that school carry. The sidebar, top bar, phone tabs and More all draw from it.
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
  return useMemo(() => {
    const items = forWorkspace(navFor(portal, DESIGN_DATA), chosen, caps);
    return may ? onlyAllowed(items, may) : [...items];
  }, [portal, chosen, caps, may]);
}

const MORE_GROUP = 'more';

/**
 * Whether the teacher menu's More group is open at the chosen school, as last saved for that school (the
 * institution_teacher sidebar API): null until known, or outside a school. Each school keeps its own; a save that loses
 * to another device, or fails, falls back to the last state the server confirmed.
 */
export function useTeacherMoreGroup(portal: Portal): { open: boolean | null; setOpen: (open: boolean) => void } {
  const workspace = useChosenWorkspace();
  const school = portal === 'teacher' && workspace !== null && /^\d+$/.test(workspace) && !mockApi() ? Number(workspace) : null;
  const client = useQueryClient();
  // The school is in the key, so one school's state never shows in another, and a switch drops it (openTeacherWorkspace).
  const key = useMemo(() => ['navigation', 'institution_teacher', school] as const, [school]);
  const { data } = useQuery({
    queryKey: key,
    enabled: school !== null,
    staleTime: 5 * 60_000,
    queryFn: () => fetchTeacherSidebar(school as number),
  });
  const setOpen = useCallback(
    (open: boolean) => {
      const confirmed = client.getQueryData<SidebarNavigationPayload>(key);
      if (school === null || !confirmed) return;
      const groups = open ? [MORE_GROUP] : [];
      client.setQueryData<SidebarNavigationPayload>(key, { ...confirmed, expanded_groups: groups });
      saveTeacherSidebar(school, { collapsed: confirmed.collapsed, expanded_groups: groups }, confirmed.revision ?? 0)
        .then((saved) => {
          if (saved === 'stale') void client.invalidateQueries({ queryKey: key });
          else client.setQueryData(key, saved);
        })
        .catch(() => client.setQueryData(key, confirmed));
    },
    [client, key, school],
  );
  return { open: data ? data.expanded_groups.includes(MORE_GROUP) : null, setOpen };
}
