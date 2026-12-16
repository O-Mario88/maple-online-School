/**
 * School admin › Library in real builds: the library API's answers in the shapes the approved design draws (the six
 * counts, the phone's menu, folders, resource cards, Maple's public resources, storage), and the design's filters as
 * the API's query.
 */
import type { IconName } from '@/lib/icons';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import type { LibraryRequest, Resource, ResourceKind } from '@/mock/school-admin';

export type ApiResource = components['schemas']['SchoolLibraryResource'];
export type ApiPublicResource = components['schemas']['SchoolLibraryPublicResource'];
export type ApiFolder = components['schemas']['SchoolLibraryFolder'];
export type ApiCounts = components['schemas']['SchoolLibraryPage']['counts'];
export type ApiKind = components['schemas']['SchoolLibraryKind'];
export type ApiNetworkResource = components['schemas']['SchoolLibraryNetworkResource'];
export type ApiRequest = components['schemas']['SchoolLibraryRequest'];
export interface Named {
  id: number;
  name: string;
}

export const KIND_LABEL: Readonly<Record<ApiKind, ResourceKind>> = {
  textbook: 'Textbook',
  past_paper: 'Past Paper',
  lesson_plan: 'Lesson Plan',
  scheme_of_work: 'Scheme of Work',
  video: 'Video',
  question_bank: 'Question Bank',
};

export const LEVEL_LABEL: Readonly<Record<string, string>> = { primary: 'Primary', lower_secondary: 'Lower Secondary', upper_secondary: 'Upper Secondary' };

const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;
const number = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

