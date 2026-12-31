/**
 * The learner's home (/) as the design draws it, desktop and phone alike. The sample build passes the
 * design's sample (mock/learner-dashboard.ts); the real build maps it from the API. Whatever Maple
 * can't count yet is null or empty, and the views leave it out.
 */
import type { Href } from 'expo-router';

import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { dueLabel, longDate, shortDate, timeOfDay } from '@/lib/format/dates';
import { greeting } from '@/lib/home';
import type { IconName } from '@/lib/icons';
import { appLink, type Notification } from '@/lib/inbox/inbox';
import type { WorkItem, WorkState } from '@/lib/learning/work';
import { upcomingLessons, type Lesson } from '@/lib/lessons/lessons';
import { groupSessions, type LiveSession } from '@/lib/lessons/live';
import { mySubjects, termAverage } from '@/lib/reports/marks';
import type { SubjectMark } from '@/lib/reports/queries';

export interface DashboardWork {
  id: string;
  title: string;
  /** "Due Fri, 4 Dec", or null for open-ended or handed-in work. */
  due: string | null;
  state: WorkState;
  href: Href;
}

export interface DashboardLive {
  title: string;
  day: string;
  time: string;
  teacher: string;
  /** It can be joined now (it opens 15 minutes before it starts). */
  joinable: boolean;
  /** The live session to open when it can be joined; null opens the live classes page. */
  session: number | null;
}

export interface DashboardSubject {
  subject: string;
  /** Out of 100; null for a learner's own subject in which nothing is marked yet. */
  score: number | null;
}

export interface DashboardReading {
  title: string;
  subject: string;
  topic: string;
  /** Out of 100. */
  percent: number;
  cover: Picture | null;
  href: Href;
}

export interface DashboardRecorded {
  id: string;
  title: string;
  subject: string;
  level: string;
  /** "18:24" */
  length: string;
  picture: Picture | null;
  href: Href;
}

export interface DashboardNotice {
  id: string;
  title: string;
  detail: string;
  /** "2h ago" */
  ago: string;
  icon: IconName;
  href: Href;
}

export interface LearnerDashboard {
  /** "WEDNESDAY, 2 DECEMBER" */
  date: string;
  /** "Good morning, Daniel" */
  greeting: string;
  hero: Picture | null;
  /** The learner has no school: their figures come from their own practice, not a term's marks. */
  own: boolean;
  /** The term average, or with no school the practice average, out of 100; null until a subject is marked. */
  progress: number | null;
  /** "+4% this week", or null when Maple can't tell. */
  progressDelta: string | null;
  toDo: number;
  marked: number;
  /** Live classes still to come this week. */
  upcoming: number;
  /** The first few pieces of work: to do first, then handed in, then marked. */
  work: readonly DashboardWork[];
  live: DashboardLive | null;
  liveArt: Picture | null;
  subjects: readonly DashboardSubject[];
  reading: DashboardReading | null;
  /** The average the learner aims for, out of 100, or null until they set one. */
  goal: number | null;
  streak: { days: number; today: boolean };
  notices: readonly DashboardNotice[];
  recorded: readonly DashboardRecorded[];
  /** The picture beside the phone's assignments. */
  workArt: Picture | null;
  /** The latest achievement, or null when Maple has none to show. */
  achievement: { title: string; detail: string } | null;
}

type ApiHome = components['schemas']['LearnerHome'];

/** What the home is drawn from on the real API. */
export interface DashboardSources {
  firstName: string;
  /** GET /api/v1/learner/home/, or undefined until it answers. */
  home: ApiHome | undefined;
  work: readonly WorkItem[];
  sessions: readonly Pick<LiveSession, 'id' | 'title' | 'hostName' | 'status' | 'scheduled_start' | 'duration_minutes' | 'meeting_link' | 'replay_url' | 'lesson'>[];
  lessons: readonly Pick<Lesson, 'id' | 'scheduled_at' | 'access_mode'>[];
  marks: readonly SubjectMark[];
  notices: readonly Notification[];
}

/** How many pieces of work, announcements and so on the home lists. */
const ROWS = 3;
const WEEK_MS = 7 * 24 * 60 * 60_000;
const ANNOUNCEMENT = 'announcement';

/** A recording's length as a clock: "18:24", or "1:02:03" past an hour. */
export function clockLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

function nextLive(sessions: DashboardSources['sessions'], now: Date): DashboardLive | null {
  const groups = groupSessions(sessions, now);
  const joinable = groups.live[0];
  const next = joinable ?? groups.upcoming[0];
  if (!next) return null;
  const start = next.scheduled_start;
  const end = start ? new Date(new Date(start).getTime() + next.duration_minutes * 60_000) : null;
  return {
    title: next.title,
    day: start ? shortDate(start, now) : '',
    time: start && end ? `${timeOfDay(start)} – ${timeOfDay(end)}` : '',
    teacher: next.hostName,
    joinable: joinable !== undefined,
    session: joinable ? joinable.id : null,
  };
}

