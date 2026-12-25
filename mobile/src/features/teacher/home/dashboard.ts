/**
 * The teacher's home (/) view model and mappers (API + sample). Works for both independent
 * teachers and school teachers, matching the learner home's clean data-driven structure.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import { Categorical, Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { components } from '@/lib/api/schema';
import { designClock, shortDate } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';
import { providerFor } from '@/lib/lessons/live';
import type { TeacherDest } from '@/lib/teacher-home';

export type Tone = 'red' | 'amber' | 'green' | 'blue';

export interface TeacherNextClass {
  id: number | null;
  subject: string;
  startsAtMs: number;
  dayLabel: string;
  timeRange: string;
  enrolled: number;
  topic: string;
  shortTopic: string;
  meetingLink: string;
  thumb: Picture | null;
  /** The live session behind it, whose start Maple records when the teacher opens the room; null for tutoring. */
  liveSessionId: number | null;
  /** The live session Maple can make a Microsoft Teams meeting for: a live session not on Teams yet, else null. */
  teamsSessionId: number | null;
}

export interface TeacherQueueItem {
  id: string;
  title: string;
  phoneTitle?: string;
  detail: string;
  phoneDetail: string;
  tag: string;
  tone: Tone;
  icon: IconName;
  color: string;
  soft: string;
  go: TeacherDest;
}

export interface TeacherFlagged {
  studentId: number;
  classId: number;
  name: string;
  course: string;
  score: number;
  reason: string;
  intervenedToday: boolean;
  photo: Picture | null;
}

export interface TeacherScheduleSlot {
  id: string;
  time: string;
  title: string;
  kind: string;
  icon: IconName;
  color: string;
  soft: string;
  live?: string;
  now?: boolean;
  go: TeacherDest;
}

export interface TeacherQuickAction {
  label: string;
  icon: IconName;
  color: string;
  soft: string;
  go: TeacherDest;
}

export interface TeacherDayEarning {
  day: string;
  amount: number;
}

export interface TeacherDashboard {
  firstName: string;
  /** ISO date YYYY-MM-DD for the selected schedule day. */
  dateISO: string;
  date: Date;
  week: number;
  weeks: number;
  independent: boolean;
  firstClassId: number | null;
  nextClass: TeacherNextClass | null;
  ungraded: { count: number; overdue: number };
  struggling: number;
  earnings: {
    currency: string;
    week: number;
    changePct: number | null;
    month: number;
    allTime: number;
    days: readonly TeacherDayEarning[];
  };
  queueTotal: number;
  queue: readonly TeacherQueueItem[];
  flagged: readonly TeacherFlagged[];
  schedule: readonly TeacherScheduleSlot[];
  quick: readonly TeacherQuickAction[];
}

export type ApiTeacherHome = components['schemas']['TeacherHome'];

/** The design's Quick Actions (mock/teacher-home.ts), in its colours. */
const QUICK_ACTIONS: readonly TeacherQuickAction[] = [
  { label: 'Create Assignment', icon: 'notes', color: Maple.blue, soft: Maple.blueSoft, go: '/teach/assignments/new' },
  { label: 'Send Message', icon: 'chat', color: Maple.blue, soft: Maple.blueSoft, go: '/messages/new' },
  { label: 'Open Resources', icon: 'book', color: Maple.successText, soft: Maple.successSoft, go: '/learn/library' },
  { label: 'View Analytics', icon: 'chart', color: Maple.warning, soft: Palette.orange100, go: 'analytics' },
];

/** Formats YYYY-MM-DD in local time. */
export function toISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parses YYYY-MM-DD into a local noon Date (avoids UTC midnight day-shift issues). */
export function fromISODate(iso: string, fallback: Date): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return fallback;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function durationText(minutes: number): string {
  if (minutes === 60) return '1 hour';
  if (minutes > 60 && minutes % 60 === 0) return `${minutes / 60} hours`;
  return `${minutes} min`;
}

function timeRange(startsAtISO: string, durationMinutes: number): string {
  const start = new Date(startsAtISO);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return `${designClock(start)} – ${designClock(end)} (${durationText(durationMinutes)})`;
}

