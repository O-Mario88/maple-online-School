/**
 * Who sees which portal, and what each portal's menu holds. The app shell
 * draws the menu as a sidebar on wide screens and a tab bar on phones.
 *
 * Items marked `preview` are design screens built on mock data; they only
 * appear in builds with EXPO_PUBLIC_MOCK_DATA=true (see lib/mock.ts).
 */
import { commandShellNavItems } from '@/features/command/navigation/command-navigation';
import { schoolShellNavItems } from '@/features/school/navigation/school-navigation';
import type { IconName } from './icons';
import { PUBLIC_PREVIEWS } from './public-previews';

export const PORTALS = ['learner', 'teacher', 'parent', 'school', 'command'] as const;
export type Portal = (typeof PORTALS)[number];

export const PORTAL_LABELS: Readonly<Record<Portal, string>> = {
  learner: 'Learner',
  teacher: 'Teacher',
  parent: 'Parent',
  school: 'School',
  command: 'Maple Command',
};

export interface Person {
  role: string;
  /** sees_finances: whether the API lets the person read that school's money. */
  /** counsels: whether the person keeps counselling sessions at that school, by role or named by it. */
  memberships: readonly { role: string; status: string; sees_finances?: boolean; counsels?: boolean }[];
  children: readonly { user_id: number }[];
}

export interface NavItem {
  key: string;
  label: string;
  /** A shorter label for the phone tab bar, where a fifth of the screen is all there is. */
  short?: string;
  /** An app path; every one has a route file (navigation.test.ts checks). */
  href: string;
  icon: IconName;
  /** A design screen on mock data, hidden from deployment builds. */
  preview?: boolean;
  /**
   * Other paths that light this item, such as the live hub for Classes. One ending in "/" claims only the pages under
   * it, for an address that is not a page of its own (/learners/ for a learner's pages; /learners itself is public).
   */
  also?: readonly string[];
  /** Where the item opens on mock data, when a designed page stands in for the live one. */
  designHref?: string;
  /** The collapsible sidebar heading the item sits under (the learner's More). */
  group?: string;
  /**
   * The pages inside this one, its own first, switched between in a row at the top of each (SectionTabs). The item owns
   * them all, so it stays lit on every one, and no menu, More page or phone tab lists them (My Plan, Edwin, 1 Jan 2027).
   */
  sections?: readonly NavItem[];
  /** Its place in the phone tab bar, when the menu names its tabs. */
  tab?: number;
  /** Shown only in the teacher's personal (independent tutor) workspace, such as Storefront and Earnings. */
  personalOnly?: boolean;
  /**
   * In a school's workspace, the teaching capability the teacher's roles there must carry for the item to show
   * (GET /api/v1/teacher/workspaces/; api/internal/teacherscope/capabilities.go). A class's own teacher carries them all.
   */
  needs?: TeacherCapability;
  /**
   * For the learner menu: the page is about a school's records (school fees), so it shows only to a learner who has a
   * school context. Independent learning shows to every learner (the learner navigation standard, 18 Dec 2026).
   */
  needsSchool?: boolean;
  /**
   * For the learner menu: the page is for learners without a school (an independent candidate registers for national
   * exams through a centre; a school's learner sits them through their school), so a learner with a school context
   * doesn't see it (School Connect, approved by Edwin 19 Dec 2026).
   */
  independentOnly?: boolean;
  /** The item claims only its own page (and `also`), because another item owns pages under it. */
  exact?: boolean;
}

/** What a teacher's roles at one school let them do there (the Go API's teacherscope capabilities). */
export type TeacherCapability = 'classes.read' | 'attendance.record' | 'assignments.grade' | 'learners.read' | 'live.host' | 'resources.author';

// Matches the Go API's roles: Leaders, Finance and Staff.
const SCHOOL_ROLES = new Set(['headteacher', 'deputy', 'dos', 'exam_officer', 'ict_admin', 'registrar']);
const TEACHING_ROLES = new Set(['class_teacher', 'subject_teacher', 'librarian', 'counselor']);

