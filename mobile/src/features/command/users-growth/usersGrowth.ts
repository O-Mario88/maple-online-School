/**
 * Users & Growth › User Management: what the page says about the API's answer (words, dates in Kampala time, shares),
 * and the design build's own directory over its eight people.
 */
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

type Schemas = components['schemas'];
export type Summary = Schemas['CommandUserSummary'];
export type Figure = Schemas['CommandGrowthFigure'];
export type UserPage = Schemas['CommandUserPage'];
export type UserRow = Schemas['CommandUserRow'];
export type Person = Schemas['CommandUser'] & { photo?: number };
export type UserEvent = Schemas['CommandUserEvent'];
export type Action = Schemas['CommandUserAction'];
export type Role = UserRow['role'];
export type Status = UserRow['status'];
export type Plan = UserRow['plan'];
export type SortKey = 'recent' | 'name' | 'role' | 'context' | 'status' | 'country' | 'plan' | 'joined';
export type Days = '7d' | '30d' | '90d';
/** A page's period; only Engagement offers the school term. */
export type Period = Days | 'term';
type Sample = MockData['commandCenter']['usersGrowth'];

/** What the directory is narrowed to; an empty string is "all". */
export interface Query {
  q: string;
  role: Role | '';
  context: 'school' | 'independent' | '';
  status: Status | '';
  country: string;
  plan: Plan | '';
  joined: '7d' | '30d' | '90d' | '365d' | '';
  sort: SortKey;
  dir: 'asc' | 'desc';
  page: number;
}

export const START_QUERY: Query = { q: '', role: '', context: '', status: '', country: '', plan: '', joined: '', sort: 'recent', dir: 'desc', page: 1 };

/** Rows to a page: eight on a computer, five on a phone or tablet. */
export const DESK_ROWS = 8;
export const PHONE_ROWS = 5;

export const WINDOWS: readonly { key: Days; label: string; words: string }[] = [
  { key: '7d', label: 'Last 7 days', words: '7 days' },
  { key: '30d', label: 'Last 30 days', words: '30 days' },
  { key: '90d', label: 'Last 90 days', words: '90 days' },
];

export const TERM = { key: 'term', label: 'This term', words: 'this term' } as const;
export const periodLabel = (p: Period) => (p === TERM.key ? TERM : WINDOWS.find((w) => w.key === p)!).label;

export const ROLE_NAMES: Readonly<Record<Role, string>> = { student: 'Student', teacher: 'Teacher', parent: 'Guardian', institution: 'Admin', admin: 'Maple admin' };
export const STATUS_NAMES: Readonly<Record<Status, string>> = { active: 'Active', pending: 'Pending', flagged: 'Flagged', suspended: 'Suspended', deactivated: 'Deactivated' };
const PLAN_NAMES: Readonly<Record<Plan, string>> = { trial: 'Free Trial', free: 'Free', premium: 'Premium', school: 'School plan' };

export interface Option {
  value: string;
  label: string;
}
type FilterKey = 'role' | 'context' | 'status' | 'country' | 'plan' | 'joined';
export interface Filter {
  key: FilterKey;
  label: string;
  options: readonly Option[];
}

const optionsOf = (names: Readonly<Record<string, string>>): Option[] => Object.entries(names).map(([value, label]) => ({ value, label }));

/** The directory's six filters; the countries are those anyone has signed up from. */
export function filtersOf(countries: readonly string[]): Filter[] {
  return [
    { key: 'role', label: 'Role', options: optionsOf({ ...ROLE_NAMES, institution: 'School admin' }) },
    { key: 'context', label: 'Context', options: optionsOf({ school: 'In a school', independent: 'Independent' }) },
    { key: 'status', label: 'Status', options: optionsOf({ ...STATUS_NAMES, pending: 'Pending verification' }) },
    { key: 'country', label: 'Country', options: countries.map((c) => ({ value: c, label: countryName(c) })) },
    { key: 'plan', label: 'Plan', options: optionsOf(PLAN_NAMES) },
    { key: 'joined', label: 'Joined', options: optionsOf({ '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days', '365d': 'Last 12 months' }) },
  ];
}

const COUNTRIES: Readonly<Record<string, string>> = {
  UG: 'Uganda', KE: 'Kenya', TZ: 'Tanzania', RW: 'Rwanda', BI: 'Burundi', SS: 'South Sudan', CD: 'DR Congo', ET: 'Ethiopia', NG: 'Nigeria',
  GH: 'Ghana', ZA: 'South Africa', ZM: 'Zambia', MW: 'Malawi', ZW: 'Zimbabwe', GB: 'United Kingdom', US: 'United States',
};
export const countryName = (code: string) => (code ? (COUNTRIES[code] ?? code) : 'Not given');

export const planName = (r: Pick<UserRow, 'plan' | 'plan_name'>) => r.plan_name || PLAN_NAMES[r.plan];
export const num = (n: number) => n.toLocaleString('en-US');
export const pct = (n: number) => `${n}%`;
/** "40.0%", as the reference writes the shares of the funnel; a whole 100 stays whole. */
export const share = (n: number) => (n === 100 ? '100%' : `${n.toFixed(1)}%`);

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Kampala is three hours ahead of UTC all year. */
const EAT_MS = 3 * 3_600_000;
const two = (n: number) => String(n).padStart(2, '0');

