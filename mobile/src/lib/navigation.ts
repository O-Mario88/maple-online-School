/**
 * Who sees which portal, and what each portal's menu holds. The app shell
 * draws the menu as a sidebar on wide screens and a tab bar on phones.
 *
 * Items marked `preview` are design screens built on mock data; they only
 * appear in builds with EXPO_PUBLIC_MOCK_DATA=true (see lib/mock.ts).
 */
import { compassHref, LIVE_COMPASS_SECTIONS } from './careers/sections';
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
  memberships: readonly { role: string; status: string }[];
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
  /** Other paths that light this item, such as the live hub for Classes. */
  also?: readonly string[];
  /** Where the item opens on mock data, when a designed page stands in for the live one. */
  designHref?: string;
  /** The collapsible sidebar heading the item sits under (the learner's More). */
  group?: string;
  /** Sections shown under the item while it's open, such as Career Compass's. */
  children?: readonly NavItem[];
  /** Its place in the phone tab bar, when the menu names its tabs. */
  tab?: number;
}

// Matches the Go API's roles: Leaders, Finance and Staff.
const SCHOOL_ROLES = new Set(['headteacher', 'deputy', 'dos', 'exam_officer', 'ict_admin', 'registrar']);
const TEACHING_ROLES = new Set(['class_teacher', 'subject_teacher', 'librarian', 'counselor']);

/** The portals an account can use, its main one first. */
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
// Lessons and live classes live on the Classes page for everyone; staff plan and publish there.
const lessons: NavItem = { ...item('lessons', 'Lessons', '/learn/live', 'play'), also: ['/learn/live'] };
// One Library page for everyone; staff add and share items there. Past Papers sits under the Library crumbs.
const library: NavItem = { ...item('library', 'Library', '/learn/library', 'library'), also: ['/learn/library', '/learn/past-papers'] };
const curriculum = item('curriculum', 'Curriculum', '/curriculum', 'map');
const fees = item('fees', 'Fees', '/fees', 'wallet');
const school = item('school', 'Set-up', '/admin/onboarding', 'school');
const messages = item('messages', 'Messages', '/messages', 'chat');

// Order matters: on phones the first four (or five) become tabs, unless the menu numbers its tabs.
// The plans page: where the free month continues, and where people land once it has ended.
const pricing = p('pricing', 'Pricing', '/plans', 'wallet');

const inGroup = (group: string, items: readonly NavItem[]): NavItem[] => items.map((i) => ({ ...i, group }));
const tab = (n: number, i: NavItem): NavItem => ({ ...i, tab: n });
const compassSections: readonly NavItem[] = LIVE_COMPASS_SECTIONS.map((sec) => item(`careers-${sec.key}`, sec.nav, compassHref(sec.key), sec.icon));

