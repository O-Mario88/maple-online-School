/** Turns the API's bootcamps and their sessions into what the Classes hub draws. */
import type { components } from '@/lib/api/schema';
import { MONTH_SHORT, schoolDay, timeOfDay } from '@/lib/format/dates';
import { type HubIcon, subjectIcon } from '@/lib/tutoring/from-api';

export type ApiBootcamp = components['schemas']['Bootcamp'];
export type ApiBootcampSession = components['schemas']['BootcampSession'];

export interface HubCamp {
  id: string;
  title: string;
  /** Under way or finished: the label and progress bar. */
  status?: 'Ongoing' | 'Completed';
  done?: number;
  total?: number;
  /** Not started: when it starts and what it includes. */
  starts?: string;
  meta?: string;
  icon: HubIcon;
  slug: string;
}

/** "2 Nov 2026" from a YYYY-MM-DD day. */
function dayWithYear(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}

export function hubCamp(b: ApiBootcamp): HubCamp {
  const head = { id: String(b.id), title: b.title };
  const tail = { icon: subjectIcon(b.subject), slug: b.slug };
  if (b.status === 'upcoming') {
    const sessions = `${b.total} ${b.total === 1 ? 'session' : 'sessions'}`;
    return { ...head, starts: `Starts ${dayWithYear(b.starts_on)}`, meta: b.certificate ? `${sessions} • With certificates` : sessions, ...tail };
  }
  return { ...head, status: b.status === 'ongoing' ? 'Ongoing' : 'Completed', done: b.done, total: b.total, ...tail };
}

export interface CampSession {
  id: string;
  /** The API's session id, for joining, and its bootcamp's. */
  sessionId: number;
  campId: string;
  day: string;
  start: string;
  end: string;
  kind: 'bootcamp';
  title: string;
  short: string;
  teacher: string;
  context: string;
  icon: HubIcon;
  attended: boolean;
  recording: boolean;
  replayUrl: string | null;
}

/** A bootcamp session as a row on the schedule, on Kampala's day and clock. */
export function campSession(s: ApiBootcampSession): CampSession {
  return {
    id: `camp-${s.id}`,
    sessionId: s.id,
    campId: String(s.bootcamp),
    day: schoolDay(s.starts_at),
    start: timeOfDay(s.starts_at),
    end: timeOfDay(s.ends_at),
    kind: 'bootcamp',
    title: s.title === s.bootcamp_title ? s.title : `${s.bootcamp_title}: ${s.title}`,
    short: s.short || s.bootcamp_title,
    teacher: s.host_name,
    context: s.detail || 'Enrolled Bootcamp',
    icon: subjectIcon(s.subject),
    attended: s.attended,
    recording: s.replay_url != null,
    replayUrl: s.replay_url,
  };
}