/** The portals an account can use, its main one first. */
/** Whether the account is a learner's: only they have learner contexts (GET /api/v1/learner/workspaces/). */
export function isLearnerAccount(person: Person | null): boolean {
  return person?.role === 'student';
}

export function portalsFor(person: Person): Portal[] {
  const active = person.memberships.filter((m) => m.status === 'active');
  const leads = active.some((m) => SCHOOL_ROLES.has(m.role));
  const teaches = leads || active.some((m) => TEACHING_ROLES.has(m.role));
  const portals: Portal[] = [];
  const add = (p: Portal, when: boolean) => {
    if (when && !portals.includes(p)) portals.push(p);
  };
  add('command', person.role === 'admin');
  add('school', leads || person.role === 'institution');
  add('teacher', teaches || person.role === 'teacher');
  add('parent', person.role === 'parent' || person.children.length > 0);
  add('learner', person.role === 'student');
  return portals.length > 0 ? portals : ['learner'];
}

const item = (key: string, label: string, href: string, icon: IconName, preview = false): NavItem => ({ key, label, href, icon, preview });
const p = (key: string, label: string, href: string, icon: IconName): NavItem => item(key, label, href, icon, true);

const home = item('home', 'Home', '/', 'home');
// Lessons and live classes live on the Classes page for everyone; staff plan and publish on Teach live.
const lessons: NavItem = { ...item('lessons', 'Lessons', '/learn/live', 'play'), also: ['/learn/live'] };
// One Library page for everyone; staff add, review and share items on Library review. Past Papers sits under the Library crumbs.
const library: NavItem = { ...item('library', 'Library', '/learn/library', 'library'), also: ['/learn/library', '/learn/past-papers', '/learn/offline'] };
const curriculum = item('curriculum', 'Curriculum', '/curriculum', 'map');
const fees = item('fees', 'Fees', '/fees', 'wallet');
const messages = item('messages', 'Messages', '/messages', 'chat');

// Order matters: on phones the first four (or five) become tabs, unless the menu numbers its tabs.
// The plans page: where the free month continues, and where people land once it has ended.
const pricing = p('pricing', 'Pricing', '/plans', 'wallet');

const inGroup = (group: string, items: readonly NavItem[]): NavItem[] => items.map((i) => ({ ...i, group }));
const tab = (n: number, i: NavItem): NavItem => ({ ...i, tab: n });

/** A learner plans, reads what they have shown, then explores where it leads: My Plan's three pages, in that order. */
const planSections: readonly NavItem[] = [
  item('plan', 'My Plan', '/learn/plan', 'target'),
  item('progress', 'Progress', '/learn/progress', 'chart'),
  item('careers', 'Career Compass', '/learn/careers', 'map'),
];

