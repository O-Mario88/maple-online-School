/**
 * School admin › Settings' data in the approved design's shape (SettingsViews): the page the Go API answers
 * (/api/v1/schools/{school}/settings/), its activity log and the school's subscription, mapped onto the sample's shape
 * in src/mock/school-admin.ts. Times are the school's own (its time zone in System Settings).
 */
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

type Page = components['schemas']['SchoolSettingsPage'];
type Person = Page['people'][number];
type Activity = components['schemas']['SchoolActivityPage'];
type Sub = components['schemas']['SchoolSubscriptionPage'];
type System = components['schemas']['SchoolSystemSettings'];

export type FacePhoto = number | { uri: string } | null;

export interface SettingsUser {
  n: number;
  name: string;
  email: string;
  role: string;
  status: string;
  last: string;
  avatar: FacePhoto;
  /** Real builds: the person, their position names (for the role filter) and their school memberships. */
  user?: number;
  roles?: readonly string[];
  positions?: readonly string[];
  memberships?: readonly { id: number; role: string; status: string }[];
}

export interface SettingsLogRow {
  n: number;
  when: string;
  user: string;
  action: string;
  detail: string;
  ip: string;
  /** Real builds: when it happened and the kind, for Recent Activity. */
  at?: string;
  kind?: string;
}

export interface SettingsPlan {
  name: string;
  until: string;
  price: string;
  students: number;
  limit: number;
  features: readonly string[];
  next: string;
  amount: string;
  method: string;
}

export interface SettingsActivity {
  title: string;
  when: string;
  icon: IconName;
  tone: Tone;
}

export type PermissionRows = Readonly<Record<string, readonly (readonly [string, boolean])[]>>;

/** What the page draws: the sample in the design build, the school's settings from the Go API in real builds. */
export interface SettingsDesign {
  tabs: readonly string[];
  users: readonly SettingsUser[];
  roles: readonly string[];
  activityUsers: readonly string[];
  permissionAreas: readonly string[];
  permissions: PermissionRows;
  plan: SettingsPlan;
  log: readonly SettingsLogRow[];
  phoneMenu: readonly { title: string; body: string; icon: IconName; tone: Tone }[];
  activity: readonly SettingsActivity[];
}

/** The page's tabs and the phone's sections, as the design names them. */
export const SETTINGS_TABS = ['Users & Roles', 'Permissions', 'Subscription & Billing', 'Audit Log', 'School Profile', 'System Settings'] as const;
export const SETTINGS_MENU: SettingsDesign['phoneMenu'] = [
  { title: 'Users & Roles', body: 'Manage staff, roles and permissions', icon: 'people', tone: 'blue' },
  { title: 'Subscription & Billing', body: 'View plan, billing and payment method', icon: 'wallet', tone: 'green' },
  { title: 'Audit Log', body: 'Track all user activities', icon: 'doc', tone: 'purple' },
  { title: 'School Profile', body: 'Update school details and preferences', icon: 'columns', tone: 'blue' },
  { title: 'Academic Settings', body: 'Years, terms, grades and grading', icon: 'cap', tone: 'green' },
  { title: 'Notification Settings', body: 'Email, SMS and WhatsApp preferences', icon: 'megaphone', tone: 'red' },
  { title: 'Integrations', body: 'Connect payment, accounting and more', icon: 'sync', tone: 'blue' },
];

/** The design's colour for each of Maple's positions (its sample names some of them differently). */
export const POSITION_TONE: Readonly<Record<string, Tone>> = {
  Principal: 'blue',
  'Deputy Head': 'red',
  'Director of Studies': 'red',
  'Deputy Head (DOS)': 'red',
  'Examinations Officer': 'red',
  'ICT Administrator': 'grey',
  'Class Teacher': 'blue',
  'Subject Teacher': 'blue',
  Librarian: 'grey',
  Counsellor: 'red',
  Registrar: 'grey',
  Director: 'purple',
  Bursar: 'purple',
  'Assistant Bursar': 'red',
  'Accounts Assistant': 'red',
};