const MENUS: Readonly<Record<Portal, readonly NavItem[]>> = {
  // The one learner menu: the sidebar on wide screens (in the references' order, the rest under More),
  // and on phones the four numbered tabs plus More (the Dec 2026 home design: Home, Subjects, Classes, Library).
  learner: [
    tab(1, home),
    item('plan', 'My Plan', '/learn/plan', 'target'),
    // The Subject Library: every subject of the learner's class, on the API in every build. A class's course
    // page opens from it, so it lights Subjects too.
    tab(2, { ...item('subjects', 'Subjects', '/learn/subjects', 'book'), also: ['/learn/course'] }),
    { ...item('video-lessons', 'Video Lessons', '/learn/lessons', 'play'), short: 'Videos', also: ['/learn/lesson'] },
    tab(3, { ...lessons, label: 'Live Classes', short: 'Classes', icon: 'live', also: ['/learn/live', '/learn/live-room'] }),
    // Ported to the API: the designed page in every build.
    { key: 'assignments', label: 'Assignments', href: '/learn/assignments', icon: 'clipboard' },
    item('progress', 'Progress', '/learn/progress', 'chart'),
    tab(4, library),
    // School Network: the shared network, on the API in every build (school discovery is inside it).
    { ...item('schools', 'School Network', '/network', 'building'), short: 'Network', also: ['/learn/schools', '/learn/apply'] },
    { ...item('careers', 'Career Compass', '/learn/careers', 'map'), short: 'Careers', also: ['/universities'], children: compassSections },
    ...inGroup('More', [
      item('explore', 'Explore', '/learn/explore', 'search'),
      item('shorts', 'Shorts', '/learn/shorts', 'sparkle'),
      item('exam', 'Exam Practice', '/learn/paper', 'timer'),
      item('past-papers', 'Past Papers', '/learn/past-papers', 'doc'),
      item('passport', 'Achievements', '/learn/passport', 'trophy'),
      item('squad', 'Study Squads', '/learn/squads', 'people'),
      item('projects', 'Projects', '/learn/projects', 'folder'),
      item('account', 'My Account', '/learn/account', 'person'),
      item('billing', 'Billing', '/learn/billing', 'wallet'),
      pricing,
      fees,
      curriculum,
    ]),
  ],
  teacher: [
    tab(1, home),
    tab(2, { ...item('lessons', 'Classes', '/teach/class-spaces', 'live'), short: 'Classes', also: ['/teach/class-spaces', '/learn/live', '/learn/lessons'] }),
    tab(3, {
      ...item('grading', 'Assignments', '/teach/assignments', 'clipboard'),
      short: 'Assignments',
      also: ['/teach/assignments', '/teach/assignments/new', '/teach/grading', '/new-assignment'],
    }),
    tab(4, { ...messages, short: 'Messages' }),
    { ...item('library', 'Library', '/teach/library', 'library'), also: ['/teach/library', '/learn/library', '/learn/past-papers'] },
    { ...item('calendar', 'Schedule', '/teach/calendar', 'calendar'), also: ['/teach/calendar', '/teach/new-session'] },
    { ...item('learners-heatmap', 'Students', '/teach/learners', 'people'), also: ['/learners'] },
    ...inGroup('More', [
      curriculum,
      item('storefront', 'Storefront', '/teach/storefront', 'person'),
      item('earnings', 'Earnings', '/teach/earnings', 'wallet'),
      item('verification', 'Verification', '/teach/verification', 'check'),
      item('attendance-register', 'Attendance', '/teach/attendance', 'calendar'),
      item('course-editor', 'Subject builder', '/teach/course-editor', 'book'),
      item('host', 'Live host', '/teach/host', 'live'),
      item('studio', 'AI studio', '/teach/studio', 'sparkle'),
      item('shorts-creator', 'Shorts creator', '/teach/shorts', 'play'),
      item('teacher-network', 'School Network', '/network/teaching', 'globe'),
      pricing,
    ]),
  ],
  parent: [
    { ...home, label: 'Family' },
    item('family-academics', 'Academics', '/family/academics', 'book'),
    messages,
    fees,
    lessons,
    library,
    item('attendance', 'Attendance', '/family/attendance', 'calendar'),
    item('approvals', 'Approvals', '/family/approvals', 'check'),
    item('family-settings', 'Settings', '/family/settings', 'person'),
  ],
  school: [
    // All School Admin pages run on the live Go API and are exposed in both live and design builds.
    { ...home, label: 'Dashboard' },
    school,
    item('fees', 'Fees & Finance', '/admin/finance/fees', 'wallet'),
    lessons,
    item('library', 'Library', '/admin/library', 'library'),
    messages,
    curriculum,
    item('rosters', 'Rosters', '/admin/rosters', 'people'),
    item('timetable', 'Timetable', '/admin/timetable', 'calendar'),
    item('attendance-monitor', 'Attendance', '/admin/attendance', 'check'),
    item('qr-scanner', 'QR scanner', '/admin/scan', 'scan'),
    item('report-cards', 'Report cards', '/admin/report-cards', 'clipboard'),
    item('academics', 'Academic year', '/admin/academics', 'map'),
    item('ledger', 'Student ledger', '/admin/finance/ledger', 'wallet'),
    item('accounting', 'Accounting', '/admin/finance/accounting', 'chart'),
    item('chart-of-accounts', 'Chart of accounts', '/admin/finance/chart-of-accounts', 'clipboard'),
    item('journal-entries', 'Journal entries', '/admin/finance/journal-entries', 'doc'),
    pricing,
    item('admin-settings', 'Roles and audit', '/admin/settings', 'person'),
    item('subscription', 'Subscription & billing', '/admin/subscription', 'receipt'),
    item('admissions', 'Admissions', '/admin/admissions', 'clipboard'),
    item('school-growth', 'School growth', '/admin/growth', 'pulse'),
    // School Community merged into School Network (docs/school-network.md): the school's dashboard there.
    item('community', 'School Network', '/network/school', 'globe'),
    item('school-profile', 'School profile', '/admin/school-profile', 'building'),
  ],
  command: [
    // All Maple Command pages run on the live Go API and are exposed in both live and design builds.
    { ...home, label: 'Overview' },
    item('executive', 'Executive overview', '/command/overview', 'chart'),
    { ...item('trust', 'Trust and safety', '/command/trust', 'flag'), short: 'Trust' },
    item('trust-queue', 'Verification queue', '/command/trust-queue', 'check'),
    item('institutions', 'Schools', '/command/institutions', 'school'),
    item('revenue', 'Revenue', '/command/finance/revenue', 'chart'),
    item('payouts', 'Payouts', '/command/finance/payouts', 'wallet'),
    item('invoices', 'Invoices', '/command/finance/invoices', 'receipt'),
    item('tax', 'Tax and compliance', '/command/finance/tax', 'percent'),
    item('pf-subscriptions', 'Subscriptions', '/command/finance/subscriptions', 'sync'),
    item('pf-transactions', 'Payment transactions', '/command/finance/transactions', 'wallet'),
    item('pf-settlements', 'Settlements', '/command/finance/settlements', 'layers'),
    item('pf-receivables', 'Receivables', '/command/finance/receivables', 'database'),
    item('pf-recognition', 'Revenue recognition', '/command/finance/revenue-recognition', 'layers'),
    item('pf-contracts', 'Contracts', '/command/finance/contracts', 'doc'),
    item('pf-teacher-payables', 'Teacher payables', '/command/finance/teacher-payables', 'people'),
    item('pf-expenses', 'Corporate expenses', '/command/finance/expenses', 'wallet'),
    item('pf-payroll', 'Corporate payroll', '/command/finance/payroll', 'people'),
    item('pf-ledger', 'General ledger', '/command/finance/accounting', 'book'),
    item('pf-forecast', 'Forecasting', '/command/finance/forecast', 'chart'),
    item('pf-reports', 'Financial reports', '/command/finance/reports', 'doc'),
    item('pf-profitability', 'Profitability', '/command/finance/profitability', 'chart'),
    item('pf-integrations', 'Integrations', '/command/finance/integrations', 'link'),
    item('curricula', 'Curricula', '/command/curricula', 'map'),
    { ...item('alignment', 'Curriculum review', '/command/alignment', 'check'), short: 'Review' },
    library,
    item('ops', 'Operations', '/command/ops', 'live'),
    item('security', 'Security', '/command/security', 'alert'),
    item('audit-logs', 'Audit logs', '/command/security/audit-logs', 'clipboard'),
    item('data-requests', 'Data requests', '/command/security/data-requests', 'lock'),
    item('support', 'Support', '/command/security/support', 'help'),
    item('communications', 'Communications', '/command/communications', 'chat'),
    item('announcements', 'Announcements', '/command/communications/announcements', 'megaphone'),
    item('broadcasts', 'Broadcasts', '/command/communications/broadcasts', 'send'),
  ],
};

