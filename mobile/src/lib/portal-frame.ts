/**
 * Which portal frame (top bar and sidebar) a page shows. A designed page draws its portal's frame
 * itself; every other page in that portal gets the same frame from the layout, so moving between
 * pages never swaps the shell.
 */
import { PRICING } from '@/lib/access/route';
import { isLiveDesign } from '@/lib/live-designs';

export type FramePortal = 'school' | 'parent' | 'teacher';
export type PageFrame = FramePortal | 'learner';

/**
 * How wide the sidebar is that the layout draws beside a page, before scaling: the width of each portal's own
 * designed sidebar (the grouped school sidebar is 232, the parent's 214). The teacher frame has a top bar only.
 */
const FRAME_SIDE_WIDTHS: Readonly<Record<FramePortal, number>> = { school: 232, parent: 214, teacher: 0 };

export function frameSideWidth(frame: FramePortal | null): number {
  return frame ? FRAME_SIDE_WIDTHS[frame] : 0;
}

/** Portals whose pages all share one designed frame. The learner's comes from the shell itself. */
const FRAMED_PORTALS: readonly string[] = ['school', 'parent', 'teacher'];

/** The parent pages that draw the parent frame themselves. */
export const PARENT_REF_PATHS: readonly string[] = ['/family/academics', '/family/settings', '/messages', '/fees'];

/** Learner pages drawn from a reference, in the learner's own header and sidebar. */
const LEARNER_REF_PATHS: readonly string[] = [
  '/',
  '/learn/projects',
  '/learn/library',
  '/learn/live-room',
  '/learn/explore',
  '/learn/lessons',
  '/learn/plan',
  '/learn/schools',
  '/learn/apply',
  '/learn/careers',
  '/network',
  '/network/learning',
];

/** Teacher pages that draw the teacher frame in any mode (a link can open one from another mode). */
const TEACHER_REF_PATHS: readonly string[] = ['/teach/studio', '/teach/course-editor', '/teach/host'];
const TEACHER_REF_PREFIXES: readonly string[] = [
  '/teach/live-host',
  '/teach/attendance',
  '/teach/verification',
  '/teach/library',
];

/** Full-screen pages: live rooms, the book reader and Pricing show no portal frame. */
const FULL_SCREEN_PATHS: readonly string[] = ['/teach/host', '/learn/live-room', PRICING];
const FULL_SCREEN_PREFIXES: readonly string[] = ['/teach/live-host/', '/learn/library/'];

/** Users & Growth's pages draw their own navy bar over their tabs on phones and tablets (Edwin's references, 21 Dec 2026). */
export const USERS_GROWTH_PATHS: readonly string[] = ['/command/growth', '/command/engagement', '/command/retention', '/command/regions'];

/** What decides whether a page shows the app's own bars. */
export interface AppBarsInput {
  path: string;
  /** A design build (sample data). */
  design: boolean;
  /** The page is on its way to Pricing or sign-up. */
  locked: boolean;
  /** A book reader holds the screen (lib/reader-focus). */
  readerFocus: boolean;
}

/**
 * Whether the app shell hides its bars (top bar, tab bar, free-month strip) for this page: a library
 * book while its reader holds the screen, in any build, Q&A with Learners (which draws its own), and the
 * live rooms in design builds.
 */
export function hidesAppBars({ path, design, locked, readerFocus }: AppBarsInput): boolean {
  if (locked) return false;
  if (readerFocus && path.startsWith('/learn/library/')) return true;
  // Q&A with Learners draws its own top bar, phone tab bar and free-month card (its Dec 2026 mockups).
  if (path.startsWith('/network/questions/')) return true;
  const liveRoom = path === '/teach/host' || path.startsWith('/teach/live-host') || path === '/learn/live-room';
  // A real build draws them full screen too once their designed room runs on the API (lib/live-designs).
  return liveRoom && (design || isLiveDesign(path));
}

/** Every school-admin page draws the school frame. */
export function isSchoolRefPath(path: string): boolean {
  return path.startsWith('/admin/');
}

/** Every Maple Command page draws the command frame, a school-admin frame. */
export function isCommandRefPath(path: string): boolean {
  return path.startsWith('/command/');
}