/** A file's size as the design writes it: 2 KB, 4.2 MB, 3.4 GB. */
export function formatSize(bytes: number): string {
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${Math.round(bytes / KB)} KB`;
}

const STATS: readonly { key: keyof ApiCounts; label: string; icon: IconName; tone: Tone }[] = [
  { key: 'total', label: 'Total Resources', icon: 'book', tone: 'blue' },
  { key: 'textbook', label: 'Textbooks', icon: 'book', tone: 'purple' },
  { key: 'past_paper', label: 'Past Papers', icon: 'doc', tone: 'green' },
  { key: 'lesson_plan', label: 'Lesson Plans', icon: 'clipboard', tone: 'orange' },
  { key: 'scheme_of_work', label: 'Schemes of Work', icon: 'calendar', tone: 'red' },
  { key: 'department', label: 'Department Resources', icon: 'folder', tone: 'blue' },
];

/** The desk's six counts. */
export function statsFromCounts(c: ApiCounts) {
  return STATS.map((s) => ({ value: number(c[s.key]), label: s.label, icon: s.icon, tone: s.tone }));
}

const MENU: readonly { key: keyof ApiCounts; title: string; icon: IconName; tone: Tone }[] = [
  { key: 'textbook', title: 'Textbooks', icon: 'book', tone: 'purple' },
  { key: 'past_paper', title: 'Past Papers', icon: 'doc', tone: 'blue' },
  { key: 'lesson_plan', title: 'Lesson Plans', icon: 'clipboard', tone: 'green' },
  { key: 'scheme_of_work', title: 'Schemes of Work', icon: 'calendar', tone: 'blue' },
  { key: 'department', title: 'Department Resources', icon: 'folder', tone: 'orange' },
  { key: 'multimedia', title: 'Multimedia', icon: 'play', tone: 'red' },
  { key: 'uploads', title: 'My Uploads', icon: 'upload', tone: 'blue' },
  { key: 'shared_with_teachers', title: 'Shared with Teachers', icon: 'people', tone: 'blue' },
];

/** The phone's resource groups. */
export function phoneMenuFromCounts(c: ApiCounts) {
  return MENU.map((m) => ({ title: m.title, count: plural(c[m.key], 'resource', 'resources'), icon: m.icon, tone: m.tone }));
}

export function foldersFromApi(folders: readonly ApiFolder[]) {
  return folders.map((f) => ({ id: f.id, name: f.name, count: plural(f.folders, 'folder', 'folders'), tone: f.tone as Tone }));
}

const cover = (path: string | null | undefined, base: string) => (path ? { uri: base.replace(/\/+$/, '') + path } : undefined);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 24 * 60 * 60 * 1000;

/** When a resource was added, as the phone list says it: Today, Yesterday or its date (18 Oct 2026). */
export function addedLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / DAY_MS);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

export function resourceFromApi(r: ApiResource, base: string): Resource {
  return { id: r.id, title: r.title, format: r.format, size: formatSize(r.size_bytes), kind: KIND_LABEL[r.kind], cover: cover(r.cover_url, base), added: addedLabel(r.added_at) };
}

/** One of Maple's public resources as a card, and the class it is recommended to (the first, by name). */
export function publicFromApi(p: ApiPublicResource, base: string, classes: readonly Named[]): { resource: Resource; recommendedTo?: string } {
  const size = p.size_bytes == null ? p.format : formatSize(p.size_bytes);
  const kind = p.kind ? KIND_LABEL[p.kind] : 'Textbook';
  const to = classes.find((c) => p.recommended_to.includes(c.id));
  return { resource: { id: p.id, title: p.title, format: p.format, size, kind, cover: cover(p.cover_url, base), owner: 'Maple Public Library' }, recommendedTo: to?.name };
}

/** Another school's resource as a card, with the school that holds it. */
export function networkFromApi(n: ApiNetworkResource, base: string): Resource {
  return { id: n.id, title: n.title, format: n.format, size: formatSize(n.size_bytes), kind: KIND_LABEL[n.kind], cover: cover(n.cover_url, base), owner: n.school.name };
}

const STATUS: Readonly<Record<ApiRequest['status'], LibraryRequest['status']>> = { approved: 'Approved', declined: 'Declined' };

/** A day as the design's requests write it: Oct 21, 2026. */
function dayLabel(iso: string): string {
  const at = new Date(iso);
  return `${MONTHS[at.getMonth()]} ${at.getDate()}, ${at.getFullYear()}`;
}

/** A message's time as the design writes it: Oct 21, 2:40 PM. */
function momentLabel(iso: string): string {
  const at = new Date(iso);
  const hour = at.getHours() % 12 || 12;
  return `${MONTHS[at.getMonth()]} ${at.getDate()}, ${hour}:${String(at.getMinutes()).padStart(2, '0')} ${at.getHours() < 12 ? 'AM' : 'PM'}`;
}

/** A request the school made or received, with its conversation; Maple's turns are the Maple admin's. */
export function requestFromApi(q: ApiRequest): LibraryRequest {
  const kind = KIND_LABEL[q.resource.kind as ApiKind] ?? 'Textbook';
  return {
    id: String(q.id),
    direction: q.direction,
    resource: q.resource.title,
    kind,
    school: q.school.name,
    status: STATUS[q.status],
    when: dayLabel(q.requested_at),
    thread: q.thread.map((m) => ({ from: m.from.maple ? 'Maple Admin' : m.from.name, text: m.text, when: momentLabel(m.sent_at) })),
  };
}

export function storageFromApi(s: { used_bytes: number; allowance_gb: number }) {
  const percent = s.allowance_gb > 0 ? Math.min(100, Math.round((s.used_bytes / (s.allowance_gb * GB)) * 100)) : 100;
  return { used: formatSize(s.used_bytes), total: `${s.allowance_gb} GB`, percent };
}

/** The design's filter choices. */
export const TYPE_CHOICES: Readonly<Record<string, ApiKind>> = { Textbooks: 'textbook', 'Past Papers': 'past_paper', 'Lesson Plans': 'lesson_plan', Videos: 'video' };
const GRADE_CHOICES: Readonly<Record<string, string>> = { Primary: 'primary', 'Lower Secondary': 'lower_secondary', 'Upper Secondary': 'upper_secondary' };
const SORT_CHOICES: Readonly<Record<string, 'az' | 'used'>> = { 'Sort: A–Z': 'az', 'Sort: Most used': 'used' };

export interface Choices {
  type: string;
  subject: string;
  grade: string;
  dept: string;
  sort: string;
  search: string;
}

export interface LibraryQuery {
  kind?: ApiKind;
  subject?: number;
  level?: string;
  department?: number;
  folder?: number;
  sort?: 'az' | 'used';
  q?: string;
}

/** The chosen filters as the API's query, leaving out the "All …" choices. */
export function queryFromChoices(c: Choices, subjects: readonly Named[], departments: readonly Named[]): LibraryQuery {
  const out: LibraryQuery = {};
  const kind = TYPE_CHOICES[c.type];
  if (kind) out.kind = kind;
  const subject = subjects.find((s) => s.name === c.subject);
  if (subject) out.subject = subject.id;
  const level = GRADE_CHOICES[c.grade];
  if (level) out.level = level;
  const dept = departments.find((d) => d.name === c.dept);
  if (dept) out.department = dept.id;
  const sort = SORT_CHOICES[c.sort];
  if (sort) out.sort = sort;
  const q = c.search.trim();
  if (q) out.q = q;
  return out;
}

/** The Shared With card's ways to share, as the design lists them; departments by name when the school has them. */
export function sharingRows(departments: readonly Named[]) {
  const depts = departments.length ? departments.slice(0, 3).map((d) => d.name).join(', ') + (departments.length > 3 ? '...' : '') : 'Your departments’ folders';
  return [
    { title: 'All Teachers', body: 'Share with all teachers', icon: 'people' as IconName, tone: 'blue' as Tone },
    { title: 'By Department', body: depts, icon: 'folder' as IconName, tone: 'orange' as Tone },
    { title: 'Specific Teachers', body: 'Select individual teachers', icon: 'person' as IconName, tone: 'green' as Tone },
    { title: 'Students (Read Only)', body: 'Share with specific classes', icon: 'people' as IconName, tone: 'blue' as Tone },
    { title: 'Parents (Read Only)', body: 'Share learning resources', icon: 'people' as IconName, tone: 'purple' as Tone },
  ];
}

/** The class a press of Recommend moves the resource to: the next after the one it is recommended to now. */
export function nextClass(classes: readonly Named[], current: readonly number[]): Named | undefined {
  if (!classes.length) return undefined;
  const at = classes.findIndex((c) => current.includes(c.id));
  return classes[(at + 1) % classes.length];
}
