/** Turns the API's tutors, rescue bookings and wallet into what the Classes hub draws. */
import type { components } from '@/lib/api/schema';
import { schoolDay, timeOfDay, whenLabel } from '@/lib/format/dates';

export type ApiTutor = components['schemas']['Tutor'];
export type ApiBooking = components['schemas']['TutorBooking'];
export type ApiWallet = components['schemas']['Wallet'];

/** The subject icons the hub draws (the same keys as the sample's). */
export type HubIcon = 'math' | 'english' | 'science' | 'qa' | 'ict' | 'paper';

const ICONS: readonly [RegExp, HubIcon][] = [
  [/math/i, 'math'],
  [/english|literature/i, 'english'],
  [/science|biology|chemistry|physics/i, 'science'],
  [/ict|computer/i, 'ict'],
];

export function subjectIcon(subject: string): HubIcon {
  return ICONS.find(([re]) => re.test(subject))?.[1] ?? 'qa';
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
  /** The tutor's photo from the API, or null when they have none. */
  photo: { uri: string } | null;
  icon: HubIcon;
}

export function hubTutor(t: ApiTutor, apiBase: string): HubTutor {
  return {
    id: String(t.id),
    name: t.name,
    subject: t.subject,
    short: t.short || t.subject,
    rating: t.rating,
    reviews: t.reviews,
    levels: t.levels,
    priceUGX: t.price_minor,
    photo: t.photo_url ? { uri: apiBase + t.photo_url } : null,
    icon: subjectIcon(t.subject),
  };
}

export interface RescueSession {
  id: string;
  day: string;
  start: string;
  end: string;
  kind: 'tutor';
  title: string;
  short: string;
  teacher: string;
  context: string;
  icon: HubIcon;
  /** The tutor's meeting room. */
  link: string;
}

/** A booking with its time set (a request waits for the tutor to schedule it). */
export type TimedBooking = ApiBooking & { starts_at: string; ends_at: string };

/** The sessions that belong on the schedule: booked or done, with their time set. */
export function onSchedule(bookings: readonly ApiBooking[]): TimedBooking[] {
  return bookings.filter((b): b is TimedBooking => b.status !== 'cancelled' && b.status !== 'requested' && b.starts_at != null && b.ends_at != null);
}

/** A booked session as a row on the schedule, on Kampala's day and clock: a rescue, or tutoring a parent booked. */
export function rescueSession(b: TimedBooking): RescueSession {
  const byParent = b.payer !== 0 && b.payer !== b.learner;
  return {
    id: `rescue-${b.id}`,
    day: schoolDay(b.starts_at),
    start: timeOfDay(b.starts_at),
    end: timeOfDay(b.ends_at),
    kind: 'tutor',
    title: byParent ? `Tutoring: ${b.subject}` : `Homework Rescue: ${b.subject}`,
    short: byParent ? `Tutoring: ${b.subject}` : `Rescue: ${b.subject}`,
    teacher: b.tutor_name,
    context: byParent ? `Booked by your parent • ${b.minutes} min` : `Instant Tutor • ${b.minutes} min`,
    icon: subjectIcon(b.subject),
    link: b.meeting_link,
  };
}

/** Where a session a parent paid for stands, in the parent's words. */
export function paidSessionStatus(b: ApiBooking): string {
  switch (b.status) {
    case 'requested':
      return `Waiting for ${b.tutor_name} to set a time`;
    case 'cancelled':
      return `${b.tutor_name} couldn’t take it · refunded in full`;
    case 'done':
      return 'Done';
    default:
      return b.starts_at ? `Booked for ${whenLabel(b.starts_at)}` : 'Booked';
  }
}

/** Money is whole shillings throughout Maple. */
export function walletShillings(w: ApiWallet): number {
  return w.balance_minor;
}
