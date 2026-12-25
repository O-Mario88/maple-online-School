/** Turns the API's tutors, bookings and wallet into what the Classes hub draws. */
import type { components } from '@/lib/api/schema';
import { schoolDay, timeOfDay, whenLabel } from '@/lib/format/dates';

export type ApiTutor = components['schemas']['Tutor'];
export type ApiBooking = components['schemas']['TutorBooking'];
export type ApiOpenTutoring = components['schemas']['OpenTutoringSession'];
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

/** A booking as a row on the schedule. */
export interface BookedSession {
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
  /** The tutor's meeting room, once the place is paid for. */
  link?: string;
  remindItem?: string;
  /** Tutoring at a time the teacher set, rather than help now. */
  scheduled?: boolean;
  /** A place not paid for yet: due, or waiting for the payer to approve it on their phone. */
  payment?: { booking: number; state: 'due' | 'waiting' };
}

/** A booking with its time set (a request waits for the tutor to schedule it). */
export type TimedBooking = ApiBooking & { starts_at: string; ends_at: string };

/** Places not paid for yet: what each says, and whether there is something to pay or only to wait for. */
const UNPAID: Readonly<Record<string, { context: string; state: 'due' | 'waiting' }>> = {
  invited: { context: 'Your teacher added you • Pay to confirm', state: 'due' },
  payment_failed: { context: 'The payment didn’t go through', state: 'due' },
  awaiting_payment: { context: 'Approve the payment on your phone', state: 'waiting' },
};

/** The sessions that belong on the schedule: booked or done, and places to pay for before they start. */
export function onSchedule(bookings: readonly ApiBooking[], now: Date): TimedBooking[] {
  return bookings.filter(
    (b): b is TimedBooking =>
      b.status !== 'cancelled' && b.status !== 'requested' && b.starts_at != null && b.ends_at != null && (!(b.status in UNPAID) || new Date(b.starts_at) > now),
  );
}

const CONTEXT: Readonly<Record<ApiBooking['kind'], string>> = { rescue: 'Instant Tutor', request: 'Tutoring', slot: '1-on-1 tutoring', group: 'Group tutoring' };

/** A booking as a row on the schedule, on Kampala's day and clock: a rescue, tutoring at a set time, or tutoring a parent booked. */
export function bookingSession(b: TimedBooking): BookedSession {
  const byParent = b.payer !== 0 && b.payer !== b.learner;
  const rescue = b.kind === 'rescue' && !byParent;
  const unpaid = UNPAID[b.status];
  return {
    id: `${rescue ? 'rescue' : 'tutoring'}-${b.id}`,
    day: schoolDay(b.starts_at),
    start: timeOfDay(b.starts_at),
    end: timeOfDay(b.ends_at),
    kind: 'tutor',
    title: rescue ? `Homework Rescue: ${b.subject}` : `Tutoring: ${b.subject}`,
    short: rescue ? `Rescue: ${b.subject}` : `Tutoring: ${b.subject}`,
    teacher: b.tutor_name,
    context: unpaid ? unpaid.context : `${byParent ? 'Booked by your parent' : CONTEXT[b.kind]} • ${b.minutes} min`,
    icon: subjectIcon(b.subject),
    ...(rescue ? {} : { scheduled: true }),
    ...(unpaid ? { payment: { booking: b.id, state: unpaid.state } } : { link: b.meeting_link, ...(rescue ? {} : { remindItem: `tutoring:${b.id}` }) }),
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
