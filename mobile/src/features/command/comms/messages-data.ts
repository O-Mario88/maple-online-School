/**
 * The inbox from the Go API in the shape the Messages design draws: its tiles, tab counts and conversations, with
 * times said as the design says them (the clock today, Yesterday, or the day), the signed-in admin as “(You)”, photos
 * from the API's asset folder, and each conversation's files, links, tasks and booked meetings.
 */
import { monthRanges } from '@/features/command/invoices/invoices-data';
import { change, count, kampalaDay, monthDay } from '@/features/command/security/security-data';
import type { MessagePerson, MessagesDash, MessageThread } from '@/features/command/views/CommsMessages';
import type { Message } from '@/features/command/logic/comms';
import type { IconName } from '@/lib/icons';
import { dayLabel } from '@/lib/day-label';
import type { KpiData, Tone } from '@/mock/command-center/shared';

import type { MessagesApi } from './messages-sample';

type ApiThread = MessagesApi['threads'][number];
type ApiMessage = ApiThread['messages'][number];

const KAMPALA = 'Africa/Kampala';
const DAY_MS = 86_400_000;
const TONES: readonly string[] = ['blue', 'red', 'orange', 'purple', 'green', 'grey'];

/** "09:12 AM", Kampala time. */
const clock = (at: string) => new Date(at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: KAMPALA });
/** The Kampala day before `day` ("2026-10-25" for "2026-10-26"). */
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

/** When a conversation last moved, as the list says it: the clock today, Yesterday, or "Oct 24". */
export function whenSaid(at: string, asOf: string): string {
  const day = kampalaDay(at);
  const today = kampalaDay(asOf);
  if (day === today) return clock(at);
  if (day === dayBefore(today)) return 'Yesterday';
  return monthDay(at);
}

function tiles(api: MessagesApi): readonly KpiData[] {
  const f = api.figures;
  const c = api.changes;
  return [
    { label: 'Total Messages', value: count(f.messages), ...change(c.messages ?? 0), caption: 'vs. last month', icon: 'chat', tone: 'blue' },
    { label: 'Active Conversations', value: count(f.conversations), ...change(c.conversations ?? 0), caption: 'with recent activity', icon: 'people', tone: 'blue' },
    { label: 'Announcements Sent', value: count(f.announcements), ...change(c.announcements ?? 0), caption: `reach ${count(f.reach)} users`, icon: 'megaphone', tone: 'red' },
    { label: 'Broadcast Messages', value: count(f.broadcasts), ...change(c.broadcasts ?? 0), caption: `avg. open rate ${f.open_rate}%`, icon: 'send', tone: 'green' },
    { label: 'Pending Responses', value: count(f.pending), ...change(c.pending ?? 0), caption: 'require action', icon: 'bell', tone: 'orange' },
  ];
}

const photo = (base: string, path: string | null) => (path ? `${base}${path}` : undefined);

function message(m: ApiMessage): Message {
  return {
    id: String(m.id),
    by: m.by,
    text: m.body,
    time: clock(m.at),
    reactions: Object.fromEntries(m.reactions.map((r) => [r.emoji, r.who])),
    mentions: m.mentions,
    ...(m.file ? { file: m.file } : {}),
  };
}

function thread(t: ApiThread, api: MessagesApi, base: string, me: string): MessageThread {
  const people: MessagePerson[] = t.participants.map((p) => ({
    name: p.name === me ? `${p.name} (You)` : p.name,
    role: p.role,
    avatar: photo(base, p.photo),
    online: p.online,
  }));
  return {
    id: t.ref,
    name: t.name,
    kind: t.kind,
    sub: t.sub,
    unread: t.unread,
    mentions: t.mentions,
    archived: t.archived,
    muted: t.muted,
    preview: t.preview,
    time: whenSaid(t.last_at, api.as_of),
    day: dayLabel(kampalaDay(t.last_at)),
    avatar: photo(base, t.photo),
    icon: (t.icon || undefined) as IconName | undefined,
    tone: TONES.includes(t.tone) ? (t.tone as Tone) : undefined,
    verified: t.verified,
    created: t.created_at ? `Created ${dayLabel(kampalaDay(t.created_at))} by ${t.created_by}` : undefined,
    participants: people,
    files: t.files.map((f) => ({ name: f.name, meta: `${f.size} · ${dayLabel(f.shared_on)}`, kind: f.kind })),
    links: t.links,
    tasks: t.tasks.map((k) => k.body),
    events: t.meetings.map((m) => `Live meeting with ${t.name} · ${monthDay(m.starts_at)}, ${clock(m.starts_at)} (${m.minutes} min)`),
    messages: t.messages.map(message),
  };
}

export function messagesDesign(api: MessagesApi, base: string, me: string): { comms: MessagesDash; ranges: readonly string[] } {
  const t = api.tabs;
  return {
    comms: {
      messageStats: tiles(api),
      threadTabs: [
        { label: 'All Messages', base: t.all },
        { label: 'Unread', base: t.unread },
        { label: 'Mentions', base: t.mentions },
        { label: 'Announcements', base: t.announcements },
        { label: 'Broadcasts', base: t.broadcasts },
        { label: 'Archived' },
      ],
      threads: api.threads.map((x) => thread(x, api, base, me)),
    },
    ranges: monthRanges(kampalaDay(api.as_of)),
  };
}
