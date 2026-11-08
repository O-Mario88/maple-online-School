/** Turns the API's tutors, rescue bookings and wallet into what the Classes hub draws. */
import type { components } from '@/lib/api/schema';
import { schoolDay, timeOfDay } from '@/lib/format/dates';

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

/** A booked rescue as a row on the schedule, on Kampala's day and clock. */
export function rescueSession(b: ApiBooking): RescueSession {
  return {
    id: `rescue-${b.id}`,
    day: schoolDay(b.starts_at),
    start: timeOfDay(b.starts_at),
    end: timeOfDay(b.ends_at),
    kind: 'tutor',
    title: `Homework Rescue: ${b.subject}`,
    short: `Rescue: ${b.subject}`,
    teacher: b.tutor_name,
    context: `Instant Tutor • ${b.minutes} min`,
    icon: subjectIcon(b.subject),
    link: b.meeting_link,
  };
}

/** Money is whole shillings throughout Maple. */
export function walletShillings(w: ApiWallet): number {
  return w.balance_minor;
}