function shortRange(startsAtISO: string, durationMinutes: number): string {
  const start = new Date(startsAtISO);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return `${designClock(start)} – ${designClock(end)}`;
}

function shortenTopic(topic: string): string {
  const cut = topic.split(/[–—:-]/)[0]?.trim();
  return cut && cut.length > 0 ? cut : topic;
}

function slotLook(source: string, kind: string): { icon: IconName; color: string; soft: string; go: TeacherDest } {
  if (source === 'tutoring' || /tutor|call/i.test(kind)) {
    return { icon: 'help', color: Maple.successText, soft: Maple.successSoft, go: '/teach-live' };
  }
  if (/group|squad/i.test(kind)) {
    return { icon: 'people', color: Palette.orange600, soft: Palette.orange100, go: '/teach/calendar' };
  }
  if (source === 'bootcamp_session') {
    return { icon: 'book', color: Categorical.teal, soft: Palette.teal100b, go: '/teach/calendar' };
  }
  return { icon: 'video', color: Maple.blue, soft: Maple.blueSoft, go: '/teach-live' };
}

function analyticsDest(firstClassId: number | null): TeacherDest {
  if (firstClassId !== null) {
    return { pathname: '/learners/[id]', params: { id: String(firstClassId) } } as Href;
  }
  return 'analytics';
}

