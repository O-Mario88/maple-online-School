/**
 * React Query hooks for Go's authoritative Python-backed Mastery Intelligence endpoints
 * (GET /api/v1/learner/mastery/ and /api/v1/learner/mastery/subjects/{key}/).
 */
import { useQuery } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';
import { mockData } from '@/lib/mock';

import type { ActivityDay, MasteryIntelligence } from './mastery';

/**
 * Authoritative Senior 3 Uganda NCDC Python-computed sample snapshot used ONLY in
 * EXPO_PUBLIC_MOCK_DATA=true preview builds (mirrors the exact Python engine output).
 */
const MOCK_INTELLIGENCE: MasteryIntelligence = {
  learner_id: '202',
  analytics_engine: 'python-deterministic-v1 (preview)',
  analytics_pending: false,
  policy: {
    policy_id: 'maple-uganda-ncdc-default',
    version: 1,
    assignment_weight: 0.4,
    exercise_weight: 0.3,
    past_paper_weight: 0.3,
    assignment_mastery_threshold: 80,
    past_paper_mastery_threshold: 70,
    overall_mastery_threshold: 85,
  },
  calculated_at: '2026-12-07T20:00:00Z',
  indicators: {
    learning_engagement: {
      active_study_days: 18,
      learning_sessions: 34,
      study_minutes: 860,
      videos_watched: 21,
      books_opened: 9,
      lessons_attended: 14,
      note: 'Engagement tracks study effort and never independently grants academic mastery.',
    },
    curriculum_coverage: {
      topics_explored: 14,
      total_topics: 18,
      coverage_pct: 77.8,
    },
    assessment_completion: {
      assignments_submitted: 19,
      assignments_required: 24,
      assignments_awaiting_marking: 2,
      assignments_qualifying: 17,
      exercises_completed: 27,
      exercises_required: 32,
      exercises_fully_passed: 23,
      past_papers_completed: 12,
      past_papers_required: 16,
      past_papers_passed: 10,
    },
    academic_mastery: {
      overall_pct: 70.6,
      mastered_skills: 5,
      total_skills: 12,
      assessed_coverage_pct: 91.7,
    },
    learning_improvement: {
      average_delta_pct: 12.4,
      improved_skills: 7,
    },
    examination_readiness: {
      level: 'progressing_well',
      label: 'Progressing well',
      past_paper_pass_rate_pct: 66.7,
      topic_coverage_pct: 91.7,
      practical_readiness_pct: 75,
      authentic_papers_passed: 4,
      topic_sets_passed: 6,
      summary: 'Steady UNEB UCE preparation; close Physics motion & Chemistry titration past-paper gaps.',
    },
  },
  subject_matrix: [
    {
      subject_key: 'mathematics',
      subject_name: 'Mathematics',
      academic_class: 'Senior 3',
      assignment_mastery_pct: 80,
      exercise_mastery_pct: 75,
      past_paper_mastery_pct: 66.7,
      overall_mastery_pct: 74.5,
      evidence_coverage_pct: 100,
      total_skills: 3,
      mastered_skills: 1,
      developing_skills: 1,
      unassessed_skills: 0,
      incomplete_evidence_skills: 0,
      practical_verified_count: 1,
      practical_required_count: 1,
      status: 'proficient',
      next_recommended_topic: 'Quadratic Equations',
    },
    {
      subject_key: 'physics',
      subject_name: 'Physics',
      academic_class: 'Senior 3',
      assignment_mastery_pct: 60,
      exercise_mastery_pct: 60,
      past_paper_mastery_pct: 53.3,
      overall_mastery_pct: 58,
      evidence_coverage_pct: 100,
      total_skills: 2,
      mastered_skills: 0,
      developing_skills: 2,
      unassessed_skills: 0,
      incomplete_evidence_skills: 0,
      practical_verified_count: 0,
      practical_required_count: 1,
      status: 'developing',
      next_recommended_topic: 'Linear & Non-Linear Motion',
    },
    {
      subject_key: 'chemistry',
      subject_name: 'Chemistry',
      academic_class: 'Senior 3',
      assignment_mastery_pct: 75,
      exercise_mastery_pct: 70,
      past_paper_mastery_pct: 63.3,
      overall_mastery_pct: 70,
      evidence_coverage_pct: 100,
      total_skills: 2,
      mastered_skills: 1,
      developing_skills: 1,
      unassessed_skills: 0,
      incomplete_evidence_skills: 0,
      practical_verified_count: 1,
      practical_required_count: 1,
      status: 'proficient',
      next_recommended_topic: 'Acids, Bases & Salts',
    },
    {
      subject_key: 'biology',
      subject_name: 'Biology',
      academic_class: 'Senior 3',
      assignment_mastery_pct: 90,
      exercise_mastery_pct: 90,
      past_paper_mastery_pct: 83.3,
      overall_mastery_pct: 88,
      evidence_coverage_pct: 100,
      total_skills: 3,
      mastered_skills: 3,
      developing_skills: 0,
      unassessed_skills: 0,
      incomplete_evidence_skills: 0,
      practical_verified_count: 2,
      practical_required_count: 2,
      status: 'mastered',
      next_recommended_topic: 'Respiration & Gaseous Exchange',
    },
    {
      subject_key: 'english',
      subject_name: 'English',
      academic_class: 'Senior 3',
      assignment_mastery_pct: 65,
      exercise_mastery_pct: 60,
      past_paper_mastery_pct: 60,
      overall_mastery_pct: 62,
      evidence_coverage_pct: 50,
      total_skills: 2,
      mastered_skills: 0,
      developing_skills: 1,
      unassessed_skills: 1,
      incomplete_evidence_skills: 0,
      practical_verified_count: 0,
      practical_required_count: 0,
      status: 'developing',
      next_recommended_topic: 'Formal Letters & Reports',
    },
  ],
  topics: [
    { topic_id: 't-math-quad', topic_name: 'Quadratic Equations', term: 'Term 1', subject_key: 'mathematics', total_skills: 2, assessed_skills: 2, mastered_skills: 0, assessed_coverage_pct: 100, weighted_mastery_score: 74.5, status: 'proficient' },
    { topic_id: 't-math-frac', topic_name: 'Fractions & Ratios', term: 'Term 1', subject_key: 'mathematics', total_skills: 1, assessed_skills: 1, mastered_skills: 1, assessed_coverage_pct: 100, weighted_mastery_score: 92, status: 'mastered' },
    { topic_id: 't-phy-motion', topic_name: 'Linear & Non-Linear Motion', term: 'Term 2', subject_key: 'physics', total_skills: 2, assessed_skills: 2, mastered_skills: 0, assessed_coverage_pct: 100, weighted_mastery_score: 58, status: 'developing' },
    { topic_id: 't-chem-acids', topic_name: 'Acids, Bases & Salts', term: 'Term 2', subject_key: 'chemistry', total_skills: 2, assessed_skills: 2, mastered_skills: 1, assessed_coverage_pct: 100, weighted_mastery_score: 70, status: 'proficient' },
    { topic_id: 't-bio-resp', topic_name: 'Respiration & Gaseous Exchange', term: 'Term 2', subject_key: 'biology', total_skills: 3, assessed_skills: 3, mastered_skills: 3, assessed_coverage_pct: 100, weighted_mastery_score: 88, status: 'mastered' },
    { topic_id: 't-eng-formal', topic_name: 'Formal Letters & Reports', term: 'Term 1', subject_key: 'english', total_skills: 2, assessed_skills: 1, mastered_skills: 0, assessed_coverage_pct: 50, weighted_mastery_score: 62, status: 'developing' },
  ],
  skills: [
    {
      learner_id: '202',
      skill_id: 's3-math-quadratics',
      subject_key: 'mathematics',
      subject_name: 'Mathematics',
      topic_id: 't-math-quad',
      topic_name: 'Quadratic Equations',
      term: 'Term 1',
      title: 'Solving Quadratic Equations',
      curriculum_version: '2020-revised',
      policy_id: 'maple-uganda-ncdc-default',
      policy_version: 1,
      assignments: { required: 5, published: 5, attempted: 5, completed: 5, awaiting_marking: 0, passed_ordinary: 5, qualifying_mastery: 4, optional_completed: 1, optional_qualifying: 1, mastery_pct: 80, completion_pct: 100, average_score_pct: 83 },
      exercises: { required: 8, published: 8, attempted: 8, completed: 8, awaiting_marking: 0, passed_ordinary: 8, qualifying_mastery: 6, optional_completed: 0, optional_qualifying: 0, mastery_pct: 75, completion_pct: 100, average_score_pct: 91 },
      past_papers: { required: 3, published: 3, attempted: 3, completed: 3, awaiting_marking: 0, passed_ordinary: 3, qualifying_mastery: 2, optional_completed: 0, optional_qualifying: 0, mastery_pct: 66.7, completion_pct: 100, average_score_pct: 74 },
      weighted_mastery_score: 74.5,
      display_mastery_pct: 75,
      status: 'proficient',
      evidence_sufficiency: 'insufficient',
      practical_required: false,
      practical_verified: true,
      qualification_reasons: [
        'Exercises: 6/8 fully passed independently (all required sets must be fully passed).',
        'Past papers: 2/3 passed at ≥70% (need 80%).',
      ],
      calculation_explanation: 'Assignments (4/5 = 80.0%) × 40% + Exercises (6/8 = 75.0%) × 30% + Past Papers (2/3 = 66.7%) × 30% = 74.5%.',
      source_evidence_ids: ['asg:m1', 'asg:m2', 'ex:m1', 'pp:uneb-2024-p1'],
      latest_evidence_date: '2026-12-06T14:20:00Z',
      calculated_at: '2026-12-07T20:00:00Z',
      recommended_next_action: 'Complete 2 remaining independent quadratic word-problem exercise sets with 100% accuracy',
      missed_concepts: ['Applying quadratic formula to area scenarios', 'Checking extraneous roots'],
    },
    {
      learner_id: '202',
      skill_id: 's3-phy-motion',
      subject_key: 'physics',
      subject_name: 'Physics',
      topic_id: 't-phy-motion',
      topic_name: 'Linear & Non-Linear Motion',
      term: 'Term 2',
      title: 'Velocity-Time Graphs & Kinematics',
      curriculum_version: '2020-revised',
      policy_id: 'maple-uganda-ncdc-default',
      policy_version: 1,
      assignments: { required: 5, published: 5, attempted: 4, completed: 4, awaiting_marking: 1, passed_ordinary: 3, qualifying_mastery: 3, optional_completed: 0, optional_qualifying: 0, mastery_pct: 60, completion_pct: 80, average_score_pct: 76 },
      exercises: { required: 5, published: 5, attempted: 4, completed: 4, awaiting_marking: 0, passed_ordinary: 4, qualifying_mastery: 3, optional_completed: 0, optional_qualifying: 0, mastery_pct: 60, completion_pct: 80, average_score_pct: 82 },
      past_papers: { required: 3, published: 3, attempted: 2, completed: 2, awaiting_marking: 0, passed_ordinary: 2, qualifying_mastery: 1.6, optional_completed: 0, optional_qualifying: 0, mastery_pct: 53.3, completion_pct: 66.7, average_score_pct: 66 },
      weighted_mastery_score: 58,
      display_mastery_pct: 58,
      status: 'developing',
      evidence_sufficiency: 'practical_unverified',
      practical_required: true,
      practical_verified: false,
      qualification_reasons: [
        'Required practical / Activity of Integration competency has not been verified by a teacher.',
        'Exercises: 3/5 fully passed independently.',
      ],
      calculation_explanation: 'Assignments (3/5 = 60.0%) × 40% + Exercises (3/5 = 60.0%) × 30% + Past Papers (53.3%) × 30% = 58.0%.',
      source_evidence_ids: ['asg:p1', 'ex:p2', 'pp:uneb-2023-phy'],
      latest_evidence_date: '2026-12-05T11:00:00Z',
      calculated_at: '2026-12-07T20:00:00Z',
      recommended_next_action: 'Complete verified ticker-timer practical investigation and independent acceleration exercises',
      missed_concepts: ['Area under velocity-time curve', 'SI unit conversion (km/h to m/s)'],
    },
    {
      learner_id: '202',
      skill_id: 's3-bio-respiration',
      subject_key: 'biology',
      subject_name: 'Biology',
      topic_id: 't-bio-resp',
      topic_name: 'Respiration & Gaseous Exchange',
      term: 'Term 2',
      title: 'Aerobic & Anaerobic Respiration',
      curriculum_version: '2020-revised',
      policy_id: 'maple-uganda-ncdc-default',
      policy_version: 1,
      assignments: { required: 4, published: 4, attempted: 4, completed: 4, awaiting_marking: 0, passed_ordinary: 4, qualifying_mastery: 4, optional_completed: 0, optional_qualifying: 0, mastery_pct: 90, completion_pct: 100, average_score_pct: 91 },
      exercises: { required: 4, published: 4, attempted: 4, completed: 4, awaiting_marking: 0, passed_ordinary: 4, qualifying_mastery: 4, optional_completed: 0, optional_qualifying: 0, mastery_pct: 90, completion_pct: 100, average_score_pct: 100 },
      past_papers: { required: 3, published: 3, attempted: 3, completed: 3, awaiting_marking: 0, passed_ordinary: 3, qualifying_mastery: 3, optional_completed: 0, optional_qualifying: 0, mastery_pct: 83.3, completion_pct: 100, average_score_pct: 86 },
      weighted_mastery_score: 88,
      display_mastery_pct: 88,
      status: 'mastered',
      evidence_sufficiency: 'sufficient',
      practical_required: true,
      practical_verified: true,
      qualification_reasons: [],
      calculation_explanation: 'Assignments (90.0%) × 40% + Exercises (90.0%) × 30% + Past Papers (83.3%) × 30% = 88.0%. All mastery & practical gates satisfied.',
      source_evidence_ids: ['asg:b1', 'ex:b1', 'pp:uneb-2024-bio', 'pr:bio-lab-1'],
      latest_evidence_date: '2026-12-07T09:15:00Z',
      calculated_at: '2026-12-07T20:00:00Z',
      recommended_next_action: 'Maintain mastery with periodic retention review',
      missed_concepts: [],
    },
  ],
  learning_gaps: [
    {
      gap_id: 'gap-prac-s3-phy-motion',
      skill_id: 's3-phy-motion',
      subject_key: 'physics',
      subject_name: 'Physics',
      topic_id: 't-phy-motion',
      topic_name: 'Linear & Non-Linear Motion',
      category: 'practical_competency_gap',
      severity: 'high',
      summary: 'Practical / Activity of Integration competency for Velocity-Time Graphs & Kinematics is not yet verified by a teacher.',
      supporting_evidence_ids: ['asg:p1', 'ex:p2'],
      prerequisite_recommendations: ['Basic Algebraic Rearrangement'],
    },
    {
      gap_id: 'gap-skill-s3-math-quadratics',
      skill_id: 's3-math-quadratics',
      subject_key: 'mathematics',
      subject_name: 'Mathematics',
      topic_id: 't-math-quad',
      topic_name: 'Quadratic Equations',
      category: 'calculation_accuracy_gap',
      severity: 'medium',
      summary: '2 of 8 required exercises in Solving Quadratic Equations had missed word-problem steps (not yet fully passed independently).',
      supporting_evidence_ids: ['ex:m1', 'pp:uneb-2024-p1'],
      prerequisite_recommendations: [],
    },
  ],
  recommendations: [
    {
      rec_id: 'rec-phy-motion',
      skill_id: 's3-phy-motion',
      subject_key: 'physics',
      subject_name: 'Physics',
      topic_id: 't-phy-motion',
      topic_name: 'Linear & Non-Linear Motion',
      priority: 1,
      why: 'Physics mastery is 58% with an unverified practical competency and 2 exercises still below 100% independent accuracy.',
      evidence_summary: 'Assignments 60% · Exercises 60% · Past Papers 53% · Practical unverified.',
      steps: [
        'Review Linear & Non-Linear Motion class notes in the A4 Reader',
        'Complete a fresh independent exercise set on velocity-time gradients (target 100%)',
        'Submit your verified practical / Activity of Integration write-up for teacher assessment',
      ],
      how_to_demonstrate_improvement: 'Pass all required exercise questions independently and obtain teacher practical verification.',
      primary_action: 'practical',
      estimated_minutes: 35,
    },
    {
      rec_id: 'rec-math-quad',
      skill_id: 's3-math-quadratics',
      subject_key: 'mathematics',
      subject_name: 'Mathematics',
      topic_id: 't-math-quad',
      topic_name: 'Quadratic Equations',
      priority: 2,
      why: 'You are proficient (74.5%) in Quadratic Equations — only 2 independent exercise sets and 1 past-paper set away from full Mastery.',
      evidence_summary: 'Assignments 4/5 (80%) · Exercises 6/8 (75%) · Past Papers 2/3 (67%).',
      steps: [
        'Review worked examples on applying the quadratic formula to real-life area scenarios',
        'Complete 2 independent applied exercise sets with 100% accuracy',
        'Attempt one UNEB-style quadratic past-paper question set (target ≥70%)',
      ],
      how_to_demonstrate_improvement: 'Achieve 100% on the remaining 2 exercise sets and ≥70% on a topic-mapped past paper.',
      primary_action: 'exercise',
      estimated_minutes: 25,
    },
  ],
  weekly_priorities: [
    {
      item_id: 'wp-1',
      skill_id: 's3-phy-motion',
      subject_key: 'physics',
      subject_name: 'Physics',
      topic_name: 'Linear & Non-Linear Motion',
      objective: 'Submit verified practical investigation and pass 2 independent motion exercises',
      action_type: 'practical',
      estimated_minutes: 35,
      priority: 'high',
      reason: 'Closes unverified practical competency gap in Physics.',
      counts_toward_mastery: true,
    },
    {
      item_id: 'wp-2',
      skill_id: 's3-math-quadratics',
      subject_key: 'mathematics',
      subject_name: 'Mathematics',
      topic_name: 'Quadratic Equations',
      objective: 'Pass 2 independent quadratic word-problem exercise sets (100% accuracy)',
      action_type: 'exercise',
      estimated_minutes: 25,
      priority: 'high',
      reason: 'Moves Mathematics from Proficient (74.5%) toward Mastered (≥85%).',
      counts_toward_mastery: true,
    },
  ],
  achievements: [
    {
      achievement_id: 'ach-skill-mastered-s3-bio',
      title: 'Skill Mastered: Aerobic & Anaerobic Respiration',
      category: 'competency_milestone',
      description: 'Met all assignment (≥80%), independent exercise (100%), past-paper (≥70%) and teacher-verified practical gates.',
      evidence_ids: ['asg:b1', 'ex:b1', 'pp:uneb-2024-bio', 'pr:bio-lab-1'],
      is_official_qualification: false,
    },
    {
      achievement_id: 'ach-first-past-paper',
      title: 'Past-Paper Readiness Milestone',
      category: 'maple_achievement',
      description: 'Successfully passed 4 authentic national past papers and 6 topic-specific sets at ≥70%.',
      evidence_ids: ['pp:uneb-2024-p1', 'pp:uneb-2024-bio'],
      is_official_qualification: false,
    },
  ],
  motivational_feedback: [
    'You have demonstrated verified mastery in 5 curriculum skills across your Senior 3 Uganda NCDC subjects.',
    'You are 2 fully passed exercises away from completing the exercise requirement for Solving Quadratic Equations.',
  ],
};

