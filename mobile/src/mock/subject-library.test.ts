/**
 * The design build's progress for the sample learner counts only what the sample holds: Mathematics' three lessons
 * (one watched) and two books, and its one Activity of Integration. The sample curriculum has no outcomes, so nothing
 * is assessed, recommended or evidenced, and no curriculum is named.
 */
import type { LearnerProgress, SubjectProgressPage } from '@/lib/curriculum/progress';

import { subjectLibraryResponse } from './subject-library';

async function get<T>(path: string): Promise<T> {
  const res = subjectLibraryResponse(path);
  if (!res) throw new Error(`No sample answer for ${path}`);
  expect(res.status).toBe(200);
  return (await res.json()) as T;
}

describe('the sample learner’s progress', () => {
  it('counts the sample’s lessons, books and activity, and nothing assessed', async () => {
    const p = await get<LearnerProgress>('/api/v1/learner/progress/');
    const maths = p.subjects[0];
    expect(maths.subject.name).toBe('Mathematics');
    expect(maths.coverage).toEqual({ done: 1, of: 5 });
    expect(maths.activities).toEqual({ done: 0, of: 1 });
    expect(p.subjects.every((s) => s.outcomes.of === 0 && s.practice.of === 0)).toBe(true);
    expect(p.subjects.slice(1).every((s) => s.coverage.of === 0 && s.activities.of === 0)).toBe(true);
    expect([p.curriculum, ...p.subjects.map((s) => s.curriculum)].every((c) => c === '')).toBe(true);
    expect(p.recommendations).toEqual([]);
    expect(p.skills).toEqual([]);
    expect(p.to_do.map((t) => t.title)).toEqual(['Sharing the borehole water fairly']);
  });

  it('opens Mathematics by its topics, with no outcomes on them', async () => {
    const page = await get<SubjectProgressPage>('/api/v1/learner/progress/subjects/class-12/');
    expect(page.topics.map((t) => [t.name, t.coverage])).toEqual([
      ['Fractions', { done: 1, of: 2 }],
      ['Decimals', { done: 0, of: 2 }],
      ['Measurement', { done: 0, of: 1 }],
    ]);
    expect(page.topics.flatMap((t) => t.learning_outcomes)).toEqual([]);
  });

  it('has no portfolio work and refuses a subject that is not hers', async () => {
    expect(await get<{ entries: unknown[] }>('/api/v1/learner/portfolio/')).toEqual({ entries: [] });
    // Without this the whole Portfolio view fell over in the design build.
    expect(await get<{ learners: unknown[] }>('/api/v1/learner/co-curricular/')).toEqual({ can_join: false, learners: [] });
    expect(subjectLibraryResponse('/api/v1/learner/progress/subjects/class-99/')?.status).toBe(404);
  });
});
