/**
 * The library's Skill Tree and exam readiness (Edwin's audit, P2): from the learner's mastery report, each subject's
 * skills mastered, weakest first, and the separate exam readiness measure, so the learner sees where to read next.
 */
import type { MasteryIntelligence, SubjectMatrixRow } from '@/lib/mastery/mastery';

import { skillsSummary } from './readiness';

const row = (over: Partial<SubjectMatrixRow>): SubjectMatrixRow => ({
  subject_key: 'math',
  subject_name: 'Mathematics',
  academic_class: 'S3',
  assignment_mastery_pct: null,
  exercise_mastery_pct: null,
  past_paper_mastery_pct: null,
  overall_mastery_pct: null,
  evidence_coverage_pct: 0,
  total_skills: 10,
  mastered_skills: 5,
  developing_skills: 0,
  unassessed_skills: 0,
  incomplete_evidence_skills: 0,
  practical_verified_count: 0,
  practical_required_count: 0,
  status: 'developing',
  next_recommended_topic: '',
  ...over,
});

const report = (over: Partial<MasteryIntelligence> = {}): MasteryIntelligence =>
  ({
    learner_id: '1',
    policy: { policy_id: 'p', version: 1, assignment_weight: 0, exercise_weight: 0, past_paper_weight: 0, assignment_mastery_threshold: 0, past_paper_mastery_threshold: 0, overall_mastery_threshold: 0 },
    subject_matrix: [],
    topics: [],
    skills: [],
    learning_gaps: [],
    recommendations: [],
    weekly_priorities: [],
    achievements: [],
    ...over,
  }) as MasteryIntelligence;

const readiness = {
  level: 'progressing_well',
  label: 'Progressing well',
  past_paper_pass_rate_pct: 66.7,
  topic_coverage_pct: 91.7,
  practical_readiness_pct: null,
  authentic_papers_passed: 4,
  topic_sets_passed: 6,
  summary: 'Steady examination progress; keep closing remaining topic-specific past-paper gaps.',
};

describe('skillsSummary', () => {
  test('nothing to show without a report, or with no skills and no readiness', () => {
    expect(skillsSummary(undefined, [])).toBeUndefined();
    expect(skillsSummary(report(), ['Mathematics'])).toBeUndefined();
    expect(skillsSummary(report({ subject_matrix: [row({ total_skills: 0, mastered_skills: 0 })] }), ['Mathematics'])).toBeUndefined();
  });

  test('subjects come weakest first, with skills mastered, the next topic and whether the library has books in them', () => {
    const s = skillsSummary(
      report({
        subject_matrix: [
          row({ subject_key: 'math', subject_name: 'Mathematics', mastered_skills: 8, total_skills: 10, next_recommended_topic: 'Vectors' }),
          row({ subject_key: 'chem', subject_name: 'Chemistry', mastered_skills: 2, total_skills: 10 }),
          row({ subject_key: 'art', subject_name: 'Art and Design', mastered_skills: 5, total_skills: 10 }),
        ],
      }),
      ['mathematics', 'Chemistry'],
    );
    expect(s?.subjects).toEqual([
      { key: 'chem', name: 'Chemistry', mastered: 2, total: 10, next: '', inLibrary: true },
      { key: 'art', name: 'Art and Design', mastered: 5, total: 10, next: '', inLibrary: false },
      { key: 'math', name: 'Mathematics', mastered: 8, total: 10, next: 'Vectors', inLibrary: true },
    ]);
    expect(s?.readiness).toBeUndefined();
  });

  test('exam readiness carries its own label, summary, topic coverage and past-paper pass rate, rounded', () => {
    const s = skillsSummary(report({ indicators: { examination_readiness: readiness } as MasteryIntelligence['indicators'] }), []);
    expect(s?.readiness).toEqual({ label: 'Progressing well', summary: readiness.summary, coverage: 92, passRate: 67 });
    expect(s?.subjects).toEqual([]);
  });

  test('the stored snapshot served while the service catches up has skills only, so subjects are counted from them', () => {
    const skill = (subject_key: string, subject_name: string, status: string) => ({ skill_id: `${subject_key}-${status}`, subject_key, subject_name, status }) as unknown as MasteryIntelligence['skills'][number];
    const s = skillsSummary(
      report({
        analytics_pending: true,
        skills: [
          skill('bio', 'Biology', 'mastered'),
          skill('bio', 'Biology', 'developing'),
          skill('bio', 'Biology', 'not_yet_assessed'),
          skill('chem', 'Chemistry', 'mastered'),
          // A snapshot skill without its subject's name is left out rather than shown by its key.
          skill('subject-9', '', 'mastered'),
        ],
      }),
      ['Biology'],
    );
    expect(s?.subjects).toEqual([
      { key: 'bio', name: 'Biology', mastered: 1, total: 3, next: '', inLibrary: true },
      { key: 'chem', name: 'Chemistry', mastered: 1, total: 1, next: '', inLibrary: false },
    ]);
  });

  test('at most six subjects', () => {
    const many = Array.from({ length: 9 }, (_, i) => row({ subject_key: `s${i}`, subject_name: `Subject ${i}`, mastered_skills: i }));
    expect(skillsSummary(report({ subject_matrix: many }), [])?.subjects).toHaveLength(6);
  });
});
