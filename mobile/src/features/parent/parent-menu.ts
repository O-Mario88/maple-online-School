import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { useContext } from 'react';

import type { ParentKind } from '@/lib/navigation';
import { mockApi } from '@/lib/mock';
import { fetchContextSidebar, PARENT_SIDEBAR_SCOPE } from '@/lib/navigation-prefs-api';

import { parentChildKind } from './frame-data';

/**
 * The parent menu's server state, kept apart from frame-api so the portal frame and the shell's menu can read it
 * without importing the parent frame.
 */
export const PARENT_MENU_KEY = ['navigation', PARENT_SIDEBAR_SCOPE] as const;

/** Screens drawn without a query client (More in isolated tests) never ask. */
const NO_CLIENT = new QueryClient();

/** The parent menu's saved state, chosen child and counts (GET /api/v1/navigation/sidebar/parent/); real builds only. */
export function useParentMenu(enabled: boolean) {
  const client = useContext(QueryClientContext);
  return useQuery(
    {
      queryKey: PARENT_MENU_KEY,
      enabled: enabled && client !== undefined && !mockApi(),
      staleTime: 5 * 60_000,
      queryFn: () => fetchContextSidebar(PARENT_SIDEBAR_SCOPE, null),
    },
    client ?? NO_CLIENT,
  );
}

/** Which parent's menu to draw (school or independent), as the API decides from the chosen child; undefined until known. */
export function useParentKind(enabled: boolean): ParentKind | undefined {
  return parentChildKind(useParentMenu(enabled).data?.parent_context);
}
