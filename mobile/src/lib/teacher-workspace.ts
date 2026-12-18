/**
 * The teacher's workspace: one school they work at, or their personal (independent) teaching.
 * The switcher sets it; every teacher API request then names it in the X-Maple-School header, and
 * the Go API limits its answer to that workspace (api/internal/teacherscope). With none chosen the
 * API answers for every workspace, as before.
 */
import type { Query, QueryClient } from '@tanstack/react-query';

export const WORKSPACE_HEADER = 'X-Maple-School';

const TEACHER_PATH = '/api/v1/teacher/';
const WORKSPACES_PATH = '/api/v1/teacher/workspaces/';

// Kept outside React, like the chosen portal (lib/portal-context), so it lasts for the session.
let current: string | null = null;
const listeners = new Set<() => void>();

/** The chosen workspace: a school id, "personal", or null for none. */
export function teacherWorkspace(): string | null {
  return current;
}

export function setTeacherWorkspace(workspace: string | null): void {
  if (workspace === current) return;
  current = workspace;
  listeners.forEach((heard) => heard());
}

/** Hears each change of workspace, for the menu (use with useSyncExternalStore); returns how to stop. */
export function subscribeTeacherWorkspace(heard: () => void): () => void {
  listeners.add(heard);
  return () => {
    listeners.delete(heard);
  };
}

/** The schools a teacher works at, as GET /api/v1/teacher/workspaces/ lists them. */
interface WorkspaceList {
  schools: readonly { id: number; name: string; capabilities?: readonly string[] }[];
  personal: boolean;
}

/**
 * What the teacher's roles at the chosen school let them do there, for the menu; null when that isn't a question
 * (personal teaching, nothing chosen) or isn't known yet. The API still checks every record itself.
 */
export function workspaceCapabilities(list: WorkspaceList | undefined, chosen: string | null): readonly string[] | null {
  if (!list || chosen === null || chosen === 'personal') return null;
  return list.schools.find((s) => String(s.id) === chosen)?.capabilities ?? null;
}

export const PERSONAL_WORKSPACE_NAME = 'Independent Tutor';

/** What the menu calls the chosen workspace: the school's name or Independent Tutor; null when unknown. */
export function workspaceName(list: WorkspaceList | undefined, chosen: string | null): string | null {
  if (!list || chosen === null) return null;
  if (chosen === 'personal') return list.personal ? PERSONAL_WORKSPACE_NAME : null;
  return list.schools.find((s) => String(s.id) === chosen)?.name ?? null;
}

/** The request with the workspace header added, when it is a teacher API request and one is chosen. */
export function withTeacherWorkspace(request: Request, workspace: string | null): Request {
  if (!workspace) return request;
  const path = new URL(request.url).pathname;
  if (!path.startsWith(TEACHER_PATH) || path === WORKSPACES_PATH) return request;
  const headers = new Headers(request.headers);
  headers.set(WORKSPACE_HEADER, workspace);
  return new Request(request, { headers });
}

// Everything but the person and their list of schools belongs to a workspace.
const belongsToWorkspace = (q: Query) => q.queryKey[0] !== 'me' && !(q.queryKey[0] === 'teacher' && q.queryKey[1] === 'workspaces');

/**
 * Opens a workspace and has every page load again for it. A request still under way was sent for the old
 * workspace, and React Query would hand its answer to the reload, so it is called off first. The old workspace's
 * rows and counts are then dropped, not kept on screen while the new school loads.
 */
export async function openTeacherWorkspace(client: QueryClient, workspace: string): Promise<void> {
  setTeacherWorkspace(workspace);
  await client.cancelQueries({ predicate: belongsToWorkspace });
  await client.resetQueries({ predicate: belongsToWorkspace });
}

/**
 * The workspace to open now, or null to leave things as they are: the teacher's first while none is
 * chosen, or when the chosen one is not among theirs (another teacher signed in on this device).
 */
export function workspaceToOpen(chosen: string | null, available: readonly string[]): string | null {
  if (available.length === 0) return null;
  if (chosen !== null && available.includes(chosen)) return null;
  return available[0];
}

/** Where a teacher's Analytics link goes: one authorised class, a choice among several, or none at all. */
export type AnalyticsTarget = { kind: 'class'; id: number; title: string } | { kind: 'choose' } | { kind: 'none' };

/**
 * Class analytics needs one explicit class (the institution teacher proposal, 15 Dec 2026), never "the first class
 * found": in a school's workspace only that school's classes count, personal teaching has no school class, and with
 * several the teacher chooses.
 */
export function analyticsTarget(
  classes: readonly { id: number; title: string; institution: number }[] | undefined,
  workspace: string | null,
): AnalyticsTarget {
  if (!classes || workspace === 'personal') return { kind: 'none' };
  const here = workspace === null ? classes : classes.filter((c) => String(c.institution) === workspace);
  if (here.length === 1) return { kind: 'class', id: here[0].id, title: here[0].title };
  return here.length === 0 ? { kind: 'none' } : { kind: 'choose' };
}
