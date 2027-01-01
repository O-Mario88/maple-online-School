/** The learner's recorded live lessons as the page draws them, and what they can ask for. */
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';
import { dayParts } from '@/lib/live-hub';

import { clock } from './videoLessons';

export type Recording = components['schemas']['LiveRecording'];
export type RecordingsPage = components['schemas']['LiveRecordings'];

export interface RecordingsAsked {
  words: string;
  /** "" for every subject. */
  subject: string;
  /** Only the classes of this many last days; 0 for all. */
  days: number;
  page: number;
}

export const EVERYTHING: RecordingsAsked = { words: '', subject: '', days: 0, page: 1 };
export const narrowed = (a: RecordingsAsked) => a.words.trim() !== '' || a.subject !== '' || a.days > 0;

const HOUR_MIN = 60;

/** "40 min", "1 h 18 min". */
export function lengthLabel(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(min / HOUR_MIN);
  if (!h) return `${min} min`;
  return min % HOUR_MIN ? `${h} h ${min % HOUR_MIN} min` : `${h} h`;
}

/** "Wed 30 Dec 2026", the day at the school. */
export function heldOn(iso: string): string {
  const day = schoolDay(iso);
  return `${dayParts(day).long} ${day.slice(0, 4)}`;
}

export type WatchState = 'gone' | 'new' | 'started' | 'watched';

export function watchState(r: Recording): WatchState {
  if (!r.available) return 'gone';
  if (r.done) return 'watched';
  return r.watched > 0 ? 'started' : 'new';
}

export const resumeAt = (r: Recording) => `Resume at ${clock(r.watched)}`;

const PAGE_SIZE = 20;
const DAY_MS = 86_400_000;

/** A design build's page of the sample's recordings, which are newest first: what the server answers for them. */
export function recordingsPage(all: readonly Recording[], asked: RecordingsAsked): RecordingsPage {
  const words = asked.words.trim().toLowerCase();
  const since = asked.days && all.length ? new Date(all[0].held_at).getTime() - asked.days * DAY_MS : 0;
  const found = all.filter((r) => (!asked.subject || r.subject === asked.subject) && new Date(r.held_at).getTime() >= since && `${r.title} ${r.subject} ${r.teacher}`.toLowerCase().includes(words));
  const from = (asked.page - 1) * PAGE_SIZE;
  return { recordings: found.slice(from, from + PAGE_SIZE), total: found.length, page: asked.page, page_size: PAGE_SIZE, subjects: [...new Set(all.map((r) => r.subject))].sort(), hero: null };
}

/** "1–20 of 34", or "0" when there are none. */
export function showing(p: Pick<RecordingsPage, 'page' | 'page_size' | 'total' | 'recordings'>): string {
  if (!p.recordings.length) return String(p.total);
  const from = (p.page - 1) * p.page_size + 1;
  return `${from}–${from + p.recordings.length - 1} of ${p.total}`;
}