const MENUS: Readonly<Record<Portal, readonly NavItem[]>> = {
  // The one learner menu: the sidebar on wide screens (in the references' order, the rest under More),
  // and on phones the four numbered tabs plus More (the Dec 2026 home design: Home, Subjects, Classes, Library).
  learner: [
    tab(1, home),
    // Universities and programs are Career Compass's, so My Plan stays lit on them.
    { ...item('plan', 'My Plan', '/learn/plan', 'target'), also: ['/universities'], sections: planSections },
    // The Subject Library: every subject of the learner's class, on the API in every build. A class's course
    // page opens from it, so it lights Subjects too.
    tab(2, { ...item('subjects', 'Subjects', '/learn/subjects', 'book'), also: ['/learn/course'] }),
    { ...item('video-lessons', 'Video Lessons', '/learn/lessons', 'play'), short: 'Videos', also: ['/learn/lesson', '/learn/shorts'] },
    tab(3, { ...lessons, label: 'Live Classes', short: 'Classes', icon: 'live', also: ['/learn/live', '/learn/live-room'] }),
    // Ported to the API: the designed page in every build.
    { key: 'assignments', label: 'Assignments', href: '/learn/assignments', icon: 'clipboard' },
    tab(4, library),
    // School Network: the shared network, on the API in every build (school discovery is inside it).
    { ...item('schools', 'School Network', '/network', 'building'), short: 'Network', also: ['/learn/schools', '/learn/apply'] },
    // School Connect for independent learners. Saved Schools joins it when its page is built.
    ...inGroup('Examinations & Schools', [
      { ...item('exams-registration', 'National Exam Registration', '/learn/exams', 'clipboard'), short: 'Exams', also: ['/learn/exams/apply', '/learn/exams/visit', '/learn/exams/pass', '/learn/exams/confirmed'], exact: true, independentOnly: true },
      { ...item('discover-schools', 'Discover Schools', '/learn/exams/centres', 'pin'), short: 'Schools', also: ['/learn/exams/directory', '/learn/exams/compare', '/learn/exams/schools'], independentOnly: true },
      { ...item('my-applications', 'My Applications', '/learn/applications', 'folder'), short: 'Applications', independentOnly: true },
    ]),
    ...inGroup('More', [
      item('explore', 'Explore', '/learn/explore', 'search'),
      item('exam', 'Exam Practice', '/learn/paper', 'timer'),
      item('past-papers', 'Past Papers', '/learn/past-papers', 'doc'),
      item('passport', 'Achievements', '/learn/passport', 'trophy'),
      item('squad', 'Study Squads', '/learn/squads', 'people'),
      item('projects', 'Projects', '/learn/projects', 'folder'),
      item('account', 'My Account', '/learn/account', 'person'),
      item('billing', 'Billing', '/learn/billing', 'wallet'),
      pricing,
      { ...fees, needsSchool: true },
      curriculum,
    ]),
  ],
  teacher: [
    tab(1, home),
    tab(2, {
      ...item('lessons', 'Classes', '/teach/class-spaces', 'live'),
      short: 'Classes',
      also: ['/teach/class-spaces', '/learn/live', '/learn/lessons'],
      needs: 'classes.read',
    }),
    // Edwin's yes of 24 Dec 2026: after Classes, not a phone tab.
    { ...item('study-squads', 'Study Squads', '/teach/squads', 'people'), short: 'Squads', needs: 'classes.read' },
    tab(3, {
      ...item('grading', 'Assignments', '/teach/assignments', 'clipboard'),
      short: 'Assignments',
      also: ['/teach/assignments', '/teach/assignments/new', '/teach/grading', '/new-assignment'],
      needs: 'assignments.grade',
    }),
    tab(4, { ...messages, short: 'Messages' }),
    { ...item('library', 'Library', '/teach/library', 'library'), also: ['/teach/library', '/learn/library', '/learn/past-papers'] },
    { ...item('calendar', 'Schedule', '/teach/calendar', 'calendar'), also: ['/teach/calendar', '/teach/new-session'] },
    { ...item('learners-heatmap', 'Students', '/teach/learners', 'people'), also: ['/learners/'], needs: 'learners.read' },
    ...inGroup('More', [
      curriculum,
      { ...item('storefront', 'Storefront', '/teach/storefront', 'person'), personalOnly: true },
      { ...item('earnings', 'Earnings', '/teach/earnings', 'wallet'), personalOnly: true },
      item('verification', 'Verification', '/teach/verification', 'check'),
      // The Library's staff tools: the review queue, adding items and class reading (the Library is the design).
      item('library-review', 'Library review', '/library-review', 'library'),
      // The Classes page's teaching tools: planning lessons, Teams meetings, replays and attendance (Classes is the design).
      item('teach-live', 'Teach live', '/teach-live', 'live'),
      { ...item('attendance-register', 'Attendance', '/teach/attendance', 'calendar'), needs: 'attendance.record' },
      { ...item('course-editor', 'Subject builder', '/teach/course-editor', 'book'), needs: 'resources.author' },
      { ...item('host', 'Live host', '/teach/host', 'live'), needs: 'live.host' },
      { ...item('studio', 'AI studio', '/teach/studio', 'sparkle'), needs: 'resources.author' },
      { ...item('shorts-creator', 'Shorts creator', '/teach/shorts', 'play'), needs: 'resources.author' },
      item('teacher-network', 'School Network', '/network/teaching', 'globe'),
      pricing,
    ]),
  ],
  // The parent menu is the approved parent sidebar (PortalFrame's ParentDesk draws it), in its order and words; the
  // phone bar's four design tabs are named here. Children opens Settings on its Children tab, so Settings owns that page.
  parent: [
    tab(1, home),
    item('children', 'Children', '/family/settings?tab=children', 'people'),
    tab(2, item('family-academics', 'Academics', '/family/academics', 'book')),
    tab(3, messages),
    tab(4, item('attendance', 'Calendar', '/family/attendance', 'calendar')),
    item('approvals', 'Approvals', '/family/approvals', 'check'),
    fees,
    library,
    item('family-settings', 'Settings', '/family/settings', 'settings'),
  ],
  school: [...schoolShellNavItems(), pricing],
  command: commandShellNavItems(),
};