/** A colour for every role label on the page: a person with several positions takes their first one's. */
export function roleTones(users: readonly Pick<SettingsUser, 'role'>[]): Readonly<Record<string, Tone>> {
  const tones: Record<string, Tone> = { ...POSITION_TONE };
  for (const { role } of users) tones[role] ??= POSITION_TONE[role.split(', ')[0]] ?? 'grey';
  return tones;
}

/** The activity filter's choices and the log's kinds. */
export const ACTIVITY_KINDS: Readonly<Record<string, string>> = { Records: 'records', Payments: 'payments', Logins: 'logins' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const OFFSETS: Readonly<Record<string, number>> = { 'Africa/Kigali': 2 };
export const USERS_PER_PAGE = 10;

/** The school's offset from UTC in hours. */
export const offsetOf = (system: System): number => OFFSETS[system.time_zone] ?? 3;

/** The wall clock at the school, read with getUTC*. */
const local = (iso: string, offset: number): Date => new Date(new Date(iso).getTime() + offset * 3600_000);
const sameDay = (a: Date, b: Date) => a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate();
const clock = (d: Date, pad: boolean) => {
  const h = d.getUTCHours() % 12 || 12;
  return `${pad ? String(h).padStart(2, '0') : h}:${String(d.getUTCMinutes()).padStart(2, '0')} ${d.getUTCHours() < 12 ? 'AM' : 'PM'}`;
};
const date = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;

/** "Today, 9:15 AM" for today, "Oct 15, 2026" before. */
export function lastLabel(iso: string, now: Date, offset: number): string {
  const d = local(iso, offset);
  return sameDay(d, local(now.toISOString(), offset)) ? `Today, ${clock(d, false)}` : date(d);
}

/** "Dec 10, 2026" from YYYY-MM-DD. */
const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
const ugx = (n: number) => `UGX ${n.toLocaleString('en-US')}`;

/** A person's role as the design writes it: one position's name, or a deputy who is also Director of Studies. */
function roleOf(positions: readonly string[], names: Readonly<Record<string, string>>): string {
  if (positions.includes('deputy') && positions.includes('dos')) return 'Deputy Head (DOS)';
  return positions.map((p) => names[p] ?? p).join(', ');
}

const STATUS: Readonly<Record<string, string>> = { active: 'Active', pending: 'Pending', suspended: 'Suspended' };

/** The people, newest sign-in or invitation first, numbered as the table numbers them. */
export function peopleFromApi(p: Page, base: string, now: Date): SettingsUser[] {
  const offset = offsetOf(p.system);
  const names = Object.fromEntries(p.positions.map((x) => [x.key, x.name]));
  // Last active: a sign-in, or for someone invited the invitation; people who never signed in come last.
  const seenAt = (x: Person) => x.last_login ?? (x.status === 'pending' ? x.since : null);
  const latest = (x: Person) => Date.parse(seenAt(x) ?? '') || 0;
  return [...p.people]
    .sort((a, b) => latest(b) - latest(a) || a.name.localeCompare(b.name))
    .map((x, i) => {
      const role = roleOf(x.positions, names);
      const seen = seenAt(x);
      return {
        n: i + 1,
        user: x.user,
        name: x.name,
        email: x.email,
        role,
        roles: [...x.positions.map((k) => names[k] ?? k), ...(x.positions.length > 1 ? [role] : [])],
        positions: x.positions,
        memberships: x.memberships,
        status: STATUS[x.status] ?? x.status,
        last: seen ? lastLabel(seen, now, offset) : 'Never signed in',
        avatar: x.photo_url ? { uri: /^https?:\/\//.test(x.photo_url) ? x.photo_url : `${base.replace(/\/+$/, '')}${x.photo_url}` } : null,
      };
    });
}

/** Why a switch can't be changed, or what's still to come, shown under it. */
export interface SwitchNote {
  note: string;
  /** The switch can't be changed. */
  fixed: boolean;
}

/** A position's switches by area, with a note for each one that can't change or doesn't act yet. */
export function permissionsFor(p: Page, position: string): { areas: PermissionRows; notes: Readonly<Record<string, SwitchNote>> } {
  const states = p.switches[position] ?? {};
  const name = p.positions.find((x) => x.key === position)?.name ?? position;
  const areas: Record<string, (readonly [string, boolean])[]> = {};
  const notes: Record<string, SwitchNote> = {};
  for (const perm of p.permissions) {
    const st = states[perm.key] ?? { on: false, locked: '', kept: false };
    areas[perm.area] = [...(areas[perm.area] ?? []), [perm.label, st.on] as const];
    if (st.locked) notes[perm.label] = { note: st.locked, fixed: true };
    else if (st.kept) notes[perm.label] = { note: `The ${name} always keeps this.`, fixed: true };
    else if (perm.pending) notes[perm.label] = { note: perm.pending, fixed: false };
  }
  return { areas, notes };
}

/** The plan card: the school's plan version, its learners and the next payment. */
export function planFromApi(s: Sub): SettingsPlan | null {
  const c = s.contract;
  const v = c ? s.plans.find((x) => x.plan_id === c.plan_id && x.version === c.version) : undefined;
  if (!v) return null;
  const used = s.learners.licensed;
  return {
    name: v.name,
    until: `Renews ${longDate(s.renewal)}`,
    price: `${ugx(v.price_ugx)} / term`,
    students: used,
    limit: v.learners,
    features: [`Up to ${v.learners.toLocaleString('en-US')} learners (${used.toLocaleString('en-US')} used)`, ...v.highlights],
    next: longDate(s.upcoming.due),
    amount: ugx(s.upcoming.amount_ugx),
    method: s.billing.method,
  };
}

/** The log, newest first, as "Oct 18, 09:15 AM" in the school's time. */
export function logFromApi(a: Activity, offset: number): SettingsLogRow[] {
  return a.results.map((x, i) => {
    const d = local(x.at, offset);
    return { n: i + 1, when: `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${clock(d, true)}`, user: x.user, action: x.action, detail: x.detail || '—', ip: x.ip || '—', at: x.at, kind: x.kind };
  });
}

const KIND_ICON: Readonly<Record<string, { icon: IconName; tone: Tone }>> = {
  records: { icon: 'people', tone: 'blue' },
  payments: { icon: 'doc', tone: 'green' },
  logins: { icon: 'check', tone: 'purple' },
  settings: { icon: 'settings', tone: 'purple' },
};
const RECENT = 3;

/** The phone's Recent Activity: the newest entries. */
export function recentFromLog(log: readonly SettingsLogRow[], now: Date, offset = 3): SettingsActivity[] {
  return log.slice(0, RECENT).map((x) => {
    const d = x.at ? local(x.at, offset) : null;
    const when = !d ? x.when : sameDay(d, local(now.toISOString(), offset)) ? `Today, ${clock(d, false)}` : `${date(d)}, ${clock(d, false)}`;
    return { title: `${x.user} · ${x.action}`, when, ...(KIND_ICON[x.kind ?? ''] ?? KIND_ICON.records) };
  });
}

/** The System Settings rows. */
export function systemRows(s: System): [string, string][] {
  return [
    ['Time zone', s.time_zone_label],
    ['Languages', s.languages.length ? s.languages.join(', ') : 'None listed'],
    ['Data retention', `${s.retention_years} years`],
  ];
}

/** The months the log's date filter offers, newest first: "Dec 1, 2026 – Dec 31, 2026" with its YYYY-MM-DD bounds. */
export function monthRanges(now: Date, offset: number, count = 12): { label: string; from: string; to: string }[] {
  const today = local(now.toISOString(), offset);
  return Array.from({ length: count }, (_, i) => {
    const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    return { label: `${date(first)} – ${date(last)}`, from: iso(first), to: iso(last) };
  });
}