/** Maps GET /api/v1/teacher/home/ into the standardized TeacherDashboard view model. */
export function teacherDashboardFromApi(api: ApiTeacherHome, firstName: string, base: string, now: Date): TeacherDashboard {
  const pic = (url: string | null | undefined): Picture | null => {
    if (!url) return null;
    return { uri: url.startsWith('http') ? url : `${base}${url}` };
  };
  const learnersGo = analyticsDest(api.first_class_id);

  const nextClass: TeacherNextClass | null = api.next_class
    ? {
        id: api.next_class.id,
        subject: api.next_class.subject,
        startsAtMs: Date.parse(api.next_class.starts_at),
        dayLabel: shortDate(api.next_class.starts_at, now),
        timeRange: timeRange(api.next_class.starts_at, api.next_class.duration_minutes),
        enrolled: api.next_class.enrolled,
        topic: api.next_class.topic,
        shortTopic: shortenTopic(api.next_class.topic),
        meetingLink: api.next_class.meeting_link,
        thumb: pic(api.next_class.thumb),
        liveSessionId: api.next_class.source === 'live_session' ? api.next_class.id : null,
        teamsSessionId:
          api.next_class.source === 'live_session' && providerFor(api.next_class.meeting_link) !== 'microsoft_teams' ? api.next_class.id : null,
      }
    : null;

  const queue: TeacherQueueItem[] = [];
  if (api.ungraded.count > 0) {
    const overdueTag = api.ungraded.overdue > 0 ? `${api.ungraded.overdue} overdue` : `${api.ungraded.count} waiting`;
    queue.push({
      id: 'grade',
      title: `Grade ${api.ungraded.count} ${api.ungraded.count === 1 ? 'submission' : 'submissions'}`,
      phoneTitle: `Grade ${api.ungraded.count} submissions`,
      detail: `${api.ungraded.count} ${api.ungraded.count === 1 ? 'submission' : 'submissions'} waiting`,
      phoneDetail: api.ungraded.overdue > 0 ? `${api.ungraded.count} waiting (${api.ungraded.overdue} overdue)` : `${api.ungraded.count} waiting`,
      tag: overdueTag,
      tone: api.ungraded.overdue > 0 ? 'red' : 'amber',
      icon: 'notes',
      color: Maple.warning,
      soft: Palette.orange100,
      go: '/teach/grading',
    });
  }
  if (api.struggling > 0) {
    queue.push({
      id: 'support',
      title: 'Students needing support',
      detail: `${api.struggling} ${api.struggling === 1 ? 'student' : 'students'} struggling`,
      phoneDetail: `${api.struggling} ${api.struggling === 1 ? 'student' : 'students'}`,
      tag: 'High Priority',
      tone: 'red',
      icon: 'people',
      color: Maple.error,
      soft: Maple.errorSoft,
      go: learnersGo,
    });
  }
  if (api.unread_messages > 0) {
    queue.push({
      id: 'messages',
      title: 'Respond to student questions',
      phoneTitle: 'Respond to questions',
      detail: `${api.unread_messages} new ${api.unread_messages === 1 ? 'message' : 'messages'}`,
      phoneDetail: `${api.unread_messages} new ${api.unread_messages === 1 ? 'message' : 'messages'}`,
      tag: `${api.unread_messages} new`,
      tone: 'red',
      icon: 'chat',
      color: Maple.warning,
      soft: Palette.orange100,
      go: '/messages',
    });
  }
  if (api.pending_tutoring > 0) {
    queue.push({
      id: 'tutoring',
      title: 'Schedule 1-on-1 tutoring requests',
      phoneTitle: 'Tutoring requests',
      detail: `${api.pending_tutoring} ${api.pending_tutoring === 1 ? 'request' : 'requests'} waiting for a time`,
      phoneDetail: `${api.pending_tutoring} waiting`,
      tag: 'Action needed',
      tone: 'blue',
      icon: 'calendar',
      color: Categorical.teal,
      soft: Palette.teal100b,
      go: '/teach-live',
    });
  }
  if (api.tomorrow_lesson) {
    const detail =
      api.tomorrow_lesson.subject && api.tomorrow_lesson.subject !== api.tomorrow_lesson.title
        ? `${api.tomorrow_lesson.subject}: ${api.tomorrow_lesson.title}`
        : api.tomorrow_lesson.title;
    queue.push({
      id: 'tomorrow',
      title: 'Prepare tomorrow’s lesson',
      detail,
      phoneDetail: api.tomorrow_lesson.subject || api.tomorrow_lesson.title,
      tag: 'Due today',
      tone: 'red',
      icon: 'notes',
      color: Maple.successText,
      soft: Maple.successSoft,
      go: '/teach-live',
    });
  }

  const queueTotal = api.ungraded.count + api.struggling + api.unread_messages + api.pending_tutoring + (api.tomorrow_lesson ? 1 : 0);

  const schedule: TeacherScheduleSlot[] = api.schedule.map((sl) => {
    const look = slotLook(sl.source, sl.kind);
    const minsLeft = Math.ceil((Date.parse(sl.starts_at) - now.getTime()) / 60_000);
    const live = sl.now ? (minsLeft <= 0 ? 'Live now' : `In ${minsLeft} min`) : sl.kind === 'Live class' ? 'Live class' : undefined;
    return {
      id: sl.id,
      time: shortRange(sl.starts_at, sl.duration_minutes),
      title: sl.subject || sl.title,
      kind: sl.kind,
      icon: look.icon,
      color: look.color,
      soft: look.soft,
      live,
      now: sl.now,
      go: look.go,
    };
  });

  return {
    firstName,
    dateISO: api.date,
    date: fromISODate(api.date, now),
    week: api.week,
    weeks: api.weeks,
    independent: api.independent,
    firstClassId: api.first_class_id,
    nextClass,
    ungraded: { count: api.ungraded.count, overdue: api.ungraded.overdue },
    struggling: api.struggling,
    earnings: {
      currency: api.earnings.currency,
      week: api.earnings.week_minor,
      changePct: api.earnings.change_pct,
      month: api.earnings.month_minor,
      allTime: api.earnings.all_time_minor,
      days: api.earnings.days.map((d) => ({ day: d.day, amount: d.amount_minor })),
    },
    queueTotal,
    queue,
    flagged: api.flagged.map((f) => ({
      studentId: f.student_id,
      classId: f.class_id,
      name: f.name,
      course: f.course,
      score: f.score,
      reason: f.reason,
      intervenedToday: f.intervened_today,
      photo: pic(f.photo),
    })),
    schedule,
    quick: QUICK_ACTIONS,
  };
}