/**
 * The parent home's own sidebar, as the approved parent home design draws it (13 items in its order, words and icons).
 * It is a launcher drawn only on the home page, where Home is lit; the pages it opens belong to the parent menu above.
 * In a real build each item opens the parent page that serves it: the child's Academics on the matching tab, since the
 * learner's own pages answer only the learner. The design build opens the design's sample pages (designHref).
 * Projects has no parent page yet, so it shows only in the design build.
 */
const academicsTab = (key: string, label: string, tab: string, icon: IconName, design: string): NavItem => ({
  ...item(key, label, `/family/academics?tab=${tab}`, icon),
  designHref: design,
});
const PARENT_HOME_MENU: readonly NavItem[] = [
  tab(1, home),
  tab(2, item('home-classes', 'Classes', '/learn/live', 'book')),
  tab(3, academicsTab('home-assignments', 'Assignments', 'assignments', 'clipboard', '/learn/assignments')),
  academicsTab('home-tests', 'Tests & Quizzes', 'grades', 'sparkle', '/learn/paper'),
  p('home-projects', 'Projects', '/learn/projects', 'folder'),
  academicsTab('home-progress', 'Progress', 'skill-tree', 'chart', '/learn/progress'),
  academicsTab('home-results', 'Results', 'report-cards', 'trophy', '/learn/passport'),
  item('home-library', 'Library', '/learn/library', 'book'),
  // Each opens its own tab of the page it shares, so every item has its own address (audit D-08, Edwin agreed 22 Dec 2026).
  item('home-live-classes', 'Live Classes', '/learn/live?tab=bootcamp', 'calendar'),
  item('home-live-tutoring', 'Live Tutoring', '/learn/live?tab=tutor', 'mic'),
  item('home-teachers', 'My Teachers', '/messages?tab=teachers', 'people'),
  tab(4, item('home-messages', 'Messages', '/messages', 'mail')),
  item('home-settings', 'Settings', '/family/settings', 'settings'),
];

/**
 * The two parents Maple serves (Edwin, 18 Dec 2026): the school learner's parent pays the school, the independent
 * learner's parent pays Maple. Which one a parent is follows the chosen child (the API's parent_context).
 */
export type ParentKind = 'school' | 'independent';

/**
 * A parent's menu: the 9-item parent sidebar for a school learner's parent, the navy 13-item one for an independent
 * learner's parent. Until the API names the chosen child (and in the design build) it is the 9-item one, which the
 * parent pages are drawn with.
 */
export function parentMenu(kind: ParentKind | undefined, mock = false): readonly NavItem[] {
  return kind === 'independent' ? parentHomeMenu(mock) : navFor('parent', mock);
}

/**
 * Which item a parent page lights: the page's own (`label`) where the menu has it; otherwise, for the independent
 * parent's menu, the first item that opens this page on this tab (Tests & Quizzes on Academics' grades), or on this
 * page at all. Empty when the menu has no way here.
 */
export function parentActiveLabel(items: readonly NavItem[], label: string, path: string, tab: string | undefined): string {
  if (items.some((i) => i.label === label)) return label;
  const opens = items.filter((i) => i.href.split('?')[0] === path);
  const onTab = tab ? opens.find((i) => new URLSearchParams(i.href.split('?')[1] ?? '').get('tab') === tab) : undefined;
  return (onTab ?? opens[0])?.label ?? '';
}

