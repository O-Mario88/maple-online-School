import { useQuery } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

import { api } from '@/lib/api/client';
import { useCanOpen } from '@/lib/access/use-role';
import { DESIGN_DATA, mockApi } from '@/lib/mock';
import { forWorkspace, type NavItem, navFor, onlyAllowed, type Portal } from '@/lib/navigation';
import type { TeacherWorkspaces } from '@/lib/switcher-modes';
import { subscribeTeacherWorkspace, teacherWorkspace } from '@/lib/teacher-workspace';

/** The teacher's chosen workspace, redrawing whoever reads it when the teacher opens another one. */
export function useChosenWorkspace(): string | null {
  return useSyncExternalStore(subscribeTeacherWorkspace, teacherWorkspace, teacherWorkspace);
}

/** The schools a teacher works at and whether they teach on their own (the real app only). */
export function useTeacherWorkspaces(enabled: boolean): TeacherWorkspaces | undefined {
  const { data } = useQuery({
    queryKey: ['teacher', 'workspaces'],
    enabled: enabled && !mockApi(),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data: body, error } = await api.GET('/api/v1/teacher/workspaces/');
      if (error) throw new Error('Could not load your schools.');
      return body;
    },
  });
  return data;
}

/** A portal's menu: what this account may open and, for a teacher, what belongs in the workspace they chose. */
export function usePortalMenu(portal: Portal): NavItem[] {
  const may = useCanOpen();
  const workspace = useChosenWorkspace();
  const chosen = portal === 'teacher' ? workspace : null;
  return useMemo(() => onlyAllowed(forWorkspace(navFor(portal, DESIGN_DATA), chosen), may), [portal, chosen, may]);
}
