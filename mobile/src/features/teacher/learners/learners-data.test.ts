import { bandOf } from '@/lib/bands';
import { masteryHeatmap } from '@/mock/teacher-learners';

import {
  buildMatrixCsv,
  filterStudents,
  fromApi,
  fromMock,
  initialsOf,
  lowestCompetencies,
  scoreTier,
} from './learners-data';

describe('teacher learners data helpers', () => {
  it('colours a score by the bands every page reads a result by', () => {
    expect(scoreTier(null)).toBe('none');
    expect(scoreTier(92)).toBe('darkGreen');
    expect(scoreTier(74)).toBe('lightGreen');
    expect(scoreTier(65)).toBe('yellow');
    expect(scoreTier(56)).toBe('yellow');
    expect(scoreTier(48)).toBe('red');
  });

  it('labels every sample learner as the server would', () => {
    const { students, competencies, overallAvg } = fromMock(masteryHeatmap);
    const mean = (values: readonly (number | null)[]) => Math.round(values.reduce<number>((sum, v) => sum + (v ?? 0), 0) / values.length);
    for (const st of students) {
      const low = Math.min(...st.scores.map((v) => v ?? 100));
      const again = bandOf(st.overall) === 'reteach' || bandOf(low) === 'reteach';
      expect([st.name, st.overall, st.status]).toEqual([st.name, mean(st.scores), again ? 'at_risk' : bandOf(st.overall) === 'practice' ? 'needs_support' : 'on_track']);
    }
    expect(competencies.map((c) => c.avg)).toEqual(competencies.map((_, i) => mean(students.map((st) => st.scores[i]))));
    expect(overallAvg).toBe(mean(students.map((st) => st.overall)));
  });

  it('extracts initials cleanly', () => {
    expect(initialsOf('Amina K.')).toBe('AK');
    expect(initialsOf('Daniel')).toBe('DA');
    expect(initialsOf('')).toBe('?');
  });

  it('converts API payload, filters students, finds lowest competencies, and exports CSV', () => {
    const vm = fromApi({
      cohorts: [{ id: 1, title: 'O-Level Mathematics', term: 'Term 3', color_key: 'blue', student_count: 2, recorded: true }],
      active_cohort: { id: 1, title: 'O-Level Mathematics', term: 'Term 3', color_key: 'blue', student_count: 2, recorded: true },
      kpis: { total: 2, on_track: 1, needs_support: 0, at_risk: 1, no_data: 0 },
      overall_avg: 72,
      competencies: [
        { id: 10, slug: 'alg', label: 'Number & Algebra', avg: 80, avg_tone: 'green', position: 0 },
        { id: 11, slug: 'trig', label: 'Trigonometry', avg: 64, avg_tone: 'red', position: 1 },
      ],
      students: [
        {
          id: 101,
          name: 'Amina K.',
          email: 'amina@maple.test',
          avatar_url: '/api/v1/site/images/a.jpg',
          scores: [92, 84],
          so_far: [false, false],
          overall: 88,
          status: 'on_track',
          weakest_competency: 'Trigonometry',
          gaps: [],
          pack: null,
        },
        {
          id: 102,
          name: 'David M.',
          email: 'david@maple.test',
          avatar_url: '',
          scores: [68, 44],
          so_far: [false, false],
          overall: 56,
          status: 'at_risk',
          weakest_competency: 'Trigonometry',
          pack: { topic_id: 11, topic: 'Trigonometry', video: '', video_minutes: 0, exercise: 'Heights', questions: 3 },
          gaps: [
            {
              topic_id: 11,
              topic: 'Trigonometry',
              summary: 'Below the standard.',
              outcomes: [{ outcome: 'Finds a height', level: 'developing', work: 'Flagpole', at: '2027-02-10T08:00:00Z' }],
            },
          ],
        },
      ],
      interventions: [],
      groups: [],
      classes: [{ id: 5, title: 'Mathematics', grade_level: 'S1', subject: 'Mathematics', school: 'Hill School', term: 'Term 1' }],
      term: 'Term 1',
    });

    expect(vm.activeCohort?.recorded).toBe(true);
    expect(vm.students[1].pack).toEqual({ topicId: 11, topic: 'Trigonometry', video: '', videoMinutes: 0, exercise: 'Heights', questions: 3 });
    expect(vm.term).toBe('Term 1');
    expect(vm.students[1].gaps[0]).toMatchObject({ topicId: 11, outcomes: [{ outcome: 'Finds a height', work: 'Flagpole' }] });

    expect(filterStudents(vm.students, '', 'at_risk').map((s) => s.name)).toEqual(['David M.']);
    expect(filterStudents(vm.students, 'amina', 'all').map((s) => s.name)).toEqual(['Amina K.']);
    expect(lowestCompetencies(vm.competencies, 1)[0]?.label).toBe('Trigonometry');

    const csv = buildMatrixCsv(vm);
    expect(csv).toContain('Student,Number & Algebra,Trigonometry,Overall (%),Status');
    expect(csv).toContain('David M.,68,44,56,At Risk');
  });
});