/** Whether a bottom-bar item is the page on screen: the same page, and the same tab of it where the item names one. */
export function opensThis(href: string, path: string, tab: string | undefined): boolean {
  const [page, query] = href.split('?');
  const wanted = new URLSearchParams(query ?? '').get('tab');
  return page === path && (wanted === null || wanted === tab);
}

/**
 * The bottom-bar tab a page lights: its own; the one whose page it sits under (the week's page under Academics); or
 * More, which holds every other page of the menu. None for a page no menu lists.
 */
export function litTab(tabs: readonly { href: string }[], menu: readonly NavItem[], path: string, tab: string | undefined): string | undefined {
  const own = tabs.find((t) => opensThis(t.href, path, tab));
  if (own) return own.href;
  const owned = activeKey(menu, path);
  const owner = menu.find((i) => i.href.includes('?') && opensThis(i.href, path, tab)) ?? menu.find((i) => i.key === owned);
  if (!owner) return undefined;
  return tabs.find((t) => t.href === owner.href)?.href ?? tabs.find((t) => t.href === '/more')?.href;
}

/** The parent home sidebar's items for this build (the design build shows the whole design). */
export function parentHomeMenu(mock = false): readonly NavItem[] {
  return forBuild(PARENT_HOME_MENU, mock);
}

export function navFor(portal: Portal, mock = false): readonly NavItem[] {
  return forBuild(MENUS[portal], mock);
}

/** A menu as a build shows it: previews only in the design build, which opens each item's designHref. */
function forBuild(items: readonly NavItem[], mock: boolean): readonly NavItem[] {
  const shown = items.filter((i) => mock || !i.preview);
  return mock ? shown.map((i) => (i.designHref ? { ...i, href: i.designHref } : i)) : shown;
}

const MAX_TABS = 5;

/**
 * How many tabs a phone's bottom bar holds at this screen width, More included (Edwin, 18 Dec 2026: the bar follows the
 * phone's size). The approved designs are drawn at 375–430 points with five; a small phone keeps four so labels stay
 * readable, and a wide phone or a tablet held upright (below the sidebar's width) fits six or seven.
 */
export function phoneTabSlots(width: number): number {
  if (width < 360) return MAX_TABS - 1;
  if (width < 480) return MAX_TABS;
  if (width < 600) return MAX_TABS + 1;
  return MAX_TABS + 2;
}

/**
 * The phone tab bar: as many items as fit (five by default), or one fewer and a More tab. A menu can name its tabs
 * (the learner's does): they come first, then the rest of the menu in order on a phone with room for more.
 */
export function tabBar(items: readonly NavItem[], slots: number = MAX_TABS): { tabs: readonly NavItem[]; more: boolean } {
  const named = items.filter((i) => i.tab !== undefined).sort((x, y) => (x.tab ?? 0) - (y.tab ?? 0));
  const ordered = [...named, ...items.filter((i) => i.tab === undefined)];
  if (ordered.length <= slots) return { tabs: ordered, more: false };
  return { tabs: ordered.slice(0, slots - 1), more: true };
}

/** The longest page name a phone tab shows whole ("Assignments" fits); a longer one stays in More. */
const PHONE_TAB_LABEL_MAX = 12;

/**
 * A designed phone bar (its last tab is More) fitted to the phone: on a small phone the last tabs before More go (More
 * still opens them); on a wide one the menu's other pages, in menu order, not already on the bar and with a name short enough for a tab,
 * fill the room.
 */
export function fitPhoneTabs<T extends { href: unknown; label: string }>(designed: readonly T[], slots: number, extras: readonly T[]): readonly T[] {
  const more = designed[designed.length - 1];
  const body = designed.slice(0, -1);
  const room = slots - 1;
  if (body.length >= room) return [...body.slice(0, room), more];
  const taken = new Set(designed.map((t) => String(t.href)));
  const added = extras.filter(
    (e, i) => e.label.length <= PHONE_TAB_LABEL_MAX && !taken.has(String(e.href)) && extras.findIndex((x) => String(x.href) === String(e.href)) === i,
  );
  return [...body, ...added.slice(0, room - body.length), more];
}