/** Live classes and lessons from now to a week ahead; a lesson with its own live class counts once. */
function upcomingThisWeek(src: DashboardSources, now: Date): number {
  const groups = groupSessions(src.sessions, now);
  const weekEnd = now.getTime() + WEEK_MS;
  const sessions = [...groups.live, ...groups.upcoming].filter((s) => !s.scheduled_start || new Date(s.scheduled_start).getTime() < weekEnd);
  const live = new Set(src.sessions.map((s) => s.lesson));
  const lessons = upcomingLessons(src.lessons, now).filter((l) => l.access_mode !== 'draft' && !live.has(l.id) && new Date(l.scheduled_at).getTime() < weekEnd);
  return sessions.length + lessons.length;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How long ago an announcement came, as the home's design writes it: "40m ago", "2h ago", "1d ago", then its date. */
export function shortAgo(iso: string, now: Date): string {
  const diff = now.getTime() - Date.parse(iso);
  if (diff < MINUTE_MS) return 'Just now';
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)}m ago`;
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)}h ago`;
  if (diff < WEEK_MS) return `${Math.floor(diff / DAY_MS)}d ago`;
  return shortDate(iso, now);
}

function notices(src: readonly Notification[], now: Date): DashboardNotice[] {
  return src
    .filter((n) => n.kind === ANNOUNCEMENT)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, ROWS)
    .map((n) => ({ id: String(n.id), title: n.title, detail: n.body, ago: shortAgo(n.created_at, now), icon: 'megaphone' as const, href: appLink(n.link) as Href }));
}

/** What the learner's average is called, inside a sentence. */
export const averageName = (d: Pick<LearnerDashboard, 'own'>): string => (d.own ? 'practice average' : 'term average');

/** How the term average moved this week, as the design writes it ("+4% this week"); null when it can't be told. */
export function weekChangeLabel(change: number | null | undefined): string | null {
  if (change == null) return null;
  if (change === 0) return 'No change this week';
  return `${change > 0 ? '+' : '−'}${Math.abs(change)}% this week`;
}

/** The home as the design draws it, from the API; pictures are served from base. */
export function dashboardFromApi(src: DashboardSources, base: string, now: Date): LearnerDashboard {
  const pic = (url: string | null | undefined): Picture | null => (url ? { uri: `${base}${url}` } : null);
  const home = src.home;
  const reading = home?.reading;
  const practice = home?.practice ?? null;
  return {
    date: longDate(now).replace(' ', ', ').toUpperCase(),
    greeting: `${greeting(now)}, ${src.firstName}`,
    hero: pic(home?.photos.hero),
    own: practice !== null,
    progress: practice ? practice.average : termAverage(src.marks),
    progressDelta: practice ? null : weekChangeLabel(home?.progress.week_change),
    toDo: src.work.filter((w) => w.state === 'todo').length,
    marked: src.work.filter((w) => w.state === 'graded').length,
    upcoming: upcomingThisWeek(src, now),
    work: src.work.slice(0, ROWS).map((w) => ({
      id: w.link ?? String(w.assessmentId),
      title: w.title,
      due: w.state === 'todo' ? dueLabel(w.dueAt, now) : null,
      state: w.state,
      href: w.link ? (w.link as Href) : { pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } },
    })),
    live: nextLive(src.sessions, now),
    liveArt: pic(home?.photos.live),
    subjects: practice ? practice.subjects : mySubjects(src.marks).map((s) => ({ subject: s.subject, score: s.score })),
    reading: reading
      ? {
          title: reading.title,
          subject: reading.subject,
          topic: reading.topic,
          percent: reading.percent,
          cover: pic(reading.cover),
          href: { pathname: '/learn/library/[id]', params: { id: reading.item } },
        }
      : null,
    goal: home?.goal.target ?? null,
    streak: home?.streak ?? { days: 0, today: false },
    notices: notices(src.notices, now),
    recorded: (home?.recorded ?? []).map((r) => ({
      id: String(r.lesson),
      title: r.title,
      subject: r.subject,
      level: r.level,
      length: clockLength(r.seconds),
      picture: pic(r.picture),
      href: { pathname: '/learn/lesson', params: { id: String(r.lesson) } },
    })),
    workArt: pic(home?.photos.assignments),
    achievement: null,
  };
}

/** The streak lengths worth reaching, in days. */
const MILESTONES = [3, 5, 7, 10, 14, 21, 30, 50, 100, 200, 365, 500] as const;
const PAST_MILESTONES = 100;

/** The next streak length worth reaching, and how many more days it takes. */
export function streakGoal(days: number): { target: number; left: number } {
  const target = MILESTONES.find((m) => m > days) ?? Math.ceil((days + 1) / PAST_MILESTONES) * PAST_MILESTONES;
  return { target, left: target - days };
}

/** What the streak card says under the number of days. */
export function streakMessage(streak: LearnerDashboard['streak']): string {
  if (streak.days === 0) return 'Learn something today to start a streak.';
  if (!streak.today) return `Learn something today to keep your ${streak.days}-day streak going.`;
  const { target, left } = streakGoal(streak.days);
  return `Keep it up! Learn for ${left} more ${left === 1 ? 'day' : 'days'} to reach ${target} days.`;
}
