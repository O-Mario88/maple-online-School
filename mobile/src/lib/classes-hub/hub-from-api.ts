/** Builds the classes hub from the API's live classes, bootcamps, tutors, rescues and Study Credits. */
import type { Picture } from '@/components/picture';
import { apiLink } from '@/lib/api/api-url';
import { type ApiBootcamp, type ApiBootcampSession, campSession, hubCamp } from '@/lib/bootcamps/from-api';
import { schoolDay, timeOfDay } from '@/lib/format/dates';
import type { components } from '@/lib/api/schema';
import { addDays } from '@/lib/live-hub';
import type { LiveSession } from '@/lib/lessons/live';
import type { ApiStudyCredits } from '@/lib/study-credits/queries';
import { type ApiBooking, type ApiOpenTutoring, type ApiTutor, bookingSession, hubTutor, onSchedule, subjectIcon } from '@/lib/tutoring/from-api';

import { type ClassesHub, HUB_COPY, type HubLiveClass, type HubSession, NOW_ART, SUBJECT_ART, TEACHER_ART } from './hub';

/** Today's and coming classes shown as cards. */
const LIVE_CARDS = 4;
/** The bootcamp panel: the learner's furthest ongoing bootcamp and the next one they could join. */
const CAMP_ROWS = 2;
/** "This week" offers: the days after today, up to a week ahead. */
const WEEK_DAYS = 7;
/** Tutoring sessions among them, the recommended ones first; every one is under Instant Tutors on its day. */
const WEEK_OFFERS = 3;
/** A rescue's length when no tutor is free to say. */
const DEFAULT_RESCUE_MINUTES = 15;

export interface HubThumbs {
  math: Picture;
  english: Picture;
  science: Picture;
  general: Picture;
}

export type ApiOpenClass = components['schemas']['OpenClass'];
export type { ApiOpenTutoring };

export interface HubInput {
  now: Date;
  apiBase: string;
  hero: Picture;
  thumbs: HubThumbs;
  live: readonly LiveSession[];
  campSessions: readonly ApiBootcampSession[];
  camps: readonly ApiBootcamp[];
  tutors: readonly ApiTutor[];
  bookings: readonly ApiBooking[];
  /** The learner's Study Credits, which pay for bootcamps (the hub's wallet). */
  /** Null for someone without Study Credits, such as a teacher. */
  credits: ApiStudyCredits | null;
  openClasses: readonly ApiOpenClass[];
  /** Tutoring sessions teachers opened that the learner can enrol in, the recommended ones first. */
  openTutoring: readonly ApiOpenTutoring[];
  /** The items the learner has reminders for ("live:12"). */
  reminders: readonly string[];
  /** The learner's curriculum and class from their academic context ("Uganda CBC", "S3"), when they have one. */
  curriculum?: { name: string; grade: string } | null;
}

/** A curriculum's short name, as the designs write it next to a class: "Uganda CBC" is "CBC". */
const shortName = (curriculum: string) => curriculum.trim().split(/\s+/).pop() ?? '';
const GRADE_WORDS: Readonly<Record<string, string>> = { S: 'Senior', P: 'Primary', G: 'Grade' };
/** A class's full name: "S3" is "Senior 3". */
function gradeName(grade: string): string {
  const m = /^([A-Z])(\d+)$/.exec(grade);
  return m && GRADE_WORDS[m[1]] ? `${GRADE_WORDS[m[1]]} ${m[2]}` : grade;
}

/** The school day's periods the learner's classes run on, as the title and subtitle name them; none without any. */
function timetableCopy(scheduled: readonly Scheduled[], curriculum: HubInput['curriculum']) {
  const onPeriod = scheduled.find((s) => s.period != null);
  if (!onPeriod || !curriculum) return HUB_COPY;
  const short = shortName(curriculum.name);
  const minutes = onPeriod.duration_minutes;
  return {
    title: `Live Classes & ${short} Timetable`,
    sub: `${gradeName(curriculum.grade)} ${curriculum.name} ${minutes}-minute lesson periods, practical double periods, bootcamps and 1-on-1 tutors.`,
    phoneSub: `${curriculum.grade} ${short} ${minutes}-min lesson periods and 1-on-1 tutors.`,
  };
}

/** Where a school class sits: its lesson period on the learner's timetable, else just a school class. */
function classContext(s: Scheduled, curriculum: HubInput['curriculum']): string {
  if (s.period == null || !curriculum) return 'School Class';
  return `${[s.level, shortName(curriculum.name)].filter(Boolean).join(' ')} · Period ${s.period} (${s.duration_minutes} min)`;
}

type Scheduled = LiveSession & { scheduled_start: string };