function isTeacherRefPath(path: string): boolean {
  return TEACHER_REF_PATHS.includes(path) || TEACHER_REF_PREFIXES.some((p) => path.startsWith(p));
}

/** The path a screen of the signed-in stack serves, from its route name and params. */
export function routePath(name: string, params?: Readonly<Record<string, unknown>>): string {
  const segments = name
    .split('/')
    .filter((s) => s !== 'index')
    .map((s) => {
      const key = /^\[(.+)\]$/.exec(s)?.[1];
      const value = key ? params?.[key] : undefined;
      return typeof value === 'string' || typeof value === 'number' ? String(value) : s;
    });
  return `/${segments.join('/')}`;
}

/** The frame this page draws itself in a design build, or null when it leaves the frame to the layout. */
export function ownFrame(portal: string, path: string): PageFrame | null {
  // School Network draws its own navy frame for every role.
  if (path === '/network' || path.startsWith('/network/')) return portal === 'command' ? 'school' : (portal as PageFrame);
  if (isSchoolRefPath(path) || isCommandRefPath(path) || ((portal === 'school' || portal === 'command') && path === '/')) return 'school';
  if (isTeacherRefPath(path)) return 'teacher';
  if (portal === 'parent' && (path === '/' || PARENT_REF_PATHS.includes(path))) return 'parent';
  if (portal === 'learner' && (LEARNER_REF_PATHS.includes(path) || path.startsWith('/learn/library/'))) return 'learner';
  return null;
}

/** The portal frame the layout draws around this page, or null when the page needs none from it. */
export function layoutFrame(portal: string, path: string): FramePortal | null {
  if (!FRAMED_PORTALS.includes(portal)) return null;
  if (
    portal === 'teacher' &&
    (path === '/' ||
      path === '/teach/calendar' ||
      path === '/teach/new-session' ||
      path === '/teach/learners' ||
      path === '/teach/class-spaces' ||
      path === '/teach/grading' ||
      path.startsWith('/teach/grading/') ||
      path === '/teach/assignments' ||
      path.startsWith('/teach/assignments/') ||
      path === '/teach/storefront' ||
      path.startsWith('/teach/storefront/') ||
      path === '/teach/earnings' ||
      path.startsWith('/teach/earnings/') ||
      path === '/messages' ||
      path.startsWith('/messages/') ||
      path === '/inbox' ||
      path === '/learn/library' ||
      path === '/learn/past-papers')
  ) {
    return null;
  }
  if (FULL_SCREEN_PATHS.includes(path) || FULL_SCREEN_PREFIXES.some((p) => path.startsWith(p))) return null;
  if (ownFrame(portal, path) !== null) return null;
  return portal as FramePortal;
}

/**
 * The frame around the notice a refused page shows: the account's own portal's, so its menu stays in reach. Null where
 * the app shell draws the bars itself (learners, teachers and Maple Command).
 */
export function refusedFrame(portal: string): FramePortal | null {
  return portal === 'school' || portal === 'parent' ? portal : null;
}

/**
 * The frame the layout draws in this build. Every build frames the school, parent and teacher portals;
 * a real build's frames name the signed-in person (and a parent's children) from the API.
 */
export function buildLayoutFrame(portal: string, path: string, design: boolean): FramePortal | null {
  const frame = layoutFrame(portal, path);
  if (design) return frame;
  return frame;
}

/**
 * Whether the phone shows the portal's own tab bar (the one its designs draw) rather than the shared one: on a
 * designed page, and on a page the layout gives the school or parent frame, so its bottom bar matches the frame above it.
 */
export function drawsPortalTabs(designed: boolean, layout: FramePortal | null): boolean {
  return designed || layout === 'school' || layout === 'parent';
}

interface MenuLink {
  label: string;
  href: string;
}

/** The menu item to tint for this page: its own link, else the deepest link it sits under (never Home). */
export function activeLabel(items: readonly MenuLink[], path: string): string {
  const exact = items.find((i) => i.href === path);
  if (exact) return exact.label;
  const parents = items.filter((i) => i.href !== '/' && path.startsWith(`${i.href}/`));
  const deepest = parents.reduce<MenuLink | null>((best, i) => (best && best.href.length >= i.href.length ? best : i), null);
  return deepest?.label ?? '';
}
