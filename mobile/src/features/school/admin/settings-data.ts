import type { Picture } from '@/components/picture';
import type { Tone } from '@/features/portal/tokens';
import type { IconName } from '@/lib/icons';

import type { AdminMe } from '../kit/AdminKit';

export type SchoolRoleName = 'Principal' | 'Deputy Head (DOS)' | 'Bursar' | 'Teacher' | 'Safeguarding Lead' | 'Accounts Assistant' | string;

export const SCHOOL_ROLE_TONE: Readonly<Record<string, Tone>> = {
  Principal: 'blue',
  'Deputy Head (DOS)': 'purple',
  Bursar: 'green',
  Teacher: 'orange',
  'Safeguarding Lead': 'red',
  'Accounts Assistant': 'blue',
};

export interface SchoolStaffRow {
  id?: number;
  n: number;
  name: string;
  email: string;
  role: SchoolRoleName;
  status: string;
  last: string;
  avatar: Picture | null;
}

export interface SchoolAuditRow {
  id?: number;
  n: number;
  when: string;
  user: string;
  action: string;
  detail: string;
  ip: string;
}

export interface SchoolPlanInfo {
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

export interface SchoolProfileInfo {
  schoolName: string;
  curriculumLabel: string;
  address: string;
  timeZone: string;
  languages: string;
  dataRetention: string;
  paymentMethod: string;
}

export interface SchoolSettingsSectionData {
  tabs: readonly string[];
  users: readonly SchoolStaffRow[];
  roles: readonly string[];
  activityUsers: readonly string[];
  permissionAreas: readonly string[];
  permissions: Readonly<Record<string, readonly (readonly [string, boolean])[]>>;
  permissionsByRole?: Readonly<Record<string, Readonly<Record<string, readonly (readonly [string, boolean])[]>>>>;
  plan: SchoolPlanInfo;
  profile?: SchoolProfileInfo;
  log: readonly SchoolAuditRow[];
  phoneMenu: readonly { title: string; body: string; icon: IconName; tone: Tone }[];
  activity: readonly { title: string; when: string; icon: IconName; tone: Tone }[];
  totalUsersOffset?: number;
  pendingOffset?: number;
}

export interface SchoolSettingsPageData {
  me: AdminMe;
  ROLE_TONE: Readonly<Record<string, Tone>>;
  settings: SchoolSettingsSectionData;
}

export interface SchoolSettingsLive {
  onAddUser: (input: { name: string; email: string; role: string }) => void;
  onUpdateUser: (id: number, patch: { role?: string; status?: string }) => void;
  onDeleteUser: (id: number) => void;
  onTogglePermission: (input: { role: string; area: string; label: string; allowed: boolean }) => void;
  onUpdateProfile: (patch: {
    school_name?: string;
    curriculum_label?: string;
    address?: string;
    time_zone?: string;
    languages?: string;
    data_retention?: string;
    payment_method?: string;
  }) => void;
}

export interface ApiSchoolSettingsResponse {
  institution_id: number;
  me: {
    name: string;
    role: string;
    avatar: string;
    initial: string;
    notifications: number;
  };
  roles: string[];
  permission_areas: string[];
  users: {
    id: number;
    n: number;
    name: string;
    email: string;
    role: string;
    status: string;
    last: string;
    avatar: string;
  }[];
  permissions: Record<string, Record<string, { label: string; allowed: boolean }[]>>;
  plan: SchoolPlanInfo;
  profile: {
    school_name: string;
    curriculum_label: string;
    address: string;
    time_zone: string;
    languages: string;
    data_retention: string;
    payment_method: string;
  };
  log: {
    id: number;
    n: number;
    when: string;
    user: string;
    action: string;
    detail: string;
    ip: string;
  }[];
  total_users_offset: number;
  pending_offset: number;
}

const DEFAULT_TABS = ['Users & Roles', 'Permissions', 'School Profile', 'System Settings', 'Audit Log'] as const;

const DEFAULT_PHONE_MENU: readonly { title: string; body: string; icon: IconName; tone: Tone }[] = [
  { title: 'Users & Roles', body: 'Manage staff, roles and permissions', icon: 'people', tone: 'blue' },
  { title: 'Subscription & Billing', body: 'View plan, billing and payment method', icon: 'wallet', tone: 'green' },
  { title: 'Audit Log', body: 'Track all user activities', icon: 'doc', tone: 'purple' },
  { title: 'School Profile', body: 'Update school details and preferences', icon: 'columns', tone: 'blue' },
  { title: 'Academic Settings', body: 'Years, terms, grades and grading', icon: 'cap', tone: 'green' },
  { title: 'Notification Settings', body: 'Email, SMS and WhatsApp preferences', icon: 'megaphone', tone: 'red' },
  { title: 'Integrations', body: 'Connect payment, accounting and more', icon: 'sync', tone: 'blue' },
];

function resolveAsset(path: string, apiUrl: string): Picture | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return { uri: path };
  const base = apiUrl.replace(/\/+$/, '');
  const clean = path.startsWith('/') ? path : `/${path}`;
  return { uri: `${base}${clean}` };
}

export function adaptSchoolSettings(api: ApiSchoolSettingsResponse, apiUrl: string): SchoolSettingsPageData {
  const byRole: Record<string, Record<string, (readonly [string, boolean])[]>> = {};
  for (const [role, areaMap] of Object.entries(api.permissions ?? {})) {
    byRole[role] = {};
    for (const [area, items] of Object.entries(areaMap ?? {})) {
      byRole[role][area] = (items ?? []).map((x) => [x.label, x.allowed] as const);
    }
  }
  const firstRole = api.roles[0] ?? 'Bursar';
  const defaultPerms = byRole[firstRole] ?? {};

  const activityUsers = Array.from(new Set(api.log.map((l) => l.user).filter(Boolean)));
  const activity = api.log.slice(0, 4).map((l, idx) => ({
    title: `${l.user} — ${l.action}`,
    when: l.when,
    icon: (idx % 2 === 0 ? 'doc' : 'people') as IconName,
    tone: (idx % 2 === 0 ? 'blue' : 'green') as Tone,
  }));

  return {
    me: {
      name: api.me.name,
      role: api.me.role || 'School Administrator',
      avatar: resolveAsset(api.me.avatar, apiUrl) ?? undefined,
      initial: api.me.initial || 'A',
      notifications: api.me.notifications,
    },
    ROLE_TONE: SCHOOL_ROLE_TONE,
    settings: {
      tabs: DEFAULT_TABS,
      users: api.users.map((u) => ({
        id: u.id,
        n: u.n,
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status,
        last: u.last,
        avatar: resolveAsset(u.avatar, apiUrl),
      })),
      roles: api.roles,
      activityUsers,
      permissionAreas: api.permission_areas,
      permissions: defaultPerms,
      permissionsByRole: byRole,
      plan: {
        ...api.plan,
        method: api.profile.payment_method || api.plan.method,
      },
      profile: {
        schoolName: api.profile.school_name,
        curriculumLabel: api.profile.curriculum_label,
        address: api.profile.address,
        timeZone: api.profile.time_zone,
        languages: api.profile.languages,
        dataRetention: api.profile.data_retention,
        paymentMethod: api.profile.payment_method,
      },
      log: api.log,
      phoneMenu: DEFAULT_PHONE_MENU,
      activity,
      totalUsersOffset: api.total_users_offset,
      pendingOffset: api.pending_offset,
    },
  };
}
