/**
 * The rules of Maple Command's teacher verification queue (/command/trust-queue): the tabs and their
 * counts, which applications each lists, the search, and the documents checklist each row shows. Every
 * figure is counted from the applications the API returns; nothing is estimated.
 */
import type { CheckState } from '@/features/command/kit/CmdParts';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';

import { countryName } from '../public/for-teachers/apply/application';
import type { QueueStatus } from './teacher-applications-api';

export type Summary = components['schemas']['TeacherApplicationSummary'];
export type QueueTabKey = 'all' | QueueStatus;
/** Each status's list, or undefined while it loads. */
export type QueueLists = Readonly<Record<QueueStatus, readonly Summary[] | undefined>>;

export const QUEUE_TABS: readonly { key: QueueTabKey; label: string; tone: Tone }[] = [
  { key: 'all', label: 'All Applications', tone: 'blue' },
  { key: 'submitted', label: 'Waiting for Review', tone: 'orange' },
  { key: 'approved', label: 'Approved', tone: 'green' },
  { key: 'declined', label: 'Declined', tone: 'red' },
];

export const STATUS_PILL: Readonly<Record<Summary['status'], { label: string; tone: Tone }>> = {
  draft: { label: 'Draft', tone: 'grey' },
  submitted: { label: 'Waiting', tone: 'orange' },
  approved: { label: 'Approved', tone: 'green' },
  declined: { label: 'Declined', tone: 'red' },
};

const STATUSES: readonly QueueStatus[] = ['submitted', 'approved', 'declined'];
const sentAt = (r: Summary) => (r.submitted_at ? Date.parse(r.submitted_at) : 0);

export function queueCounts(lists: QueueLists): Record<QueueTabKey, number> {
  const [submitted, approved, declined] = STATUSES.map((s) => lists[s]?.length ?? 0);
  return { all: submitted + approved + declined, submitted, approved, declined };
}

/** The applications a tab lists: one status as the API orders it, or every one, newest sent first. */
export function rowsFor(tab: QueueTabKey, lists: QueueLists): readonly Summary[] {
  if (tab !== 'all') return lists[tab] ?? [];
  return STATUSES.flatMap((s) => lists[s] ?? []).sort((a, b) => sentAt(b) - sentAt(a));
}

/** Whether a row matches the search: its name, email, a subject or its country's name. */
export function matchesQuery(row: Summary, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const fields = [row.full_name, row.email, ...row.subjects, row.country ? countryName(row.country) : ''];
  return fields.some((f) => f.toLowerCase().includes(q));
}

/** The documents a row carries, ticked when uploaded: the government ID and an academic certificate are needed, a teaching license is optional. */
export function documentChecks(kinds: readonly string[]): { state: CheckState; text: string }[] {
  const has = (kind: string) => kinds.includes(kind);
  return [
    has('government_id') ? { state: 'ok', text: 'Government ID' } : { state: 'fail', text: 'No government ID' },
    has('academic') ? { state: 'ok', text: 'Academic certificate' } : { state: 'fail', text: 'No academic certificate' },
    has('teaching_license') ? { state: 'ok', text: 'Teaching license' } : { state: 'warn', text: 'No teaching license' },
  ];
}

export const dayOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const timeOf = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');
