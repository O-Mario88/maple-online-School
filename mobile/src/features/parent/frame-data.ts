import type { ParentKind } from '@/lib/navigation';
import type { SidebarNavigationPayload } from '@/lib/navigation-prefs-api';

/**
 * The parent frame's top bar in real builds: GET /api/v1/family/frame/ names the signed-in parent and gives
 * a pill for each linked child, as the designs' top bar shows them.
 */
import type { Picture } from '@/components/picture';
import type { PortalChild } from '@/features/portal/portalTypes';

import { type ApiPortalChild, type ApiPortalMe, resolveSiteAsset } from './settings/settings-data';

export interface ApiParentFrame {
  me: ApiPortalMe;
  children: ApiPortalChild[];
}

/** A child's key in the top bar and their learner account, for pages that read the child's own records. */
export interface ChildLearner {
  key: string;
  learner: number;
}

export interface ParentFrame {
  me: { name: string; mode: string; avatar: Picture; notifications: number };
  list: PortalChild[];
  learners: ChildLearner[];
}

export function parentFrame(api: ApiParentFrame, apiUrl: string): ParentFrame {
  return {
    me: { name: api.me.name, mode: api.me.mode || 'Parent Mode', avatar: resolveSiteAsset(api.me.avatar, apiUrl), notifications: api.me.notifications },
    list: api.children.map((c) => ({ id: c.id, name: c.name, level: c.level, school: c.school, avatar: resolveSiteAsset(c.avatar, apiUrl) })),
    learners: api.children.flatMap((c) => (c.student_user_id ? [{ key: c.id, learner: c.student_user_id }] : [])),
  };
}

/** The learner account of the child chosen in the top bar, else of the first child; undefined with none. */
export function childLearner(frame: Pick<ParentFrame, 'learners'> | undefined, current: string): number | undefined {
  const learners = frame?.learners ?? [];
  return (learners.find((l) => l.key === current) ?? learners[0])?.learner;
}

/** The parent's child a link names by learner account (?learner=41); undefined when it names none of theirs. */
export function linkedChild(frame: Pick<ParentFrame, 'learners'> | undefined, learner: string | undefined): string | undefined {
  return frame?.learners.find((l) => String(l.learner) === learner)?.key;
}

/**
 * One step of keeping the chosen child across devices, given the child last seen (null until the saved menu is
 * first read), the child chosen now and the child the server last confirmed (undefined until known, or with no
 * children): open once on the saved child (restore), then save each new pick (save).
 */
export function childSync(lastSeen: string | null, current: string, saved: string | undefined): { lastSeen: string | null; restore?: string; save?: string } {
  if (saved === undefined) return { lastSeen };
  if (lastSeen === null) return current === saved ? { lastSeen: saved } : { lastSeen: saved, restore: saved };
  if (current === lastSeen) return { lastSeen };
  return current === saved ? { lastSeen: current } : { lastSeen: current, save: current };
}

export type { ParentKind } from '@/lib/navigation';

/**
 * Which parent the menu is for, as the API decides from the chosen child (GET /api/v1/navigation/sidebar/parent/):
 * the school parent's while the child learns at a school, else the independent parent's. Undefined until the API
 * answers, and for a parent with no children.
 */
export function parentChildKind(context: SidebarNavigationPayload['parent_context']): ParentKind | undefined {
  return context?.kind;
}
