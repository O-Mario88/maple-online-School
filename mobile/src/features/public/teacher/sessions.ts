/**
 * The sessions a teacher's page lists (Edwin's mockup, 18 Dec 2026): when each starts, in East Africa Time, and
 * Register. Registering for a group tutoring session books its time through checkout, paid by mobile money; a
 * live class is free and is added to the learner's calendar. A design build only marks the row registered.
 */
import { router } from 'expo-router';
import { useState } from 'react';

import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from '@/lib/toast';

import { signInFirst } from '../shorts/engagement';
import type { UpcomingSession } from './types';

/** East Africa Time is three hours ahead of UTC all year. */
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const NOON = 12;

/** A session's date badge and start time in East Africa Time: { month: 'DEC', day: '19', time: '4:00 PM EAT' }. */
export function sessionWhen(startsAt: string): { month: string; day: string; time: string } {
  const at = new Date(Date.parse(startsAt) + EAT_OFFSET_MS);
  const hours = at.getUTCHours();
  const hour12 = hours % NOON === 0 ? NOON : hours % NOON;
  const minutes = String(at.getUTCMinutes()).padStart(2, '0');
  return {
    month: MONTHS[at.getUTCMonth()].toUpperCase(),
    day: String(at.getUTCDate()),
    time: `${hour12}:${minutes} ${hours < NOON ? 'AM' : 'PM'} EAT`,
  };
}

/** "December 2026" for a day key such as 2026-12-19; empty where the key is not a date. */
export function monthOf(dayKey: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(dayKey);
  return m ? `${FULL_MONTHS[Number(m[2]) - 1]} ${m[1]}` : '';
}

/** The day of the month for a day key such as 2026-12-19, else the date as the day shows it ("Dec 19" → "19"). */
export function dayNumber(dayKey: string, date: string): string {
  const m = /^\d{4}-\d{2}-(\d{2})$/.exec(dayKey);
  return m ? String(Number(m[1])) : (date.split(' ').pop() ?? date);
}

/** Register for the page's sessions; `registered` holds the keys registered here. */
export function useRegister(handle: string, live: boolean) {
  const { status } = useAuth();
  const [registered, setRegistered] = useState<readonly string[]>([]);
  const mark = (key: string) => setRegistered((r) => (r.includes(key) ? r : [...r, key]));

  const register = async (u: UpcomingSession) => {
    if (u.kind === 'group') {
      if (live) router.push({ pathname: '/checkout', params: { teacher: handle, mode: 'group', at: u.startsAt } });
      else router.push('/checkout');
      return;
    }
    if (!live || u.id == null) {
      mark(u.key);
      return;
    }
    if (status !== 'signedIn') {
      signInFirst();
      return;
    }
    const { error } = await api.PUT('/api/v1/open-classes/{id}/save/', { params: { path: { id: u.id } } });
    if (error) {
      toast(error.detail ?? "We couldn't register you for this class. Please try again.");
      return;
    }
    mark(u.key);
    toast(`${u.title} is in your calendar.`);
  };
  return { registered, register };
}
