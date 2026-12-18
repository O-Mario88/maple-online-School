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

export interface ParentFrame {
  me: { name: string; mode: string; avatar: Picture; notifications: number };
  list: PortalChild[];
}

export function parentFrame(api: ApiParentFrame, apiUrl: string): ParentFrame {
  return {
    me: { name: api.me.name, mode: api.me.mode || 'Parent Mode', avatar: resolveSiteAsset(api.me.avatar, apiUrl), notifications: api.me.notifications },
    list: api.children.map((c) => ({ id: c.id, name: c.name, level: c.level, school: c.school, avatar: resolveSiteAsset(c.avatar, apiUrl) })),
  };
}
