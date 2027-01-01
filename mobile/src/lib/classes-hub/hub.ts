/**
 * The Live Classes & Tutoring hub's data: the learner's schedule (school classes, bootcamp sessions
 * and tutor rescues), today's live classes, tutors free now, their bootcamps and wallet. The sample
 * build fills it from the design's records; real builds build it from the API (hub-from-api.ts).
 */
import { iconArt, type Picture } from '@/components/picture';
import type { Domain } from '@/lib/cbc';
import type { Engagement } from '@/lib/engagement';
import type { SessionKind } from '@/lib/live-hub';
import type { HubIcon } from '@/lib/tutoring/from-api';

export type { HubIcon };

/** A tutoring session a teacher scheduled and opened, which the learner can enrol in. */
export interface HubOffer {
  tutor: number;
  mode: 'one' | 'group';
  /** The instant it starts, which books it. */
  startsAt: string;
  priceUGX: number;
  minutes: number;
  subject: string;
  photo: Picture;
  /** The learner's own teacher runs it, or it is in a subject they study. */
  recommended: boolean;
}

export interface HubSession {
  id: string;
  day: string;
  start: string;
  end: string;
  kind: SessionKind;
  title: string;
  /** The phone's shorter title. */
  short: string;
  teacher: string;
  context: string;
  icon: HubIcon;
  attended?: boolean;
  recording?: boolean;
  /** The recording's uploader (the teacher), views, rating, likes and comments. */
  replay?: Engagement;
  /** Real builds: the meeting room, the replay, and the bootcamp session to join through the API. */
  link?: string;
  replayUrl?: string | null;
  /** The lesson whose page plays the recording for a learner, where their place is kept. */
  recordedLesson?: number | null;
  sessionId?: number;
  campId?: string;
  /** An open class's id, for joining and adding to the calendar. */
  openId?: number;
  /** A school live session's id: joining asks the API for its room link at the time. */
  liveId?: number;
  /** What a reminder is for ("live:12"), when one can be set. */
  remindItem?: string;
  /** Tutoring at a time the teacher set, rather than help now. */
  scheduled?: boolean;
  /** A place not paid for yet: due, or waiting for the payer to approve it on their phone. */
  payment?: { booking: number; state: 'due' | 'waiting' };
  /** On offer, not on the schedule: enrolling books it. */
  offer?: HubOffer;
}

export interface HubLiveClass {
  id: string;
  subject: string;
  title: string;
  day: string;
  start: string;
  end: string;
  teacher: string;
  face: Picture;
  thumb: Picture;
  /** The learning domain, when the class has one. */
  domain?: Domain;
  link?: string;
  openId?: number;
  liveId?: number;
  remindItem?: string;
}

export interface HubTutor {
  id: string;
  name: string;
  subject: string;
  short: string;
  rating: number;
  reviews: number;
  levels: string;
  priceUGX: number;
  photo: Picture;
  icon: HubIcon;
}

export interface HubCampRow {
  id: string;
  title: string;
  status?: string;
  done?: number;
  total?: number;
  starts?: string;
  meta?: string;
  icon: Picture;
  slug: string;
}

export interface ClassesHub {
  now: { day: string; time: string };
  title: string;
  sub: string;
  phoneSub: string;
  hero: Picture;
  nowIcon: Picture;
  icons: Record<HubIcon, Picture>;
  sessions: HubSession[];
  /** Sessions on offer this week that the learner can add to their calendar. */
  thisWeek: HubSession[];
  /** Every tutoring session open to the learner, on its day under Instant Tutors. */
  offers?: HubSession[];
  liveClasses: HubLiveClass[];
  tutors: HubTutor[];
  sessionMinutes: number;
  walletUGX: number;
  bootcamps: HubCampRow[];
  /** Real builds: the "this week" sessions already on the calendar, and the sessions with a reminder set. */
  added?: string[];
  reminded?: string[];
}

export const HUB_COPY = {
  title: 'Live Classes & Tutoring',
  sub: 'Join live classes, expert bootcamps, or get instant help from verified tutors.',
  phoneSub: 'Join live classes or get instant 1-on-1 help.',
} as const;

/** Each subject's icon tile (the same glyphs and tones as the design's icon crops). */
export const SUBJECT_ART: Record<HubIcon, Picture> = {
  math: iconArt('calculator', 'blue'),
  english: iconArt('book', 'green'),
  science: iconArt('flask', 'teal'),
  qa: iconArt('help', 'amber'),
  ict: iconArt('screen', 'blue'),
  paper: iconArt('doc', 'slate'),
};

export const NOW_ART: Picture = iconArt('live', 'red');
export const TEACHER_ART: Picture = iconArt('person', 'slate');