const isScheduled = (s: LiveSession): s is Scheduled => s.scheduled_start != null && s.status !== 'cancelled';
/** When a class is over: as planned, or sooner where its teacher ended it. */
const endOf = (s: Scheduled) => {
  const planned = new Date(s.scheduled_start).getTime() + s.duration_minutes * 60_000;
  return new Date(s.ended_at ? Math.min(planned, new Date(s.ended_at).getTime()) : planned);
};
/** The class's level and subject, as the designs name a lesson: "S3 Mathematics". */
const classOf = (s: LiveSession) => [s.level, s.subject].filter(Boolean).join(' ');
const fullTitle = (s: LiveSession) => (s.subject ? `${classOf(s)} · ${s.title}` : s.title);

function schoolSession(s: Scheduled, { curriculum, apiBase }: Pick<HubInput, 'curriculum' | 'apiBase'>): HubSession {
  return {
    id: `live-${s.id}`,
    day: schoolDay(s.scheduled_start),
    start: timeOfDay(s.scheduled_start),
    end: timeOfDay(endOf(s)),
    kind: 'school',
    title: fullTitle(s),
    short: s.short_title || fullTitle(s),
    teacher: s.hostName,
    context: classContext(s, curriculum),
    icon: subjectIcon(s.subject),
    recording: s.replay_url != null || s.recorded_lesson != null,
    recordedLesson: s.recorded_lesson,
    replayUrl: s.replay_url && apiLink(s.replay_url, apiBase),
    liveId: s.id,
    remindItem: `live:${s.id}`,
  };
}

function thumbFor(subject: string, thumbs: HubThumbs): Picture {
  const icon = subjectIcon(subject);
  return icon === 'math' || icon === 'english' || icon === 'science' ? thumbs[icon] : thumbs.general;
}

function liveCard(s: Scheduled, thumbs: HubThumbs): HubLiveClass {
  return {
    id: `live-${s.id}`,
    subject: classOf(s) || 'Class',
    title: s.title,
    day: schoolDay(s.scheduled_start),
    start: timeOfDay(s.scheduled_start),
    end: timeOfDay(endOf(s)),
    teacher: s.hostName,
    face: TEACHER_ART,
    thumb: thumbFor(s.subject, thumbs),
    liveId: s.id,
    remindItem: `live:${s.id}`,
  };
}

const openEnd = (c: ApiOpenClass) => new Date(c.ends_at);

function openCard(c: ApiOpenClass, input: HubInput): HubLiveClass {
  return {
    id: `open-${c.id}`,
    subject: c.subject,
    title: c.title,
    day: schoolDay(c.starts_at),
    start: timeOfDay(c.starts_at),
    end: timeOfDay(c.ends_at),
    teacher: c.host_name,
    face: c.photo_url ? { uri: input.apiBase + c.photo_url } : TEACHER_ART,
    thumb: c.class_photo_url ? { uri: input.apiBase + c.class_photo_url } : thumbFor(c.subject, input.thumbs),
    ...(c.domain ? { domain: c.domain } : {}),
    openId: c.id,
    remindItem: `open:${c.id}`,
  };
}

/** An open class as a row on the schedule or in "this week": help sessions sit with the tutors. */
function openSession(c: ApiOpenClass): HubSession {
  return {
    id: `open-${c.id}`,
    day: schoolDay(c.starts_at),
    start: timeOfDay(c.starts_at),
    end: timeOfDay(c.ends_at),
    kind: c.kind === 'help' ? 'tutor' : 'school',
    title: c.title,
    short: c.short_title || c.title,
    teacher: c.host_name,
    context: c.kind === 'help' ? 'Live Session' : 'Open Class',
    icon: subjectIcon(c.subject),
    openId: c.id,
    remindItem: `open:${c.id}`,
  };
}

/** A tutoring session on offer: enrolling in it books a place. */
function offerSession(o: ApiOpenTutoring, input: HubInput): HubSession {
  const icon = subjectIcon(o.subject);
  const seats = `${o.seats_left} ${o.seats_left === 1 ? 'seat' : 'seats'} left`;
  return {
    id: `offer-${o.id}`,
    day: schoolDay(o.starts_at),
    start: timeOfDay(o.starts_at),
    end: timeOfDay(o.ends_at),
    kind: 'tutor',
    title: o.title,
    short: o.title,
    teacher: o.tutor_name,
    context: o.mode === 'group' ? `Group tutoring • ${seats}` : '1-on-1 tutoring',
    icon,
    offer: {
      tutor: o.tutor,
      mode: o.mode,
      startsAt: o.starts_at,
      priceUGX: o.price_minor,
      minutes: o.minutes,
      subject: o.subject,
      photo: o.photo_url ? { uri: input.apiBase + o.photo_url } : SUBJECT_ART[icon],
      recommended: o.recommended,
    },
  };
}