/** Whether a path is the address or a page under it; an address ending in "/" claims only the pages under it. */
function isUnder(path: string, href: string): boolean {
  if (href.endsWith('/')) return path.startsWith(href) && path.length > href.length;
  return path === href || path.startsWith(`${href}/`);
}

/**
 * The menu item for the current path: Home only on "/", others by prefix, the first item in menu order that claims
 * it. Order is how a menu names a page's one owner: the learner design files Past Papers under Library's crumbs, so
 * Library (listed first) lights there although Past Papers also has its own item under More.
 */
export function activeKey(items: readonly NavItem[], pathname: string): string | undefined {
  if (pathname === '/') return items.find((i) => i.href === '/')?.key;
  const under = (href: string) => isUnder(pathname, href);
  const claims = (i: NavItem) => (i.exact ? pathname === i.href : under(i.href)) || (i.also ?? []).some(under) || (i.sections ?? []).some((s) => under(s.href.split('?')[0]));
  return items.find((i) => i.href !== '/' && claims(i))?.key;
}

/** The public pages (lib/public-previews, kept apart so the home page loads it without this file). */
export { PUBLIC_PREVIEWS };

/** Screens that open over any portal: reached from buttons, not a menu. */
export const SHARED_PREVIEWS = [
  { href: '/report-concern', label: 'Report a concern', icon: 'flag' },
  { href: '/checkout', label: 'Checkout', icon: 'wallet' },
] as const satisfies readonly { href: string; label: string; icon: IconName }[];

/** The full-screen live classroom: signed-in only, outside the app shell so the lesson gets the whole screen. */
export const CLASSROOM = { href: '/classroom/p7-maths-revision-bootcamp', route: 'classroom/[slug]' } as const;

/** The sample one-tap checkout link that pay buttons open while the app runs on sample data. */
export const SAMPLE_CHECKOUT = PUBLIC_PREVIEWS.find((p) => p.label === 'One-tap checkout')?.href ?? '/pay';

/** Matches Breakpoints.wide in constants/theme (lib stays free of the theme so tests can load it). */
export const NAV_WIDE = 960;
export type NavMode = 'sidebar' | 'topbar' | 'tabs';

/**
 * Where the menu goes: bottom tabs on phones and narrow windows; a sidebar in an installed app
 * (the web app installed on a computer, or a tablet); a top bar in an ordinary browser tab.
 */
export function navMode(d: { os: string; width: number; installed: boolean }): NavMode {
  if (d.width < NAV_WIDE) return 'tabs';
  if (d.os !== 'web') return 'sidebar';
  return d.installed ? 'sidebar' : 'topbar';
}

/** The top bar: the first main pages that fit, then a More menu with the rest and the extras. */
/** The most pages a top bar shows before More: past seven, a menu stops being scannable (Nov 2026 audit). */
export const TOP_BAR_MAX = 7;

/** The learner's top bar: the place Progress had stays empty now it is inside My Plan (Edwin, 1 Jan 2027). */
const LEARNER_TOP_BAR_MAX = 6;

/** The most pages a portal's top bar shows before More. */
export const topBarMax = (portal: Portal): number => (portal === 'learner' ? LEARNER_TOP_BAR_MAX : TOP_BAR_MAX);

export function topBarSplit(items: readonly NavItem[], slots: number, most: number = TOP_BAR_MAX): { tabs: NavItem[]; more: NavItem[] } {
  const main = items.filter((i) => !i.group);
  const n = Math.max(1, Math.min(slots, main.length, most));
  return { tabs: main.slice(0, n), more: [...main.slice(n), ...items.filter((i) => i.group)] };
}

