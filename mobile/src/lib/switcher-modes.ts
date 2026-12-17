/**
 * The role switcher's cards for the modes a person really has. With design data each card
 * takes its design (illustrated tile, colour and description); the design's sample person
 * (their name and photo) is left out, since it isn't who is signed in.
 */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import { type Portal, PORTAL_LABELS } from '@/lib/navigation';
import { Maple } from '@/constants/maple';

export interface Mode {
  key: string;
  portal: Portal;
  title: string;
  tagline: string;
  detail: string;
  short: string;
  icon: IconName;
  tint: string;
  tile?: number;
  photo?: number;
  /** For a teacher card: the workspace it opens, a school id or "personal". */
  workspace?: string;
}

export type TeacherWorkspaces = components['schemas']['TeacherWorkspaces'];

const BLUE = Maple.blue;
const PORTAL_ICONS: Readonly<Record<Portal, IconName>> = { learner: 'cap', teacher: 'school', parent: 'people', school: 'grid', command: 'settings' };

/**
 * The switcher's cards. A teacher whose workspaces are known gets the design's School Teacher card
 * for each school they work at, named after it, and its Independent Tutor card for their personal
 * teaching; until then, one Teacher card.
 */
export function modesFrom(portals: readonly Portal[], designed: readonly Mode[] | undefined, workspaces?: TeacherWorkspaces): Mode[] {
  return portals.flatMap((portal) => (portal === 'teacher' && workspaces ? teacherModes(designed, workspaces) : [portalMode(portal, designed)]));
}

function teacherModes(designed: readonly Mode[] | undefined, workspaces: TeacherWorkspaces): Mode[] {
  const card = (key: string) => designed?.find((d) => d.key === key);
  const school = card('school-teacher');
  const tutor = card('tutor');
  const schools: Mode[] = workspaces.schools.map((s) => ({
    key: `school-teacher:${s.id}`,
    portal: 'teacher',
    title: 'School Teacher Mode',
    tagline: s.name,
    detail: school?.detail ?? '',
    short: school?.short ?? '',
    icon: school?.icon ?? PORTAL_ICONS.teacher,
    tint: school?.tint ?? BLUE,
    tile: school?.tile,
    workspace: String(s.id),
  }));
  if (!workspaces.personal) return schools;
  return [
    ...schools,
    {
      key: 'tutor',
      portal: 'teacher',
      title: 'Independent Tutor Mode',
      tagline: '',
      detail: tutor?.detail ?? '',
      short: tutor?.short ?? '',
      icon: tutor?.icon ?? 'person',
      tint: tutor?.tint ?? BLUE,
      tile: tutor?.tile,
      workspace: 'personal',
    },
  ];
}

function portalMode(portal: Portal, designed: readonly Mode[] | undefined): Mode {
  const card = designed?.find((d) => d.portal === portal);
  return {
    key: portal,
    portal,
    title: `${PORTAL_LABELS[portal]} Mode`,
    tagline: '',
    detail: card?.detail ?? '',
    short: card?.short ?? '',
    icon: card?.icon ?? PORTAL_ICONS[portal],
    tint: card?.tint ?? BLUE,
    tile: card?.tile,
  };
}

/**
 * The mode a portal starts in when none is chosen: for a teacher, a school's mode before their own tutoring (the
 * real app opens their first school, else their personal teaching); otherwise the portal's first mode.
 */
export function startingMode(modes: readonly Mode[], portal: Portal): Mode | undefined {
  return modes.find((m) => m.portal === portal && m.key.startsWith('school-teacher')) ?? modes.find((m) => m.portal === portal);
}