const byStart = (a: { day: string; start: string }, b: { day: string; start: string }) => (a.day + a.start).localeCompare(b.day + b.start);

/**
 * The learner's furthest ongoing bootcamp, then the ones they booked that haven't started, then ones
 * starting soon that they aren't in.
 */
function campRows(camps: readonly ApiBootcamp[]): ApiBootcamp[] {
  const soonest = (a: ApiBootcamp, b: ApiBootcamp) => a.starts_on.localeCompare(b.starts_on);
  const ongoing = camps.filter((b) => b.enrolled && b.status === 'ongoing').sort((a, b) => b.done - a.done);
  const booked = camps.filter((b) => b.enrolled && b.status === 'upcoming').sort(soonest);
  const next = camps.filter((b) => !b.enrolled && b.status === 'upcoming').sort(soonest);
  return [...ongoing.slice(0, 1), ...booked, ...next].slice(0, CAMP_ROWS);
}

/**
 * Open classes first, those at the learner's own class levels (their school classes') before the rest, soonest
 * first, topped up with the learner's school live classes.
 */
function liveCards(input: HubInput, scheduled: readonly Scheduled[]): HubLiveClass[] {
  const levels = new Set(scheduled.map((s) => s.level).filter(Boolean));
  const elsewhere = (c: ApiOpenClass) => (levels.has(c.level) ? 0 : 1);
  const open = input.openClasses
    .filter((c) => c.kind === 'class' && openEnd(c) > input.now)
    .sort((a, b) => elsewhere(a) - elsewhere(b))
    .slice(0, LIVE_CARDS)
    .map((c) => openCard(c, input));
  const school = scheduled
    .filter((s) => endOf(s) > input.now)
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start))
    .map((s) => liveCard(s, input.thumbs));
  return [...open, ...school].slice(0, LIVE_CARDS);
}

export function hubFromApi(input: HubInput): ClassesHub {
  const today = schoolDay(input.now);
  const weekAhead = addDays(today, WEEK_DAYS);
  const scheduled = input.live.filter(isScheduled);
  const liveClasses = liveCards(input, scheduled);
  const carded = new Set(liveClasses.map((c) => c.id));
  // Open classes in the next seven days, after today, to add to the calendar.
  const openThisWeek = input.openClasses.map(openSession).filter((x) => !carded.has(x.id) && x.day > today && x.day <= weekAhead);
  const offered = new Set(openThisWeek.map((x) => x.id));
  const offers = input.openTutoring.map((o) => offerSession(o, input));
  // With tutoring to enrol in: the recommended sessions before the rest, then everything in the order it starts.
  const tutoringThisWeek = [...offers.filter((x) => x.offer?.recommended), ...offers.filter((x) => !x.offer?.recommended)].filter((x) => x.day <= weekAhead).slice(0, WEEK_OFFERS);
  const thisWeek = tutoringThisWeek.length > 0 ? [...openThisWeek, ...tutoringThisWeek].sort(byStart) : openThisWeek;
  const sessions: HubSession[] = [
    ...scheduled.map((s) => schoolSession(s, input)),
    ...input.campSessions.map(campSession).map((x) => ({ ...x, remindItem: `camp:${x.sessionId}` })),
    ...onSchedule(input.bookings, input.now).map(bookingSession),
    ...input.openClasses.filter((c) => c.saved).map(openSession).filter((x) => !offered.has(x.id)),
  ].sort(byStart);
  const reminded = new Set(input.reminders);
  const remindable: { id: string; remindItem?: string }[] = [...sessions, ...thisWeek, ...liveClasses];
  const tutors = input.tutors.map((t) => {
    const card = hubTutor(t, input.apiBase);
    return { ...card, photo: card.photo ?? SUBJECT_ART[card.icon] };
  });
  return {
    ...timetableCopy(scheduled, input.curriculum),
    now: { day: schoolDay(input.now), time: timeOfDay(input.now) },
    hero: input.hero,
    nowIcon: NOW_ART,
    icons: SUBJECT_ART,
    sessions,
    thisWeek,
    offers,
    liveClasses,
    added: input.openClasses.filter((c) => c.saved && offered.has(`open-${c.id}`)).map((c) => `open-${c.id}`),
    reminded: [...new Set(remindable.filter((x) => x.remindItem && reminded.has(x.remindItem)).map((x) => x.id))],
    tutors,
    sessionMinutes: input.tutors[0]?.minutes ?? DEFAULT_RESCUE_MINUTES,
    walletUGX: input.credits?.balance_ugx ?? 0,
    bootcamps: campRows(input.camps).map((b) => {
      const row = hubCamp(b);
      return { ...row, icon: SUBJECT_ART[row.icon] };
    }),
  };
}