/** A menu without the items (and sections) the account's role may not open. */
/**
 * A teacher's menu for the workspace they chose (Edwin's proposal, section 10): a school's workspace leaves out the
 * personal commercial tools, which stay in the independent tutor workspace. Before one is chosen, everything shows.
 * With the school's capabilities (the institution teacher proposal, 15 Dec 2026), only the tools its roles carry show.
 */
export function forWorkspace(items: readonly NavItem[], workspace: string | null, capabilities: readonly string[] | null = null): readonly NavItem[] {
  if (workspace === null || workspace === 'personal') return items;
  // In a school, also leave out the tools the teacher's roles there don't carry, once those are known.
  return items.filter((i) => !i.personalOnly && (capabilities === null || i.needs === undefined || capabilities.includes(i.needs)));
}

/**
 * A learner's menu for the schools they learn at (GET /api/v1/learner/workspaces/): without a school, the pages about
 * a school's records leave; with one, the pages only an independent learner uses leave; independent learning stays. null (not known yet, or the design build) keeps the
 * whole menu. The API still checks every record itself.
 */
export function forLearnerContext<T extends NavItem>(items: readonly T[], schools: readonly unknown[] | null): readonly T[] {
  if (schools === null) return items;
  if (schools.length > 0) return items.filter((i) => !i.independentOnly);
  return items.filter((i) => !i.needsSchool);
}

/**
 * The context a learner's saved menu state belongs to: their first school, else their independent learning (null);
 * undefined while their schools aren't known. The menu is the same for their school work and their own study
 * (lib/learner-context), so both keep one state.
 */
export function learnerMenuContext(list: { schools: readonly { id: number }[] } | undefined): number | null | undefined {
  if (!list) return undefined;
  return list.schools[0]?.id ?? null;
}

/** Where the teacher menu's personal-only items go (Storefront, Earnings). */
const PERSONAL_ONLY_HREFS: ReadonlySet<string> = new Set(MENUS.teacher.filter((i) => i.personalOnly).map((i) => i.href));

/** Capability required by a teacher route or symbolic destination ("analytics"), derived from MENUS.teacher. */
function teacherNeedsFor(cleanDest: string): TeacherCapability | undefined {
  if (cleanDest === 'analytics') return 'learners.read';
  const match = MENUS.teacher.find((i) =>
    [i.href, ...(i.also ?? [])].some((h) => h !== '/' && isUnder(cleanDest, h)),
  );
  return match?.needs;
}

/**
 * Whether a teacher design's own link (a top bar tab, a side menu entry, or a phone tab) is left out in the chosen
 * workspace: the same rule as forWorkspace, so the designs' menus never offer personal commercial tools while working
 * for a school and never offer school tools the teacher's roles there don't carry.
 */
export function hiddenInWorkspace(
  dest: string,
  workspace: string | null,
  capabilities: readonly string[] | null = null,
): boolean {
  if (workspace === null || workspace === 'personal') return false;
  const clean = dest.split(/[?#]/, 1)[0];
  if (PERSONAL_ONLY_HREFS.has(clean)) return true;
  if (capabilities === null) return false;
  const need = teacherNeedsFor(clean);
  return need !== undefined && !capabilities.includes(need);
}

export function onlyAllowed(items: readonly NavItem[], may: (href: string) => boolean): NavItem[] {
  return items.filter((i) => may(i.href)).map((i) => (i.sections ? { ...i, sections: i.sections.filter((s) => may(s.href)) } : i));
}

/** The pages inside a menu item, for the row that switches between them; none when the menu has no such item. */
export function sectionsOf(items: readonly NavItem[], key: string): readonly NavItem[] {
  return items.find((i) => i.key === key)?.sections ?? [];
}

/**
 * Where an item with pages inside it opens, for someone whose plan doesn't open the first: the first page that is open
 * to them, so what they may read never goes out of reach with the item that holds it (Progress is free, My Plan is not).
 */
export function openSections(items: readonly NavItem[], locked: (href: string) => boolean): NavItem[] {
  return items.map((i) => {
    if (!i.sections || !locked(i.href)) return i;
    const open = i.sections.find((s) => !locked(s.href));
    return open ? { ...i, href: open.href } : i;
  });
}
