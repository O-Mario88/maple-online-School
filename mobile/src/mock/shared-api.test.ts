/**
 * The design build's sample API answers marks and messages in the real API's shape: a learner's subject marks are
 * graded by the API's own scale (api/internal/reports/bands.go), a class's marks are that class's learners, and a
 * conversation carries its category, folders and read state, which a change keeps for the visit.
 */
import type { ApiSettlements } from '@/features/command/settlements/settlements-model';
import type { AlignmentLevelPage } from '@/lib/curriculum/alignment';
import type { ThreadSummary } from '@/lib/messages/queries';
import type { SubjectMark } from '@/lib/reports/queries';

import { learnerDashboard } from './learner-dashboard';
import { mockApiFetch, setActiveDemoAccount } from './shared';

/** The API's lower-secondary scale, highest first. */
const BANDS: readonly [number, string, string][] = [
  [90, 'A*', 'Outstanding'],
  [80, 'A', 'Excellent'],
  [70, 'B', 'Very Good'],
  [60, 'C', 'Good'],
  [50, 'D', 'Moderate'],
  [40, 'E', 'Basic'],
  [30, 'F', 'Below Average'],
  [0, 'G', 'Ungraded'],
];

const band = (total: number) => BANDS.find(([min]) => total >= min) ?? BANDS[BANDS.length - 1];

async function list<T>(path: string): Promise<T[]> {
  const res = await mockApiFetch(path);
  expect(res.status).toBe(200);
  return ((await res.json()) as { results: T[] }).results;
}

describe('the sample API', () => {
  beforeEach(() => setActiveDemoAccount('parent'));
  afterAll(() => setActiveDemoAccount('student'));

  it('grades the learner’s subject marks by the API’s scale', async () => {
    const marks = await list<SubjectMark>('/api/v1/grading/subjects/');
    expect(marks.length).toBeGreaterThan(0);
    for (const m of marks) {
      const total = Number(m.formative_score) + Number(m.summative_score);
      expect(Number(m.total_score)).toBe(total);
      const [, grade, descriptor] = band(total);
      expect([m.class_title, m.grade_letter, m.descriptor]).toEqual([m.class_title, grade, descriptor]);
    }
  });

  it('answers a class’s marks with that class’s learners', async () => {
    const marks = await list<SubjectMark>('/api/v1/grading/subjects/?class=1');
    expect(marks.length).toBeGreaterThan(1);
    expect(marks.every((m) => m.assigned_class === 1)).toBe(true);
    expect(new Set(marks.map((m) => m.student)).size).toBe(marks.length);
  });

  it('gives each conversation its category and folders, and keeps a change for the visit', async () => {
    const threads = await list<ThreadSummary>('/api/v1/messages/threads/');
    expect(threads.every((t) => typeof t.category === 'string' && typeof t.starred === 'boolean' && typeof t.archived === 'boolean')).toBe(true);
    const first = threads[0];
    const res = await mockApiFetch(`/api/v1/messages/threads/${first.id}/state/`, { method: 'PATCH', body: JSON.stringify({ starred: !first.starred }) });
    expect(res.status).toBe(200);
    const again = (await list<ThreadSummary>('/api/v1/messages/threads/')).find((t) => t.id === first.id);
    expect(again?.starred).toBe(!first.starred);
  });

  it('names classes the way Maple does', async () => {
    const threads = await list<ThreadSummary>('/api/v1/messages/threads/');
    expect(threads.some((t) => /Form \d/.test(t.class_name ?? ''))).toBe(false);
  });

  it('gives the learner the notifications and conversations the design database holds for Daniel', async () => {
    setActiveDemoAccount('student');
    const inbox = await list<{ title: string; read_at: string | null }>('/api/v1/inbox/');
    expect(inbox.slice(0, learnerDashboard.notices.length).map((n) => n.title)).toEqual(learnerDashboard.notices.map((n) => n.title));
    const summary = (await (await mockApiFetch('/api/v1/inbox/summary/')).json()) as { unread: number };
    expect(summary.unread).toBe(inbox.filter((n) => n.read_at === null).length);
    expect(summary.unread).toBe(5);
    expect(await list<ThreadSummary>('/api/v1/messages/threads/')).toEqual([]);
  });

  it('answers Command’s Settlements with the mockup’s December batches', async () => {
    const res = await mockApiFetch('/api/v1/command/settlements/?month=2026-12');
    expect(res.status).toBe(200);
    const page = (await res.json()) as ApiSettlements;
    expect(page.batches.map((b) => b.reference)).toContain('ST-1042');
    expect(page.batches).toHaveLength(12);
    expect(page.batches.reduce((sum, b) => sum + b.gross, 0)).toBe(125_000_000);
  });

  it('answers Command’s Curriculum review with a level and its resources', async () => {
    const res = await mockApiFetch('/api/v1/curriculum/alignment/levels/1/?page=1');
    expect(res.status).toBe(200);
    const page = (await res.json()) as AlignmentLevelPage;
    expect(page.level.name).toBe('Primary');
    expect(page.resources).toHaveLength(page.total);
  });
});

