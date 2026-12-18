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

/** A learner's menu in one learning context: independent, or a school (api/internal/account/learner_sidebar.go). */
export const LEARNER_SIDEBAR_SCOPE = 'learner';

/** A parent's menu: its state and the chosen child, kept across devices (api/internal/account/parent_sidebar.go). */
export const PARENT_SIDEBAR_SCOPE = 'parent';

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
  /** institution_teacher only: what the teacher's roles at the school carry. */
  capabilities?: string[];
  /** institution_teacher, learner and parent: the preferences' revision, sent back as If-Match on a save. */
  revision?: number;
  /** learner only: the learning context the menu answers for. */
  learner_context?: { kind: 'independent' | 'school'; school_id?: number; school_name?: string };
  /** parent only: the chosen child (the one last saved while still theirs, else the first) and their schools. */
  /** The parent scope's chosen child, and which parent's menu it makes (school or independent), as the API decides. */
  parent_context?: { child: string; child_name: string; schools: { id: number; name: string }[]; kind: 'school' | 'independent' };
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

/** A per-context menu's writable state (institution_teacher, learner and parent): nothing else is accepted. */
export interface TeacherSidebarPrefs {
  collapsed: boolean;
  expanded_groups: string[];
  /** parent only: the chosen child's key. */
  child?: string;
}

/** The scopes saved against a revision. */
export type ContextSidebarScope = typeof TEACHER_SIDEBAR_SCOPE | typeof LEARNER_SIDEBAR_SCOPE | typeof PARENT_SIDEBAR_SCOPE;

/** A read of a per-context menu (school null = a learner's independent learning), or with prefs a save against a revision. */
function contextSidebarRequest(base: string, scope: ContextSidebarScope, school: number | null, prefs?: TeacherSidebarPrefs, revision?: number): Request {
  const url = `${base}/api/v1/navigation/sidebar/${scope}/${school === null ? '' : `?institution_id=${school}`}`;
  if (!prefs) return new Request(url, { method: 'GET', headers: { Accept: 'application/json' } });
  return new Request(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'If-Match': `"${revision ?? 0}"` },
    body: JSON.stringify(prefs),
  });
}

/** A read of a school teacher's menu, or (with prefs) a save against the revision last read. */
export function teacherSidebarRequest(base: string, school: number, prefs?: TeacherSidebarPrefs, revision?: number): Request {
  return contextSidebarRequest(base, TEACHER_SIDEBAR_SCOPE, school, prefs, revision);
}

/** A read of a learner's menu (school null = their independent learning), or with prefs a save against a revision. */
export function learnerSidebarRequest(base: string, school: number | null, prefs?: TeacherSidebarPrefs, revision?: number): Request {
  return contextSidebarRequest(base, LEARNER_SIDEBAR_SCOPE, school, prefs, revision);
}

/** A read of a parent's menu, or with prefs (and the chosen child) a save against the revision last read. */
export function parentSidebarRequest(base: string, prefs?: TeacherSidebarPrefs, revision?: number): Request {
  return contextSidebarRequest(base, PARENT_SIDEBAR_SCOPE, null, prefs, revision);
}

/** Loads a per-context menu's state; throws so the caller keeps its defaults on failure. */
export async function fetchContextSidebar(scope: ContextSidebarScope, school: number | null): Promise<SidebarNavigationPayload> {
  const res = await session.fetch(contextSidebarRequest(API_URL, scope, school));
  if (!res.ok) throw new Error(`Could not load your menu (${res.status}).`);
  return (await res.json()) as SidebarNavigationPayload;
}

/**
 * Saves a per-context menu's state against the revision last read. Returns the saved state, or 'stale' when another
 * device saved first (412): the caller reloads and shows the last confirmed state.
 */
export async function saveContextSidebar(
  scope: ContextSidebarScope,
  school: number | null,
  prefs: TeacherSidebarPrefs,
  revision: number,
): Promise<SidebarNavigationPayload | 'stale'> {
  const res = await session.fetch(contextSidebarRequest(API_URL, scope, school, prefs, revision));
  if (res.status === 412) return 'stale';
  if (!res.ok) throw new Error(`Could not save your menu (${res.status}).`);
  return (await res.json()) as SidebarNavigationPayload;
}