/** "2025-01-09" as "Jan 09, 2025". */
export function dayYear(day: string): string {
  const [y, m, d] = day.split('-');
  return `${MONTHS[Number(m) - 1]} ${d}, ${y}`;
}

function kampala(at: string) {
  const t = new Date(new Date(at).getTime() + EAT_MS);
  const h = t.getUTCHours();
  return { month: MONTHS[t.getUTCMonth()], day: t.getUTCDate(), year: t.getUTCFullYear(), hour24: h, minute: two(t.getUTCMinutes()), time: `${h % 12 || 12}:${two(t.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}` };
}
export const stamp = (at: string) => {
  const t = kampala(at);
  return `${t.month} ${t.day}, ${t.year}, ${t.time} EAT`;
};
export const trailStamp = (at: string) => {
  const t = kampala(at);
  return `${t.month} ${t.day}, ${t.time}`;
};
export const clock = (at: string) => {
  const t = kampala(at);
  return `${two(t.hour24)}:${t.minute} EAT`;
};

/** A figure's change from the window before, or null when there was nothing to compare with. */
export function changeText(f: Figure, unit: '%' | ' pp'): { text: string; up: boolean } | null {
  if (f.change === null) return null;
  const up = f.change >= 0;
  return { text: `${up ? '+' : '−'}${Math.abs(f.change)}${unit}`, up };
}

const SPLIT: readonly { role: string; label: string }[] = [
  { role: 'student', label: 'Students' },
  { role: 'teacher', label: 'Teachers' },
  { role: 'admin', label: 'Admins' },
  { role: 'parent', label: 'Guardians' },
];
export function roleSplit(s: Pick<Summary, 'registered' | 'roles'>): { label: string; count: string; share: string }[] {
  return SPLIT.map(({ role, label }) => {
    const count = s.roles.find((r) => r.role === role)?.count ?? 0;
    return { label, count: num(count), share: `${((count / Math.max(1, s.registered)) * 100).toFixed(1)}%` };
  });
}

/** Who reached a stage of the funnel, by the role they came for, most first. */
export const stageRoles = (stage: Summary['funnel'][number]) =>
  [...stage.roles].sort((a, b) => b.count - a.count).map((r) => ({ label: r.role in ROLE_NAMES ? FUNNEL_ROLES[r.role] : 'Not chosen yet', count: num(r.count) }));
const FUNNEL_ROLES: Readonly<Record<string, string>> = { student: 'Students', teacher: 'Teachers', parent: 'Guardians', institution: 'School admins', admin: 'Maple admins' };

export const STAGES: Readonly<Record<Summary['funnel'][number]['key'], { label: string; means: string }>> = {
  visited: { label: 'Visited', means: 'Opened the sign-up page' },
  started: { label: 'Started', means: 'Began filling in the form' },
  completed: { label: 'Completed', means: 'Finished their account' },
  activated: { label: 'Activated', means: 'Learned or taught for the first time' },
};
export const STOPS: Readonly<Record<string, { label: string; short?: string; icon: IconName }>> = {
  email_verification: { label: 'Email verification', icon: 'mail' },
  class_choice: { label: 'Class choice', icon: 'cap' },
  claim_code: { label: 'Claim code', short: 'School code', icon: 'ticket' },
  guardian_consent: { label: 'Guardian consent', icon: 'people' },
};
export const CHANNELS: Readonly<Record<string, { label: string; icon: IconName }>> = {
  direct: { label: 'Direct', icon: 'globe' },
  school_link: { label: 'School link', icon: 'megaphone' },
  referral_code: { label: 'Referral code', icon: 'link' },
  search: { label: 'Search', icon: 'search' },
  other: { label: 'Other', icon: 'shareNodes' },
};

/** A school as a phone's row has room for it. */
export function shortSchool(name: string): string {
  if (!name) return 'No school';
  return name.replace(/ Secondary School$/, '').replace(/(International|Academy|College) School$/, '$1');
}

/** "9–12": the rows a page holds. */
export function directoryRange(p: Pick<UserPage, 'page' | 'total' | 'pages'>, size: number): string {
  if (p.total === 0) return '0';
  return `${num((p.page - 1) * size + 1)}–${num(Math.min(p.total, p.page * size))}`;
}

export const devicesText = (devices: readonly string[]) => (devices.length ? `${devices.length} (${devices.join(' • ')})` : 'None signed in');

const SIGNED_IN = /^Signed in/;
export const latestChange = (p: Pick<Person, 'events'>) => (p.events.find((e) => !SIGNED_IN.test(e.action)) ?? p.events[0])?.action ?? 'Nothing yet';

