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
