import type { ChatMessage, ParentMessagesPortalData, SubjectTone, Thread } from '@/features/portal/portalTypes';
import type { IconName } from '@/lib/icons';
import type { LocalFile } from '@/lib/network/feedback-media';

import { type ApiPortalChild, type ApiPortalMe, resolveSiteAsset } from '../settings/settings-data';

export interface ApiParentChatMessage {
  id: number;
  from: 'teacher' | 'me' | string;
  text: string;
  time: string;
  voice?: string;
  file?: { name: string; size: string; url?: string };
  by?: string;
  /** The conversation a sent message is in. */
  thread?: string;
}

export interface ApiParentThread {
  id: string;
  kind: 'teacher' | 'announcements' | 'support' | string;
  name: string;
  avatar?: string;
  subject?: string;
  /** What the writer called the conversation. */
  topic?: string;
  child?: string;
  preview: string;
  preview_long: string;
  time: string;
  unread: number;
  online: boolean;
}

export interface ApiParentMeeting {
  id: number;
  teacher: string;
  subject: string;
  child: string;
  meeting_type: string;
  mode: string;
  when: string;
  status: string;
  avatar: string;
}

export interface ApiParentAnnouncement {
  id: number;
  title: string;
  body: string;
  date: string;
  icon: string;
  tone: string;
}

export interface ApiParentTeacher {
  name: string;
  detail: string;
  avatar: string;
}

export interface ApiParentContact {
  thread: string;
  name: string;
  detail: string;
  child: string;
  school: string;
  avatar: string;
  teaches: boolean;
}

interface ApiBookingDay {
  dow: string;
  date: string;
  year: number;
  slots: string[];
}

export interface ApiParentMessagesResponse {
  me: ApiPortalMe;
  children: ApiPortalChild[];
  threads: ApiParentThread[];
  messages_by_thread: Record<string, ApiParentChatMessage[]>;
  booking: {
    teacher: string;
    types: string[];
    range: string;
    days: ApiBookingDay[];
    weeks: { range: string; days: ApiBookingDay[] }[];
    modes: { key: string; label: string; icon: string }[];
  };
  meetings: ApiParentMeeting[];
  announcements: ApiParentAnnouncement[];
  teachers: ApiParentTeacher[];
  contacts: ApiParentContact[];
  help_art: string;
}

export interface ParentMessagesLive {
  /** The conversation the message went in, or null: one that didn't go stays in the box, with its file. */
  onSendMessage: (threadId: string, text: string, file?: LocalFile) => Promise<string | null>;
  /** A PDF or picture from the parent's device, or null when they change their mind. */
  onPickFile: () => Promise<LocalFile | null>;
  onMarkRead: (threadId: string) => void;
  onBookMeeting: (input: { teacher: string; subject?: string; child?: string; meeting_type: string; mode: string; when: string }) => void;
  onRescheduleMeeting: (id: number, when: string) => void;
  onCancelMeeting: (id: number) => void;
}

const VALID_TONES: ReadonlySet<string> = new Set(['blue', 'red', 'orange', 'purple', 'green']);

function toTone(raw: string): SubjectTone {
  return (VALID_TONES.has(raw) ? raw : 'orange') as SubjectTone;
}

function toFrom(raw: string): ChatMessage['from'] {
  return raw === 'me' || raw === 'child' || raw === 'family' ? raw : 'teacher';
}

function toKind(raw: string): Thread['kind'] {
  if (raw === 'announcements' || raw === 'support') return raw;
  return 'teacher';
}

export function adaptParentMessages(api: ApiParentMessagesResponse, apiUrl: string): ParentMessagesPortalData {
  const byThread: Record<string, (ChatMessage & { id: number })[]> = {};
  for (const [k, list] of Object.entries(api.messages_by_thread ?? {})) {
    byThread[k] = (list ?? []).map((m) => ({
      id: m.id,
      from: toFrom(m.from),
      by: m.by || undefined,
      text: m.text,
      time: m.time,
      voice: m.voice || undefined,
      file: m.file && { ...m.file, url: m.file.url && `${apiUrl}${m.file.url}` },
    }));
  }

  return {
    me: {
      name: api.me.name,
      mode: api.me.mode || 'Parent Mode',
      avatar: resolveSiteAsset(api.me.avatar, apiUrl),
      notifications: api.me.notifications,
      unreadMessages: api.me.unread_messages,
    },
    children: api.children.map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      school: c.school,
      avatar: resolveSiteAsset(c.avatar, apiUrl),
    })),
    messages: {
      threads: api.threads.map((t) => ({
        id: t.id,
        kind: toKind(t.kind),
        name: t.name,
        avatar: t.avatar ? resolveSiteAsset(t.avatar, apiUrl) : undefined,
        subject: t.subject || undefined,
        topic: t.topic || undefined,
        child: t.child || undefined,
        preview: t.preview,
        previewLong: t.preview_long,
        time: t.time,
        unread: t.unread,
        online: t.online,
      })),
      chat: byThread.sarah ?? [],
      messagesByThread: byThread,
      booking: {
        teacher: api.booking.teacher,
        types: api.booking.types,
        range: api.booking.range,
        days: api.booking.days,
        weeks: api.booking.weeks,
        modes: api.booking.modes.map((m) => ({
          key: m.key,
          label: m.label,
          icon: m.icon as IconName,
        })),
      },
      meetings: api.meetings.map((m) => ({
        id: m.id,
        teacher: m.teacher,
        subject: m.subject,
        child: m.child,
        when: m.when,
        status: m.status,
        avatar: resolveSiteAsset(m.avatar, apiUrl),
      })),
      announcements: api.announcements.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        date: a.date,
        icon: (a.icon || 'clock') as IconName,
        tone: toTone(a.tone),
      })),
      teachers: api.teachers.map((t) => ({
        name: t.name,
        detail: t.detail,
        avatar: resolveSiteAsset(t.avatar, apiUrl),
      })),
      contacts: api.contacts.map((c) => ({
        thread: c.thread,
        name: c.name,
        detail: c.detail,
        child: c.child,
        school: c.school,
        avatar: c.avatar ? resolveSiteAsset(c.avatar, apiUrl) : undefined,
      })),
      helpArt: resolveSiteAsset(api.help_art, apiUrl),
    },
  };
}
