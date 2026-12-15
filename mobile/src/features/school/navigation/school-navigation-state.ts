/**
 * Persistent state store for the Institution Admin sidebar (shared across AdminDesk,
 * AcademicsFrame, BooksDesk, and mobile More menu).
 */
import { useSyncExternalStore } from 'react';

import { scheduleSidebarNavigationSave } from '@/lib/navigation-prefs-api';

import type { SchoolNavGroupId, SchoolNavState } from './school-navigation-types';

const STORAGE_KEY = 'maple.school.sidebar.v1';

interface PersistedSlice {
  expandedGroups?: Record<string, boolean>;
  collapsed?: boolean;
}

function readPersisted(): PersistedSlice {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedSlice;
        return {
          expandedGroups: parsed.expandedGroups && typeof parsed.expandedGroups === 'object' ? parsed.expandedGroups : {},
          collapsed: Boolean(parsed.collapsed),
        };
      }
    }
  } catch {
    // ignore restricted storage / node test environment
  }
  return {};
}

function writePersisted(s: SchoolNavState) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          expandedGroups: s.expandedGroups,
          collapsed: s.collapsed,
        }),
      );
    }
  } catch {
    // ignore storage write failures
  }
}

const initial = readPersisted();

let state: SchoolNavState = {
  expandedGroups: initial.expandedGroups ?? {},
  collapsed: initial.collapsed ?? false,
  scrollOffset: 0,
  activeFlyoutGroup: null,
};

const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

export function getSchoolNavState(): SchoolNavState {
  return state;
}

export function subscribeSchoolNavState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Expands or collapses one navigation group independently without navigating. */
export function toggleSchoolGroup(groupId: SchoolNavGroupId): void {
  state = {
    ...state,
    expandedGroups: {
      ...state.expandedGroups,
      [groupId]: !state.expandedGroups[groupId],
    },
  };
  writePersisted(state);
  scheduleSidebarNavigationSave('school', state.collapsed, state.expandedGroups);
  emit();
}

/** Auto-expands the active destination's parent group on direct URL, refresh, or browser history navigation. */
export function ensureSchoolGroupExpanded(groupId: SchoolNavGroupId | undefined): void {
  if (!groupId || state.expandedGroups[groupId]) return;
  state = {
    ...state,
    expandedGroups: {
      ...state.expandedGroups,
      [groupId]: true,
    },
  };
  writePersisted(state);
  emit();
}

/** Toggles desktop compact collapsed rail mode (232px ↔ 70px). */
export function setSchoolSidebarCollapsed(collapsed: boolean): void {
  if (state.collapsed === collapsed) return;
  state = {
    ...state,
    collapsed,
    activeFlyoutGroup: collapsed ? state.activeFlyoutGroup : null,
  };
  writePersisted(state);
  scheduleSidebarNavigationSave('school', state.collapsed, state.expandedGroups);
  emit();
}

/** Hydrates school sidebar preferences from PostgreSQL via the Go API. */
export function hydrateSchoolNavState(collapsed: boolean, expandedGroups: readonly string[]): void {
  const merged: Record<string, boolean> = { ...state.expandedGroups };
  for (const id of expandedGroups) {
    merged[id] = true;
  }
  state = {
    ...state,
    collapsed,
    expandedGroups: merged,
    activeFlyoutGroup: collapsed ? state.activeFlyoutGroup : null,
  };
  writePersisted(state);
  emit();
}

export function toggleSchoolSidebarCollapsed(): void {
  setSchoolSidebarCollapsed(!state.collapsed);
}

/** Preserves sidebar vertical scroll position across page transitions. */
export function setSchoolSidebarScrollOffset(offset: number): void {
  const safe = Math.max(0, Math.round(offset));
  if (state.scrollOffset === safe) return;
  state = { ...state, scrollOffset: safe };
}

/** Opens or dismisses a collapsed-rail flyout menu. */
export function setSchoolActiveFlyout(groupId: SchoolNavGroupId | null): void {
  if (state.activeFlyoutGroup === groupId) return;
  state = { ...state, activeFlyoutGroup: groupId };
  emit();
}

/** Resets store state for unit tests. */
export function resetSchoolNavState(): void {
  state = {
    expandedGroups: {},
    collapsed: false,
    scrollOffset: 0,
    activeFlyoutGroup: null,
  };
  emit();
}

export function useSchoolNavState(): SchoolNavState {
  return useSyncExternalStore(subscribeSchoolNavState, getSchoolNavState, getSchoolNavState);
}