export function navFor(portal: Portal, mock = false): readonly NavItem[] {
  const shown = MENUS[portal].filter((i) => mock || !i.preview);
  return mock ? shown.map((i) => (i.designHref ? { ...i, href: i.designHref } : i)) : shown;
}

const MAX_TABS = 5;

/** The phone tab bar: up to five items, or four and a More tab. */
export function tabBar(items: readonly NavItem[]): { tabs: readonly NavItem[]; more: boolean } {
  // A menu can name its tabs (the learner's does); otherwise the first ones are the tabs.
  const named = items.filter((i) => i.tab !== undefined).sort((x, y) => (x.tab ?? 0) - (y.tab ?? 0));
  if (named.length) return { tabs: named, more: items.length > named.length };
  if (items.length <= MAX_TABS) return { tabs: items, more: false };
  return { tabs: items.slice(0, MAX_TABS - 1), more: true };
}

/** The menu item for the current path: Home only on "/", others by prefix. */
export function activeKey(items: readonly NavItem[], pathname: string): string | undefined {
  if (pathname === '/') return items.find((i) => i.href === '/')?.key;
  const under = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  return items.find((i) => i.href !== '/' && [i.href, ...(i.also ?? [])].some(under))?.key;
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

export function topBarSplit(items: readonly NavItem[], slots: number): { tabs: NavItem[]; more: NavItem[] } {
  const main = items.filter((i) => !i.group);
  const n = Math.max(1, Math.min(slots, main.length, TOP_BAR_MAX));
  return { tabs: main.slice(0, n), more: [...main.slice(n), ...items.filter((i) => i.group)] };
}

/** A menu without the items (and sections) the account's role may not open. */
export function onlyAllowed(items: readonly NavItem[], may: (href: string) => boolean): NavItem[] {
  return items.filter((i) => may(i.href)).map((i) => (i.children ? { ...i, children: i.children.filter((c) => may(c.href)) } : i));
}
