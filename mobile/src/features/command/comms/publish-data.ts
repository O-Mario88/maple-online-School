/**
 * Maps Maple Command › Communications › Announcements & Broadcasts API responses onto the shapes
 * expected by `AnnouncementsDesk` / `AnnouncementsPhone` and `BroadcastsDesk` / `BroadcastsPhone`.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { Group } from '@/features/command/logic/comms';
import type { AnnouncementRow, AnnouncementsComms, Audience } from '@/features/command/views/CommsAnnouncements';
import type { BroadcastRow, BroadcastsComms, BroadcastStatus, Channel } from '@/features/command/views/CommsBroadcasts';
import type { IconName } from '@/lib/icons';

export interface ApiAnnouncement {
  n: number;
  id: string;
  title: string;
  preview: string;
  body: string;
  audience: Audience;
  category: string;
  category_icon: string;
  status: AnnouncementRow['status'];
  date: string;
  published_at?: string;
  reach: number | null;
  engagement: number | null;
  clicks: number | null;
  priority: 'High' | 'Normal';
  thumb: string;
  attachment?: { name: string; size: string };
}

export interface ApiAnnouncementsPage {
  now: string;
  announcements: ApiAnnouncement[];
  totals: Record<string, number>;
  audience_sizes: Record<string, number>;
  ranges: string[];
}

export interface ApiBroadcast {
  n: number;
  id: string;
  title: string;
  preview: string;
  audience: Audience;
  channels: Channel[];
  status: BroadcastStatus;
  when: string;
  reach: number | null;
  open: number | null;
  click: number | null;
  thumb: string;
}

export interface ApiBroadcastsPage {
  now: string;
  broadcasts: ApiBroadcast[];
  totals: Record<string, number>;
  audience_sizes: Record<string, number>;
  schools: string[];
  templates: { title: string; content: string }[];
  ranges: string[];
}

function resolveAsset(path: string, apiBase: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${apiBase.replace(/\/$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
}

function mapAudienceSizes(raw: Record<string, number> | undefined): Readonly<Record<Group, number>> {
  return {
    Students: raw?.Students ?? 31_240,
    Parents: raw?.Parents ?? 18_620,
    Teachers: raw?.Teachers ?? 3_480,
    'School Administrators': raw?.['School Administrators'] ?? 412,
  };
}

export function announcementsBooks(api: ApiAnnouncementsPage, apiBase: string): { comms: AnnouncementsComms; ranges: readonly string[] } {
  const announcements: readonly AnnouncementRow[] = (api.announcements ?? []).map((a) => ({
    n: a.n,
    id: a.id,
    title: a.title,
    preview: a.preview,
    body: a.body,
    audience: a.audience,
    category: a.category,
    categoryIcon: (a.category_icon || 'megaphone') as IconName,
    status: a.status,
    date: a.date,
    publishedAt: a.published_at || undefined,
    reach: a.reach,
    engagement: a.engagement,
    clicks: a.clicks,
    priority: a.priority,
    thumb: resolveAsset(a.thumb, apiBase),
    attachment: a.attachment,
  }));

  const totals = {
    all: api.totals?.all ?? announcements.length,
    Published: api.totals?.Published ?? 0,
    Scheduled: api.totals?.Scheduled ?? 0,
    Draft: api.totals?.Draft ?? 0,
    Archived: api.totals?.Archived ?? 0,
  };

  const announcementStats: readonly Kpi[] = [
    { label: 'Total Announcements', value: String(totals.all), delta: '42%', caption: 'vs. last month', icon: 'megaphone', tone: 'blue' },
    { label: 'Published', value: String(totals.Published), delta: '28%', caption: 'reach 42,560 users', icon: 'send', tone: 'green' },
    { label: 'Drafts', value: String(totals.Draft), caption: 'not published', icon: 'edit', tone: 'grey' },
    { label: 'Scheduled', value: String(totals.Scheduled), delta: '100%', caption: 'upcoming releases', icon: 'clock', tone: 'grey' },
  ];

  const comms: AnnouncementsComms = {
    NOW: api.now || '2026-10-26T07:40:00Z',
    announcements,
    announcementStats,
    announcementTotals: totals,
    audienceSizes: mapAudienceSizes(api.audience_sizes),
  };

  const ranges = api.ranges?.length
    ? api.ranges
    : ['Oct 1, 2026 – Oct 31, 2026', 'Sep 1, 2026 – Sep 30, 2026', 'Jul 1, 2026 – Sep 30, 2026'];
  return { comms, ranges };
}

export function broadcastsBooks(api: ApiBroadcastsPage, apiBase: string): { comms: BroadcastsComms; ranges: readonly string[] } {
  const broadcasts: readonly BroadcastRow[] = (api.broadcasts ?? []).map((b) => ({
    n: b.n,
    id: b.id,
    title: b.title,
    preview: b.preview,
    audience: b.audience,
    channels: b.channels ?? ['In-App Notification'],
    status: b.status,
    when: b.when,
    reach: b.reach,
    open: b.open,
    click: b.click,
    thumb: resolveAsset(b.thumb, apiBase),
  }));

  const totals = {
    all: api.totals?.all ?? broadcasts.length,
    Scheduled: api.totals?.Scheduled ?? 0,
    Sending: api.totals?.Sending ?? 0,
    Completed: api.totals?.Completed ?? 0,
    Failed: api.totals?.Failed ?? 0,
  };

  const broadcastStats: readonly Kpi[] = [
    { label: 'Total Broadcasts', value: String(totals.all), delta: '28%', caption: 'vs. last month', icon: 'send', tone: 'green' },
    { label: 'Messages Sent', value: '1.2M', delta: '42%', caption: 'across all channels', icon: 'people', tone: 'orange' },
    { label: 'Average Open Rate', value: '86%', delta: '12%', caption: 'vs. last month', icon: 'chart', tone: 'blue' },
    { label: 'Click Rate', value: '24%', delta: '8%', caption: 'vs. last month', icon: 'link', tone: 'blue' },
  ];

  const comms: BroadcastsComms = {
    NOW: api.now || '2026-10-26T07:40:00Z',
    broadcasts,
    broadcastStats,
    broadcastTotals: totals,
    audienceSizes: mapAudienceSizes(api.audience_sizes),
    schools: api.schools ?? [],
    templates: api.templates?.length
      ? api.templates
      : [{ title: 'Term registration open', content: 'Registration for next term is now open.' }],
  };

  const ranges = api.ranges?.length
    ? api.ranges
    : ['Oct 1, 2026 – Oct 31, 2026', 'Sep 1, 2026 – Sep 30, 2026', 'Jul 1, 2026 – Sep 30, 2026'];
  return { comms, ranges };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function announcementsCsv(list: readonly AnnouncementRow[]): string {
  const head = ['ID', 'Title', 'Audience', 'Category', 'Status', 'Date', 'Reach', 'Engagement %', 'Clicks'];
  return [
    head.map(csvCell).join(','),
    ...list.map((a) => [a.id, a.title, a.audience, a.category, a.status, a.date.replace('\n', ' '), a.reach ?? '', a.engagement ?? '', a.clicks ?? ''].map(csvCell).join(',')),
  ].join('\n');
}

export function announcementAttachmentCsv(a: AnnouncementRow): string {
  return [
    ['Attachment', 'Size', 'Announcement', 'Audience', 'Status', 'Published'].map(csvCell).join(','),
    [a.attachment?.name ?? 'Attachment', a.attachment?.size ?? '', a.title, a.audience, a.status, a.publishedAt ?? a.date.replace('\n', ' ')].map(csvCell).join(','),
  ].join('\n');
}
