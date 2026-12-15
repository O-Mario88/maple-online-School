/**
 * Persistent state store for the Platform Admin (Maple Command + Platform Finance) sidebar.
 *
 * Preserves expanded/collapsed groups, collapsed compact rail preference, scroll offset,
 * and active flyout group across page transitions and browser refreshes.
 */
import { useSyncExternalStore } from 'react';

import { scheduleSidebarNavigationSave } from '@/lib/navigation-prefs-api';

import type { CommandNavGroupId, CommandNavState } from './command-navigation-types';

const STORAGE_KEY = 'maple.command.sidebar.v1';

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
    // ignore storage access errors in restricted webviews / tests
  }
  return {};
}

function writePersisted(s: CommandNavState) {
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

let state: CommandNavState = {
  expandedGroups: initial.expandedGroups ?? {},
  collapsed: initial.collapsed ?? false,
  scrollOffset: 0,
  activeFlyoutGroup: null,
};

const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

export function getCommandNavState(): CommandNavState {
  return state;
}

export function subscribeCommandNavState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Toggles one navigation group open or closed without navigating. */
export function toggleCommandGroup(groupId: CommandNavGroupId): void {
  state = {
    ...state,
    expandedGroups: {
      ...state.expandedGroups,
      [groupId]: !state.expandedGroups[groupId],
    },
  };
  writePersisted(state);
  scheduleSidebarNavigationSave('command', state.collapsed, state.expandedGroups);
  emit();
}

/** Ensures the active destination's parent group is expanded (on URL load, refresh, search, or back/forward). */
export function ensureCommandGroupExpanded(groupId: CommandNavGroupId | undefined): void {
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

/** Toggles the desktop compact collapsed rail preference (232px ↔ 70px). */
export function setCommandSidebarCollapsed(collapsed: boolean): void {
  if (state.collapsed === collapsed) return;
  state = {
    ...state,
    collapsed,
    activeFlyoutGroup: collapsed ? state.activeFlyoutGroup : null,
  };
  writePersisted(state);
  scheduleSidebarNavigationSave('command', state.collapsed, state.expandedGroups);
  emit();
}

/** Hydrates sidebar preferences from PostgreSQL via the Go API (preserving any currently active group). */
export function hydrateCommandNavState(collapsed: boolean, expandedGroups: readonly string[]): void {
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

export function toggleCommandSidebarCollapsed(): void {
  setCommandSidebarCollapsed(!state.collapsed);
}

/** Preserves the sidebar vertical scroll offset across route transitions. */
export function setCommandSidebarScrollOffset(offset: number): void {
  const safe = Math.max(0, Math.round(offset));
  if (state.scrollOffset === safe) return;
  state = { ...state, scrollOffset: safe };
}

/** Opens or dismisses a collapsed-rail flyout menu. */
export function setCommandActiveFlyout(groupId: CommandNavGroupId | null): void {
  if (state.activeFlyoutGroup === groupId) return;
  state = { ...state, activeFlyoutGroup: groupId };
  emit();
}

/** Resets store state (used in unit tests). */
export function resetCommandNavState(): void {
  state = {
    expandedGroups: {},
    collapsed: false,
    scrollOffset: 0,
    activeFlyoutGroup: null,
  };
  emit();
}

export function useCommandNavState(): CommandNavState {
  return useSyncExternalStore(subscribeCommandNavState, getCommandNavState, getCommandNavState);
}