/**
 * The signed-in learner's mastery, or with a learner id that of a learner their class teacher or parent may read.
 * enabled false asks nothing, for pages anyone may open that show it only to learners.
 */
export function useLearnerMastery(subjectKey?: string, learnerId?: number, enabled = true) {
  const isMock = Boolean(mockData());
  return useQuery({
    queryKey: ['learner-mastery-intelligence', subjectKey ?? 'all', isMock, learnerId ?? 'own'],
    enabled,
    queryFn: async (): Promise<MasteryIntelligence> => {
      if (isMock) {
        if (!subjectKey) return MOCK_INTELLIGENCE;
        return {
          ...MOCK_INTELLIGENCE,
          subject_matrix: MOCK_INTELLIGENCE.subject_matrix.filter((s) => s.subject_key === subjectKey),
          topics: MOCK_INTELLIGENCE.topics.filter((t) => t.subject_key === subjectKey),
          skills: MOCK_INTELLIGENCE.skills.filter((sk) => sk.subject_key === subjectKey),
          learning_gaps: MOCK_INTELLIGENCE.learning_gaps.filter((g) => g.subject_key === subjectKey),
          recommendations: MOCK_INTELLIGENCE.recommendations.filter((r) => r.subject_key === subjectKey),
        };
      }
      const path = learnerId
        ? `/api/v1/learners/${learnerId}/mastery/`
        : subjectKey
          ? `/api/v1/learner/mastery/subjects/${encodeURIComponent(subjectKey)}/`
          : '/api/v1/learner/mastery/';
      const res = await session.fetch(new Request(`${API_URL}${path}`, { method: 'GET' }));
      if (!res.ok) {
        throw new Error(`Could not load mastery intelligence (${res.status}).`);
      }
      return (await res.json()) as MasteryIntelligence;
    },
  });
}

/**
 * The signed-in learner's learning time per day for the last month, in their time zone (GET /api/v1/learner/activity/),
 * or with a learner id that of a learner their class teacher or parent may read (GET /api/v1/learners/{id}/activity/).
 */
export function useLearnerActivity(enabled = true, learnerId?: number) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return useQuery({
    queryKey: ['learner-activity', tz, learnerId ?? 'own'],
    enabled,
    queryFn: async (): Promise<ActivityDay[]> => {
      const path = learnerId ? `/api/v1/learners/${learnerId}/activity/` : '/api/v1/learner/activity/';
      const res = await session.fetch(new Request(`${API_URL}${path}?tz=${encodeURIComponent(tz)}`, { method: 'GET' }));
      if (!res.ok) throw new Error(`Could not load the learning time (${res.status}).`);
      return ((await res.json()) as { days: ActivityDay[] }).days;
    },
  });
}
