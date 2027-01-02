/**
 * Pure view model and mappers for the Teacher Unified Zero-Collision Calendar (/teach/calendar).
 * Uses only Maple design tokens (no raw hex) so every category stays WCAG AA compliant.
 */
import { Categorical, Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { components } from '@/lib/api/schema';
import { ICON_NAMES, type IconName } from '@/lib/icons';
import { type CalendarCategory, type CalendarSlot, formatHourLabel } from '@/lib/teacher-calendar';

import type { LiveClass, TeacherClass } from './live-class';

const KNOWN_ICONS: ReadonlySet<string> = new Set(ICON_NAMES);

export type ApiTeacherCalendar = components['schemas']['TeacherCalendar'];
export type ApiTeacherCalendarSettings = components['schemas']['TeacherCalendarSettings'];

export interface CalendarDayInfo {
  index: number;
  iso: string;
  short: string;
  num: string;
  label: string;
  today: boolean;
}

export interface CalendarEvent extends CalendarSlot {
  eventId: number | null;
  source: string;
  editable: boolean;
  weekly: boolean;
  meetingLink: string;
  startsAtISO: string;
  icon: IconName;
  /** The live class it is, where it is one of the teacher's classes'. */
  live?: LiveClass;
}

export interface CalendarUpcoming {
  id: string;
  title: string;
  when: string;
  category: CalendarCategory;
  meetingLink: string;
}

export interface CalendarMeetingLink {
  id: string;
  label: string;
  url: string;
  active: boolean;
}

export interface CalendarRecurring {
  id: string;
  title: string;
  schedule: string;
  category: CalendarCategory;
}

export interface CalendarSettings {
  availableNow: boolean;
  timezone: string;
  sessionMinutes: number;
  dailyHours: string;
  bufferMinutes: number;
}

export interface TeacherCalendarData {
  weekStartISO: string;
  todayISO: string;
  /** The earliest slot still bookable this week (live calendars only; the sample keeps its own day). */
  earliestSlot?: { day: number; hour: number };
  weekRangeLabel: string;
  days: readonly CalendarDayInfo[];
  settings: CalendarSettings;
  events: readonly CalendarEvent[];
  upcoming: readonly CalendarUpcoming[];
  meetingLinks: readonly CalendarMeetingLink[];
  recurringRules: readonly CalendarRecurring[];
  /** The teacher's classes, for which a live class can be planned; the design's sample has none. */
  classes: readonly TeacherClass[];
}

export interface CategoryStyle {
  key: CalendarCategory;
  label: string;
  shortLabel: string;
  accent: string;
  soft: string;
  icon: IconName;
}

export const CALENDAR_CATEGORIES: readonly CategoryStyle[] = [
  { key: 'school', label: 'School Classes', shortLabel: 'Classes', accent: Maple.blue, soft: Maple.blueSoft, icon: 'book' },
  { key: 'tutoring', label: 'Private Tutoring', shortLabel: 'Tutoring', accent: Palette.orange700, soft: Palette.orange100, icon: 'person' },
  { key: 'instant', label: 'Instant Help', shortLabel: 'Instant Help', accent: Maple.successText, soft: Maple.successSoft, icon: 'bolt' },
  { key: 'tasks', label: 'My Tasks', shortLabel: 'Tasks', accent: Categorical.teal, soft: Palette.teal100b, icon: 'clipboard' },
  { key: 'content', label: 'Content Creation', shortLabel: 'Content', accent: Maple.errorText, soft: Maple.errorSoft, icon: 'play' },
  { key: 'external', label: 'External', shortLabel: 'External', accent: Maple.secondary, soft: Maple.blueSelected, icon: 'calendar' },
];

export const CATEGORY_MAP: Readonly<Record<CalendarCategory, CategoryStyle>> = Object.fromEntries(
  CALENDAR_CATEGORIES.map((c) => [c.key, c]),
) as Record<CalendarCategory, CategoryStyle>;

export const SESSION_MINUTE_OPTIONS = [15, 30, 45] as const;
export const BUFFER_MINUTE_OPTIONS = [0, 5, 10, 15] as const;
export const DAILY_HOUR_OPTIONS = ['8:00 AM – 8:00 PM', '8:00 AM – 5:00 PM', '9:00 AM – 6:00 PM', '7:00 AM – 9:00 PM'] as const;
export const TIMEZONE_OPTIONS = [
  'Africa/Kampala (EAT)',
  'Africa/Nairobi (EAT)',
  'Africa/Kigali (CAT)',
  'Africa/Dar_es_Salaam (EAT)',
  'UTC (GMT)',
] as const;

const DAY_SHORTS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const MONTH_SHORTS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Adds whole calendar days to a YYYY-MM-DD date string without timezone drift. */
export function addDaysISO(iso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Builds a Kampala (+03:00) RFC3339 timestamp for dayIndex (0=Mon..6=Sun) and 24h startHour (e.g. 13.5). */
export function buildStartISO(weekStartISO: string, dayIndex: number, startHour: number): string {
  const dayISO = addDaysISO(weekStartISO, dayIndex);
  const whole = Math.floor(startHour);
  const mins = Math.round((startHour - whole) * 60);
  return `${dayISO}T${pad2(whole)}:${pad2(mins)}:00+03:00`;
}

/** Parses Kampala local date & 24h float hour from an RFC3339 timestamp. */
function kampalaParts(iso: string): { dateISO: string; hour: number; dayOfWeek: number } {
  const ms = Date.parse(iso);
  const eat = new Date(ms + 3 * 60 * 60_000);
  const y = eat.getUTCFullYear();
  const mo = eat.getUTCMonth() + 1;
  const da = eat.getUTCDate();
  const hr = eat.getUTCHours();
  const mn = eat.getUTCMinutes();
  const dow = (eat.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  return { dateISO: `${y}-${pad2(mo)}-${pad2(da)}`, hour: hr + mn / 60, dayOfWeek: dow };
}

/** The month a day is in, such as "January 2027". */
export function monthOf(dayISO: string): string {
  const [year, month] = dayISO.split('-');
  return `${MONTH_NAMES[Number(month) - 1] ?? ''} ${year}`;
}

function buildWeekDays(weekStartISO: string, todayISO: string): { days: CalendarDayInfo[]; weekRangeLabel: string } {
  const days: CalendarDayInfo[] = [];
  for (let i = 0; i < 7; i++) {
    const iso = addDaysISO(weekStartISO, i);
    const [, moStr, dStr] = iso.split('-');
    const num = String(Number(dStr));
    const monShort = MONTH_SHORTS[Number(moStr) - 1] ?? '';
    days.push({
      index: i,
      iso,
      short: DAY_SHORTS[i],
      num,
      label: `${num} ${monShort}`,
      today: iso === todayISO,
    });
  }
  const [first, last] = [days[0], days[6]];
  const [yFirst, yLast] = [first.iso.slice(0, 4), last.iso.slice(0, 4)];
  const weekRangeLabel = `${first.label}${yFirst === yLast ? '' : `, ${yFirst}`} – ${last.label}, ${yLast}`;
  return { days, weekRangeLabel };
}

function shortTimeRange(startHour: number, durationHours: number): string {
  const fmt = (h: number) => formatHourLabel(h).replace(/ (AM|PM)$/, '');
  return `${fmt(startHour)}–${fmt(startHour + durationHours)}`;
}

/** "9:00 – 10:00 AM", or "11:00 AM – 12:00 PM" when the ends differ in AM/PM, as the design writes times. */
function fullTimeRange(startHour: number, durationHours: number): string {
  const from = formatHourLabel(startHour);
  const to = formatHourLabel(startHour + durationHours);
  const shared = from.slice(-2) === to.slice(-2);
  return `${shared ? from.slice(0, -3) : from} – ${to}`;
}

/**
 * An upcoming session as the design names it: what it is ("Class (School)" makes "O-Level Mathematics
 * Class") or who it is with ("(Adam K.)" makes "Private Tutoring – Adam K."); any other note stays off.
 */
function upcomingTitle(title: string, subtitle: string): string {
  const sub = subtitle.trim();
  const whole = /^\((.+)\)$/.exec(sub);
  if (whole) return `${title} – ${whole[1]}`;
  const kind = /^(\S+)\s+\([^()]+\)$/.exec(sub);
  return kind ? `${title} ${kind[1]}` : title;
}

function formatWhen(startsAtISO: string, durationMinutes: number): string {
  const p = kampalaParts(startsAtISO);
  const [, mStr, dStr] = p.dateISO.split('-');
  const day = DAY_SHORTS[p.dayOfWeek];
  const mon = MONTH_SHORTS[Number(mStr) - 1] ?? '';
  return `${day}, ${Number(dStr)} ${mon} • ${fullTimeRange(p.hour, durationMinutes / 60)}`;
}

/** Maps GET /api/v1/teacher/calendar/ into the standardized TeacherCalendarData view model. */
/**
 * The earliest slot that can still be booked in the week shown: from now in this week, none in a week gone
 * by (day 7), anything in a week to come.
 */
function earliestSlotIn(weekStartISO: string, now: Date): { day: number; hour: number } | undefined {
  const p = kampalaParts(now.toISOString());
  const weekEndISO = addDaysISO(weekStartISO, 7);
  if (p.dateISO < weekStartISO) return undefined;
  if (p.dateISO >= weekEndISO) return { day: 7, hour: 0 };
  return { day: p.dayOfWeek, hour: p.hour };
}

export function calendarFromApi(api: ApiTeacherCalendar, now: Date = new Date()): TeacherCalendarData {
  const { days, weekRangeLabel } = buildWeekDays(api.week_start, api.today);
  const dayIndexByISO = new Map(days.map((d) => [d.iso, d.index]));

  const events: CalendarEvent[] = [];
  for (const ev of api.events) {
    const parts = kampalaParts(ev.starts_at);
    const dayIdx = dayIndexByISO.get(parts.dateISO) ?? parts.dayOfWeek;
    const durHours = ev.duration_minutes / 60;
    const cat = ev.category as CalendarCategory;
    events.push({
      id: ev.id,
      eventId: ev.event_id,
      source: ev.source,
      editable: ev.editable,
      weekly: ev.weekly,
      meetingLink: ev.meeting_link,
      startsAtISO: ev.starts_at,
      day: dayIdx,
      start: parts.hour,
      duration: durHours,
      timeLabel: shortTimeRange(parts.hour, durHours),
      phoneTime: fullTimeRange(parts.hour, durHours),
      title: ev.title,
      subtitle: ev.subtitle || undefined,
      phoneTitle: ev.subtitle ? `${ev.title} ${ev.subtitle}` : ev.title,
      category: cat,
      icon: KNOWN_ICONS.has(ev.icon) ? (ev.icon as IconName) : (CATEGORY_MAP[cat]?.icon ?? 'calendar'),
      live: ev.live ? { session: ev.live.session, title: ev.live.title, className: ev.live.class_name, learners: ev.live.learners } : undefined,
    });
  }

  return {
    weekStartISO: api.week_start,
    todayISO: api.today,
    earliestSlot: earliestSlotIn(api.week_start, now),
    weekRangeLabel,
    days,
    settings: {
      availableNow: api.settings.available_now,
      timezone: api.settings.timezone,
      sessionMinutes: api.settings.session_minutes,
      dailyHours: api.settings.daily_hours,
      bufferMinutes: api.settings.buffer_minutes,
    },
    events,
    classes: api.classes,
    upcoming: api.upcoming.map((u) => ({
      id: u.id,
      title: upcomingTitle(u.title, u.subtitle),
      when: formatWhen(u.starts_at, u.duration_minutes),
      category: u.category as CalendarCategory,
      meetingLink: u.meeting_link,
    })),
    meetingLinks: api.meeting_links.map((m) => ({
      id: m.id,
      label: m.label,
      url: m.url,
      active: m.active,
    })),
    recurringRules: api.recurring_rules.map((r) => ({
      id: String(r.id),
      title: r.title,
      schedule: r.schedule,
      category: r.category as CalendarCategory,
    })),
  };
}

/** Shape accepted from mock/teacher-calendar.ts without importing mock directly. */
export interface SampleCalendarInput {
  availableNow: boolean;
  timezone: string;
  availability: { duration: string; daily: string; buffer: string };
  events: readonly {
    id: string;
    day: number;
    start: number;
    duration: number;
    timeLabel: string;
    title: string;
    subtitle?: string;
    phoneTitle?: string;
    phoneTime?: string;
    category: CalendarCategory;
    icon: IconName;
  }[];
  upcoming: readonly { id: string; title: string; when: string; category: CalendarCategory }[];
  meetingLinks: readonly { id: string; label: string; url: string; active: boolean }[];
  recurringRules: readonly { id: string; title: string; schedule: string; category: CalendarCategory }[];
}

function parseMins(raw: string, fallback: number): number {
  if (/^no\b/i.test(raw.trim())) return 0;
  const m = /(\d+)/.exec(raw);
  return m ? Number(m[1]) : fallback;
}

/** Maps the design build's sample teacherCalendar into TeacherCalendarData. */
export function calendarFromSample(sample: SampleCalendarInput): TeacherCalendarData {
  const weekStartISO = '2026-10-26';
  const todayISO = '2026-10-29';
  const { days, weekRangeLabel } = buildWeekDays(weekStartISO, todayISO);
  return {
    weekStartISO,
    todayISO,
    weekRangeLabel,
    days,
    settings: {
      availableNow: sample.availableNow,
      timezone: sample.timezone,
      sessionMinutes: parseMins(sample.availability.duration, 15),
      dailyHours: sample.availability.daily,
      bufferMinutes: parseMins(sample.availability.buffer, 5),
    },
    events: sample.events.map((ev) => ({
      id: ev.id,
      eventId: null,
      source: 'calendar',
      editable: true,
      weekly: ev.category === 'school',
      meetingLink: ev.category === 'tutoring' ? 'https://maple.school/live/sarah-tutoring' : '',
      startsAtISO: buildStartISO(weekStartISO, ev.day, ev.start),
      day: ev.day,
      start: ev.start,
      duration: ev.duration,
      timeLabel: ev.timeLabel,
      phoneTime: ev.phoneTime ?? fullTimeRange(ev.start, ev.duration),
      title: ev.title,
      subtitle: ev.subtitle,
      phoneTitle: ev.phoneTitle ?? ev.title,
      category: ev.category,
      icon: ev.icon,
    })),
    upcoming: sample.upcoming.map((u) => ({
      id: u.id,
      title: u.title,
      when: u.when,
      category: u.category,
      meetingLink: '',
    })),
    meetingLinks: sample.meetingLinks,
    recurringRules: sample.recurringRules,
    classes: [],
  };
}
