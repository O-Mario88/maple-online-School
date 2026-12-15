import type { Picture } from '@/components/picture';

import type { AdminMe } from '../kit/AdminKit';

export type RosterStatus = 'Ready' | 'Missing email' | 'Duplicate';

export interface RosterRow {
  id?: number;
  n: number;
  first: string;
  last: string;
  cls: string;
  dob: string;
  gender: string;
  phone: string;
  email: string;
  status: RosterStatus;
}

export interface RosterRecent {
  id?: number;
  name: string;
  when: string;
  status: string;
  detail: string;
}

export interface SchoolRosterSectionData {
  file: { name: string; size: string; rows: number };
  steps: readonly { title: string; body: string }[];
  fields: readonly string[];
  mapping: readonly (readonly [string, string])[];
  summary: { total: number; ready: number; review: number; duplicates: number; missing: number };
  templates: readonly string[];
  rows: readonly RosterRow[];
  recent: readonly RosterRecent[];
}

export interface SchoolRosterPageData {
  me: AdminMe;
  roster: SchoolRosterSectionData;
}

export interface SchoolRosterLive {
  onAddRow: (input: { audience: string; first: string; last: string; cls: string; dob: string; gender: string; phone: string; email: string }) => void;
  onFixRow: (id: number, patch: { email?: string; status?: RosterStatus; first?: string; last?: string; cls?: string }) => void;
  onRemoveRows: (ids: number[]) => void;
  onImportRows: (audience: string, ids: number[]) => void;
  onDispatchCodes: (channel: 'qr' | 'sms', count: number) => void;
}

export interface ApiSchoolRostersResponse {
  institution_id: number;
  me: {
    name: string;
    role: string;
    avatar: string;
    initial: string;
    notifications: number;
  };
  audience: string;
  file: { name: string; size: string; rows: number };
  mapping: string[][];
  summary: { total: number; ready: number; review: number; duplicates: number; missing: number };
  rows: {
    id: number;
    n: number;
    first: string;
    last: string;
    cls: string;
    dob: string;
    gender: string;
    phone: string;
    email: string;
    status: string;
  }[];
  recent: { id: number; name: string; when: string; status: string; detail: string }[];
}

export const ROSTER_STEPS: readonly { title: string; body: string }[] = [
  { title: 'Upload File', body: 'CSV or Excel' },
  { title: 'Map Columns', body: 'Match your columns' },
  { title: 'Review & Fix', body: 'Check for errors' },
  { title: 'Import', body: 'Add to your school' },
];

export const ROSTER_FIELDS: readonly string[] = [
  'First Name',
  'Last Name',
  'Date of Birth',
  'Gender',
  'Class / Grade',
  'Parent Phone',
  'Parent Email',
  'Admission No.',
  'Skip this column',
];

export const ROSTER_TEMPLATES: readonly string[] = [
  'Student Roster Template (CSV)',
  'Teacher Roster Template (CSV)',
  'Parent Roster Template (CSV)',
];

function resolveAsset(path: string, apiUrl: string): Picture | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return { uri: path };
  const base = apiUrl.replace(/\/+$/, '');
  const clean = path.startsWith('/') ? path : `/${path}`;
  return { uri: `${base}${clean}` };
}

function toStatus(raw: string): RosterStatus {
  if (raw === 'Missing email' || raw === 'Duplicate') return raw;
  return 'Ready';
}

export function adaptSchoolRosters(api: ApiSchoolRostersResponse, apiUrl: string): SchoolRosterPageData {
  return {
    me: {
      name: api.me.name,
      role: api.me.role || 'School Administrator',
      avatar: resolveAsset(api.me.avatar, apiUrl),
      initial: api.me.initial || 'A',
      notifications: api.me.notifications,
    },
    roster: {
      file: api.file,
      steps: ROSTER_STEPS,
      fields: ROSTER_FIELDS,
      mapping: (api.mapping ?? []).map((pair) => [pair[0] ?? '', pair[1] ?? 'Skip this column'] as const),
      summary: api.summary,
      templates: ROSTER_TEMPLATES,
      rows: (api.rows ?? []).map((r) => ({
        id: r.id,
        n: r.n,
        first: r.first,
        last: r.last,
        cls: r.cls,
        dob: r.dob,
        gender: r.gender,
        phone: r.phone,
        email: r.email,
        status: toStatus(r.status),
      })),
      recent: api.recent ?? [],
    },
  };
}

export function buildTemplateCsv(label: string): string {
  if (label.toLowerCase().includes('teacher')) {
    return 'First Name,Last Name,Department,Phone,Email\nSarah,Namukasa,Mathematics,+256 772 100 200,sarah@school.ac.ug\n';
  }
  if (label.toLowerCase().includes('parent')) {
    return 'First Name,Last Name,Student Name,Class,Phone,Email\nMary,Namukasa,Daniel Okello,P4A,+256 772 345 678,mary@example.com\n';
  }
  return 'First Name,Last Name,Class,Date of Birth,Gender,Parent Phone,Parent Email\nDaniel,Okello,P4A,2015-03-12,Male,+256 772 123 456,daniel.parent@example.com\n';
}

export function buildErrorRowsCsv(rows: readonly RosterRow[]): string {
  const header = 'Row,First Name,Last Name,Class,Parent Phone,Parent Email,Status';
  const bad = rows.filter((r) => r.status !== 'Ready');
  const lines = bad.map((r) => [r.n, r.first, r.last, r.cls, r.phone, r.email, r.status].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
  return [header, ...lines].join('\n') + '\n';
}