/** Sample shape (matches mock/teacher-home.ts without importing mock directly, keeping real builds clean). */
export interface SampleTeacherHomeInput {
  firstName: string;
  date: Date;
  week: number;
  weeks: number;
  nextClass: {
    subject: string;
    startsInMinutes: number;
    time: string;
    enrolled: number;
    topic: string;
    shortTopic: string;
    thumb: Picture;
  };
  ungraded: { count: number; overdue: number };
  struggling: number;
  earnings: {
    week: number;
    change: number;
    month: number;
    allTime: number;
    days: readonly { day: string; amount: number }[];
  };
  queueTotal: number;
  queue: readonly {
    title: string;
    phoneTitle?: string;
    detail: string;
    phoneDetail: string;
    tag: string;
    tone: string;
    icon: IconName;
    color: string;
    go: TeacherDest;
  }[];
  flagged: readonly {
    name: string;
    course: string;
    score: number;
    reason: string;
    photo: Picture;
  }[];
  schedule: readonly {
    time: string;
    title: string;
    kind: string;
    icon: IconName;
    color: string;
    live?: string;
    now?: boolean;
    go: TeacherDest;
  }[];
  quick: readonly { label: string; icon: IconName; color: string; go: TeacherDest }[];
}

function softFor(color: string): string {
  if (color === Maple.error) return Maple.errorSoft;
  if (color === Maple.warning || color === Palette.orange600) return Palette.orange100;
  if (color === Maple.successText || color === Maple.success) return Maple.successSoft;
  return Maple.blueSoft;
}

function toTone(raw: string): Tone {
  if (raw === 'red' || raw === 'amber' || raw === 'green' || raw === 'blue') return raw;
  return 'blue';
}

/** Maps the design build's sample teacherHome into the exact same TeacherDashboard view model. */
export function teacherDashboardFromSample(h: SampleTeacherHomeInput, now: Date): TeacherDashboard {
  return {
    firstName: h.firstName,
    dateISO: toISODate(h.date),
    date: h.date,
    week: h.week,
    weeks: h.weeks,
    independent: true,
    firstClassId: null,
    nextClass: {
      id: 1,
      subject: h.nextClass.subject,
      startsAtMs: now.getTime() + h.nextClass.startsInMinutes * 60_000,
      dayLabel: shortDate(h.date.toISOString(), h.date),
      timeRange: h.nextClass.time,
      enrolled: h.nextClass.enrolled,
      topic: h.nextClass.topic,
      shortTopic: h.nextClass.shortTopic,
      meetingLink: 'https://meet.maple.school/o-level-maths',
      thumb: h.nextClass.thumb,
      liveSessionId: null,
      teamsSessionId: null,
    },
    ungraded: h.ungraded,
    struggling: h.struggling,
    earnings: {
      currency: 'UGX',
      week: h.earnings.week,
      changePct: h.earnings.change,
      month: h.earnings.month,
      allTime: h.earnings.allTime,
      days: h.earnings.days,
    },
    queueTotal: h.queueTotal,
    queue: h.queue.map((q, i) => ({
      id: `q-${i}`,
      title: q.title,
      phoneTitle: q.phoneTitle,
      detail: q.detail,
      phoneDetail: q.phoneDetail,
      tag: q.tag,
      tone: toTone(q.tone),
      icon: q.icon,
      color: q.color,
      soft: softFor(q.color),
      go: q.go,
    })),
    flagged: h.flagged.map((f, i) => ({
      studentId: i + 1,
      classId: 1,
      name: f.name,
      course: f.course,
      score: f.score,
      reason: f.reason,
      intervenedToday: false,
      photo: f.photo,
    })),
    schedule: h.schedule.map((s, i) => ({
      id: `s-${i}`,
      time: s.time,
      title: s.title,
      kind: s.kind,
      icon: s.icon,
      color: s.color,
      soft: softFor(s.color),
      live: s.live,
      now: s.now,
      go: s.go,
    })),
    quick: h.quick.map((q) => ({
      label: q.label.replace('\n', ' '),
      icon: q.icon,
      color: q.color,
      soft: softFor(q.color),
      go: q.go,
    })),
  };
}
