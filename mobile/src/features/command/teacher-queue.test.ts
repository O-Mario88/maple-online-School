/**
 * The teacher verification queue's rules: which applications each tab lists, its counts, the search, and
 * the documents checklist a row shows.
 */
import type { components } from '@/lib/api/schema';

import { documentChecks, matchesQuery, type QueueLists, queueCounts, rowsFor } from './teacher-queue';

type Summary = components['schemas']['TeacherApplicationSummary'];

const row = (user: number, patch: Partial<Summary> = {}): Summary => ({
  user,
  full_name: `Teacher ${user}`,
  email: `t${user}@example.com`,
  status: 'submitted',
  subjects: ['Mathematics'],
  levels: ['a_level'],
  country: 'UG',
  photo_url: null,
  documents: ['academic', 'government_id'],
  submitted_at: '2026-12-01T09:00:00Z',
  decided_at: null,
  ...patch,
});

const LISTS: QueueLists = {
  submitted: [row(1), row(2, { submitted_at: '2026-12-03T09:00:00Z' })],
  approved: [row(3, { status: 'approved', submitted_at: '2026-11-20T09:00:00Z' })],
  declined: [row(4, { status: 'declined', submitted_at: '2026-12-02T09:00:00Z' })],
};

describe('the teacher verification queue', () => {
  it('counts every tab from the applications Maple holds', () => {
    expect(queueCounts(LISTS)).toEqual({ all: 4, submitted: 2, approved: 1, declined: 1 });
  });

  it('lists every application under All, newest sent first, and one status under each other tab', () => {
    expect(rowsFor('all', LISTS).map((r) => r.user)).toEqual([2, 4, 1, 3]);
    expect(rowsFor('submitted', LISTS).map((r) => r.user)).toEqual([1, 2]);
    expect(rowsFor('declined', LISTS).map((r) => r.user)).toEqual([4]);
  });

  it('lists nothing while a list is still loading', () => {
    expect(queueCounts({ submitted: undefined, approved: [], declined: [] }).all).toBe(0);
    expect(rowsFor('all', { submitted: undefined, approved: undefined, declined: undefined })).toEqual([]);
  });

  it('finds an applicant by name, email, subject or country name, ignoring case', () => {
    const grace = row(9, { full_name: 'Grace Nakato', email: 'grace@example.com', subjects: ['Biology'], country: 'KE' });
    expect(matchesQuery(grace, '')).toBe(true);
    expect(matchesQuery(grace, 'nakato')).toBe(true);
    expect(matchesQuery(grace, 'GRACE@')).toBe(true);
    expect(matchesQuery(grace, 'biology')).toBe(true);
    expect(matchesQuery(grace, 'kenya')).toBe(true);
    expect(matchesQuery(grace, 'physics')).toBe(false);
  });

  it('checks the documents a row carries: the ID and certificate are needed, the license is optional', () => {
    expect(documentChecks(['academic', 'government_id', 'teaching_license'])).toEqual([
      { state: 'ok', text: 'Government ID' },
      { state: 'ok', text: 'Academic certificate' },
      { state: 'ok', text: 'Teaching license' },
    ]);
    expect(documentChecks([])).toEqual([
      { state: 'fail', text: 'No government ID' },
      { state: 'fail', text: 'No academic certificate' },
      { state: 'warn', text: 'No teaching license' },
    ]);
  });
});
