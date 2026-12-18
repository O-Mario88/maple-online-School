/**
 * Live Go backend client for PostgreSQL-persisted sidebar navigation preferences,
 * real Command platform health telemetry, live badge counts, and school context.
 *
 * Endpoints (mounted in api/internal/account/sidebar_navigation.go):
 * - GET /api/v1/navigation/sidebar/{scope}/
 * - PUT /api/v1/navigation/sidebar/{scope}/
 */
import { API_URL, session } from '@/lib/api/client';
import { DESIGN_DATA } from '@/lib/mock';

export type SidebarScope = 'command' | 'school';

/** A school teacher's menu at one school (api/internal/account/teacher_sidebar.go). */
export const TEACHER_SIDEBAR_SCOPE = 'institution_teacher';

export interface SidebarHealthPayload {
  status: 'healthy' | 'degraded' | 'unavailable';
  summary: string;
  open_incidents: number;
  critical_incidents: number;
  last_reading_at?: string;
}

export interface SidebarSchoolContextPayload {
  school_id: number;
  school_name: string;
  role: string;
}

export interface SidebarNavigationPayload {
  scope: SidebarScope;
  collapsed: boolean;
  expanded_groups: string[];
  updated_at?: string;
  health?: SidebarHealthPayload;
  badges?: Record<string, number>;
  school_context?: SidebarSchoolContextPayload;
  /** institution_teacher only: what the teacher's roles at the school carry, and the preferences' revision. */
  capabilities?: string[];
  revision?: number;
}

function isLiveApiEnabled(): boolean {
  if (DESIGN_DATA) return false;
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) return false;
  return true;
}

/** Fetches persisted sidebar preferences + live health/badges from the Go backend. */
export async function fetchSidebarNavigation(
  scope: SidebarScope,
): Promise<SidebarNavigationPayload | null> {
  if (!isLiveApiEnabled()) return null;
  try {
    const req = new Request(`${API_URL}/api/v1/navigation/sidebar/${scope}/`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const res = await session.fetch(req);
    if (!res.ok) return null;
    return (await res.json()) as SidebarNavigationPayload;
  } catch {
    return null;
  }
}

/** Persists collapsed state and expanded groups into PostgreSQL via the Go backend. */
export async function saveSidebarNavigation(
  scope: SidebarScope,
  collapsed: boolean,
  expandedGroups: readonly string[],
): Promise<SidebarNavigationPayload | null> {
  if (!isLiveApiEnabled()) return null;
  try {
    const req = new Request(`${API_URL}/api/v1/navigation/sidebar/${scope}/`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        collapsed,
        expanded_groups: [...expandedGroups],
      }),
    });
    const res = await session.fetch(req);
    if (!res.ok) return null;
    return (await res.json()) as SidebarNavigationPayload;
  } catch {
    return null;
  }
}

const saveTimers: Partial<Record<SidebarScope, ReturnType<typeof setTimeout>>> = {};

/** Debounces preference saves so rapid clicks coalesce into one PUT request. */
export function scheduleSidebarNavigationSave(
  scope: SidebarScope,
  collapsed: boolean,
  expandedGroupsRecord: Record<string, boolean>,
): void {
  if (!isLiveApiEnabled()) return;
  const existing = saveTimers[scope];
  if (existing) clearTimeout(existing);
  const activeGroups = Object.entries(expandedGroupsRecord)
    .filter(([, open]) => Boolean(open))
    .map(([id]) => id);
  saveTimers[scope] = setTimeout(() => {
    delete saveTimers[scope];
    void saveSidebarNavigation(scope, collapsed, activeGroups);
  }, 250);
}

/** The teacher menu's writable state: nothing else is accepted. */
export interface TeacherSidebarPrefs {
  collapsed: boolean;
  expanded_groups: string[];
}

/** A read of a school teacher's menu, or (with prefs) a save against the revision last read. */
export function teacherSidebarRequest(base: string, school: number, prefs?: TeacherSidebarPrefs, revision?: number): Request {
  const url = `${base}/api/v1/navigation/sidebar/${TEACHER_SIDEBAR_SCOPE}/?institution_id=${school}`;
  if (!prefs) return new Request(url, { method: 'GET', headers: { Accept: 'application/json' } });
  return new Request(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'If-Match': `"${revision ?? 0}"` },
    body: JSON.stringify(prefs),
  });
}

/** Loads a school teacher's menu state; throws so the caller keeps its defaults on failure. */
export async function fetchTeacherSidebar(school: number): Promise<SidebarNavigationPayload> {
  const res = await session.fetch(teacherSidebarRequest(API_URL, school));
  if (!res.ok) throw new Error(`Could not load your menu (${res.status}).`);
  return (await res.json()) as SidebarNavigationPayload;
}

/**
 * Saves a school teacher's menu state against the revision last read. Returns the saved state, or 'stale' when
 * another device saved first (412): the caller reloads and shows the last confirmed state.
 */
export async function saveTeacherSidebar(school: number, prefs: TeacherSidebarPrefs, revision: number): Promise<SidebarNavigationPayload | 'stale'> {
  const res = await session.fetch(teacherSidebarRequest(API_URL, school, prefs, revision));
  if (res.status === 412) return 'stale';
  if (!res.ok) throw new Error(`Could not save your menu (${res.status}).`);
  return (await res.json()) as SidebarNavigationPayload;
}
