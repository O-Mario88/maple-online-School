import type { LearnerProjectItem, ProjectView } from '../subjects/project';

import { setProjects, withFull } from './projects-live';

const item = (over: Partial<LearnerProjectItem>): LearnerProjectItem =>
  ({
    id: 7, title: 'School garden layout', framing: 'Project Work', origin: 'school', status: 'published', type: 'research', grouping: 'group', weeks: 1,
    due_at: '2026-12-30T17:00:00+03:00', team_status: '', milestones: 2, handed_in: 0, outcomes_verified: true,
    subject_key: 'class-49', subject_name: 'Mathematics', level_name: 'S1', ...over,
  }) as LearnerProjectItem;
const NOW = new Date('2026-12-25T12:00:00+03:00');

describe('the projects set in a learner’s subjects', () => {
  test('one not begun is upcoming and opens where its work is done', () => {
    const [p] = setProjects([item({})], 0, NOW);
    expect(p).toMatchObject({ id: 'class-49-7', status: 'upcoming', progress: 0, level: 'Senior 1', subject: 'Mathematics', work: { key: 'class-49', project: 7 } });
    expect(p.date).toContain('Due');
  });

  test('progress is what was handed in, the final report counted beside the milestones', () => {
    const at = (over: Partial<LearnerProjectItem>) => setProjects([item(over)], 0, NOW)[0];
    expect(at({ team_status: 'active', handed_in: 1 })).toMatchObject({ status: 'in_progress', progress: 1 / 3 });
    expect(at({ team_status: 'final_submitted', handed_in: 2 })).toMatchObject({ status: 'in_progress', progress: 1, date: 'Handed in. Your teacher marks it next.' });
    expect(at({ team_status: 'completed', handed_in: 2 })).toMatchObject({ status: 'completed', progress: 1 });
    expect(at({ due_at: '2026-12-20T17:00:00+03:00' }).status).toBe('attention');
    expect(at({ due_at: '2026-12-20T17:00:00+03:00', team_status: 'final_submitted' }).status).toBe('in_progress');
  });

  test('beside a board of their own come the projects a school set and those begun', () => {
    const list = [item({}), item({ id: 8, origin: 'maple' }), item({ id: 9, origin: 'maple', team_status: 'active' })];
    expect(setProjects(list, 0, NOW)).toHaveLength(3);
    expect(setProjects(list, 4, NOW).map((p) => p.work?.project)).toEqual([9, 7]);
    expect(setProjects(list, 0, NOW).map((p) => p.work?.project)).toEqual([9, 7, 8]);
  });

  test('once opened it tells the milestones, the outcomes and the skills it carries', () => {
    const view = {
      activity: {
        scenario: 'Plan the garden.', supporting_info: 'It is 12 m long.', expected_output: 'A drawing to scale.', materials: 'Paper and a ruler.',
        outcomes: [{ id: 1, description: 'Draw to scale.', topic: 2 }],
        elements: [{ id: 5, kind: 'generic_skill', code: 'critical-thinking', name: '' }, { id: 23, kind: 'cross_cutting_issue', code: 'health', name: '' }],
        rubric: { criteria: [{ id: 3, name: 'Uses a scale', evidence: 'The drawing' }] },
        project: { driving_question: 'What fits?', objectives: ['Measure the plot.'], milestones: [{ id: 1, position: 1, title: 'Measure' }, { id: 2, position: 2, title: 'Draw' }] },
      },
      team: { status: 'active', work: [{ milestone_id: 1, status: 'accepted' }], reviews: [{ stage: 'milestone', feedback: 'Good measuring.', reviewer_name: 'Mr Kato', created_at: '2026-12-24T10:00:00Z' }] },
    } as unknown as ProjectView;
    const full = withFull(setProjects([item({ team_status: 'active' })], 0, NOW)[0], view);
    expect(full.tasks.map((t) => [t.title, t.state])).toEqual([['Measure', 'done'], ['Draw', 'todo'], ['Hand in the final report', 'todo']]);
    expect(full).toMatchObject({ description: 'Plan the garden. It is 12 m long.', skills: ['critical'], outcomes: ['Draw to scale.'], criteria: [{ name: 'Uses a scale', evidence: 'The drawing' }], materials: 'Paper and a ruler.' });
    expect(full.instructions).toEqual(['What fits?', 'Measure the plot.', 'A drawing to scale.']);
  });
});