/** What each thing an admin can do is called, and what it does. */
export const actionNames: Readonly<Record<Action, { label: string; does: string; done: string }>> = {
  suspend: { label: 'Suspend account', does: 'They are signed out everywhere at once and can’t sign in until you reactivate them.', done: 'Account suspended.' },
  reactivate: { label: 'Reactivate account', does: 'They can sign in again.', done: 'Account reactivated.' },
  'reset-password': { label: 'Reset password', does: 'Their password and badge PIN stop working, they are signed out, and Maple emails them a link to choose a new password.', done: 'Password reset. The link has been emailed.' },
  'sign-out': { label: 'Sign out all devices', does: 'Every device they are signed in on is signed out. Their password stays.', done: 'Signed out everywhere.' },
  'resend-verification': { label: 'Resend verification email', does: 'Maple emails the link that confirms their address again.', done: 'Verification email sent.' },
  'verify-email': { label: 'Verify email by hand', does: 'Their address counts as confirmed. Do this only when you have checked it is theirs.', done: 'Email verified.' },
  'verify-founder': { label: 'Verify as a school founder', does: 'They can create their school, and the schools they lead can invite staff. Do this only when you have checked the school is real.', done: 'Founder verified.' },
  flag: { label: 'Flag for review', does: 'The account joins the accounts to review. They can still sign in.', done: 'Flagged for review.' },
  review: { label: 'Finish review', does: 'The flag is cleared, with what you found.', done: 'Review finished.' },
  'make-admin': { label: 'Ask to make a Maple admin', does: 'Another Maple admin has to approve before it takes effect.', done: 'Asked. Another admin has to approve it.' },
  'remove-admin': { label: 'Ask to remove admin access', does: 'Another Maple admin has to approve before it takes effect.', done: 'Asked. Another admin has to approve it.' },
  'approve-role': { label: 'Approve the admin change', does: 'The change another admin asked for takes effect now.', done: 'Admin change approved.' },
  'decline-role': { label: 'Decline the admin change', does: 'Their access stays as it is.', done: 'Admin change declined.' },
};

export const MIN_REASON = 5;
export const MAX_REASON = 200;

/** Whether a tick, page or filter still leaves the page as it opened. */
export const isFiltered = (q: Query) => (['q', 'role', 'context', 'status', 'country', 'plan', 'joined'] as const).some((k) => q[k] !== '');

const SORTS: Readonly<Record<SortKey, (r: UserRow) => string | number>> = {
  recent: () => 0,
  name: (r) => r.name,
  role: (r) => r.role,
  context: (r) => r.school,
  status: (r) => r.status,
  country: (r) => r.country,
  plan: (r) => r.plan,
  joined: (r) => r.joined,
};
const DAY_MS = 86_400_000;

function matches(r: UserRow, q: Query, today: string): boolean {
  const text = q.q.trim().toLowerCase();
  const age = (new Date(today).getTime() - new Date(r.joined).getTime()) / DAY_MS;
  return (
    (!text || [r.name, r.email, r.ref, r.school].some((v) => v.toLowerCase().includes(text))) &&
    (!q.role || r.role === q.role) &&
    (!q.context || (q.context === 'school') === (r.school !== '')) &&
    (!q.status || r.status === q.status) &&
    (!q.country || r.country === q.country) &&
    (!q.plan || r.plan === q.plan) &&
    (!q.joined || age <= Number.parseInt(q.joined, 10))
  );
}

/** A page of the design build's people. As it opens it stands for everyone registered, like the reference. */
export function samplePage(g: Sample, q: Query, size: number): UserPage {
  const found = g.page.results.filter((r) => matches(r, q, g.today));
  const by = SORTS[q.sort];
  const sorted = q.sort === 'recent' ? found : [...found].sort((a, b) => (by(a) < by(b) ? -1 : by(a) > by(b) ? 1 : 0) * (q.dir === 'desc' ? -1 : 1));
  const total = isFiltered(q) ? sorted.length : g.page.total;
  return { ...g.page, results: sorted.slice(0, size), total, page: q.page, pages: Math.max(1, Math.ceil(total / size)) };
}

/** Someone in the design build: Grace as the reference shows her, the others with only what their row says. */
export function samplePerson(g: Sample, id: number): Person | null {
  if (id === g.person.id) return g.person;
  const row = g.page.results.find((r) => r.id === id);
  if (!row) return null;
  const { photo: _, ...rest } = g.person;
  const pending = row.status === 'pending';
  return {
    ...rest,
    ...row,
    phone: '',
    mfa: false,
    teacher_checked: row.role === 'teacher',
    guardian_status: pending ? 'pending' : 'not_required',
    last_sign_in: null,
    devices: [],
    flag_reason: row.status === 'flagged' ? 'Several accounts opened from one phone' : '',
    schools: g.person.schools.map((s) => ({ ...s, name: row.school, role: row.role, town: g.schools.find((x) => x.name === row.school)?.town ?? '' })),
    billing: { ...g.person.billing, plan: row.plan, name: row.plan_name, billing: row.plan === 'school' ? 'Monthly' : '' },
    events: [],
    actions: ['suspend', 'reset-password', row.status === 'flagged' ? 'review' : 'flag'],
  };
}
