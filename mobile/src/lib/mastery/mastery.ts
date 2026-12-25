/**
 * Authoritative client types and display helpers for Maple's Python-Powered
 * Academic Mastery, Skill Tree, Learning Progress & Personalized Intelligence Engine.
 *
 * IMPORTANT (§79 & §98): Frontend applications NEVER compute authoritative mastery
 * independently — they render exact policy-versioned calculations returned by Go/Python.
 */
import type { BadgeTone } from '@/components/ui/primitives';

export type MasteryStatus =
  | 'not_yet_assessed'
  | 'getting_started'
  | 'foundational'
  | 'developing'
  | 'proficient'
  | 'mastery_evidence_incomplete'
  | 'mastered'
  | 'review_recommended';

export type EvidenceSufficiency =
  | 'sufficient'
  | 'insufficient'
  | 'more_assessment_evidence_needed'
  | 'awaiting_marking'
  | 'practical_unverified';

export interface ComponentBreakdown {
  required: number;
  published: number;
  attempted: number;
  completed: number;
  awaiting_marking: number;
  passed_ordinary: number;
  qualifying_mastery: number;
  optional_completed: number;
  optional_qualifying: number;
  mastery_pct: number | null;
  completion_pct: number | null;
  average_score_pct: number | null;
}

export interface SkillMasteryNode {
  learner_id: string;
  skill_id: string;
  subject_key: string;
  subject_name: string;
  topic_id: string;
  topic_name: string;
  term: string;
  title: string;
  curriculum_version: string;
  policy_id: string;
  policy_version: number;
  assignments: ComponentBreakdown;
  exercises: ComponentBreakdown;
  past_papers: ComponentBreakdown;
  weighted_mastery_score: number | null;
  display_mastery_pct: number | null;
  status: MasteryStatus;
  evidence_sufficiency: EvidenceSufficiency;
  practical_required: boolean;
  practical_verified: boolean;
  qualification_reasons: string[];
  calculation_explanation: string;
  source_evidence_ids: string[];
  latest_evidence_date: string | null;
  calculated_at: string;
  recommended_next_action: string;
  missed_concepts: string[];
}

export interface SubjectMatrixRow {
  subject_key: string;
  subject_name: string;
  academic_class: string;
  assignment_mastery_pct: number | null;
  exercise_mastery_pct: number | null;
  past_paper_mastery_pct: number | null;
  overall_mastery_pct: number | null;
  evidence_coverage_pct: number;
  total_skills: number;
  mastered_skills: number;
  developing_skills: number;
  unassessed_skills: number;
  incomplete_evidence_skills: number;
  practical_verified_count: number;
  practical_required_count: number;
  status: MasteryStatus;
  next_recommended_topic: string;
}

export interface TopicHeatmapCell {
  topic_id: string;
  topic_name: string;
  term: string;
  subject_key: string;
  total_skills: number;
  assessed_skills: number;
  mastered_skills: number;
  assessed_coverage_pct: number;
  weighted_mastery_score: number | null;
  status: MasteryStatus;
  /** What the marked work comes to so far, where too little is published on the topic for a score. */
  score_so_far?: number | null;
}

export interface LearningGapItem {
  gap_id: string;
  skill_id: string;
  subject_key: string;
  subject_name: string;
  topic_id: string;
  topic_name: string;
  category: string;
  severity: 'high' | 'medium' | 'low';
  summary: string;
  supporting_evidence_ids: string[];
  prerequisite_recommendations: string[];
}

export interface ExplainableRec {
  rec_id: string;
  skill_id: string;
  subject_key: string;
  subject_name: string;
  topic_id: string;
  topic_name: string;
  priority: number;
  why: string;
  evidence_summary: string;
  steps: string[];
  how_to_demonstrate_improvement: string;
  primary_action: 'notes' | 'video' | 'exercise' | 'assignment' | 'past_paper' | 'practical';
  estimated_minutes: number;
  /** What to do, and the page that opens it. */
  title?: string;
  link?: string;
  /** The outcome it is about; without one it is about the topic. */
  outcome_id?: number;
}

export interface ExaminationReadiness {
  level: string;
  label: string;
  past_paper_pass_rate_pct: number | null;
  topic_coverage_pct: number;
  practical_readiness_pct: number | null;
  authentic_papers_passed: number;
  topic_sets_passed: number;
  summary: string;
}

export interface MasteryIndicators {
  learning_engagement: {
    active_study_days: number;
    learning_sessions: number;
    study_minutes: number;
    videos_watched: number;
    books_opened: number;
    lessons_attended: number;
    note: string;
  };
  curriculum_coverage: {
    topics_explored: number;
    total_topics: number;
    coverage_pct: number;
  };
  assessment_completion: {
    assignments_submitted: number;
    assignments_required: number;
    assignments_awaiting_marking: number;
    assignments_qualifying: number;
    exercises_completed: number;
    exercises_required: number;
    exercises_fully_passed: number;
    past_papers_completed: number;
    past_papers_required: number;
    past_papers_passed: number;
  };
  academic_mastery: {
    overall_pct: number | null;
    mastered_skills: number;
    total_skills: number;
    assessed_coverage_pct: number;
  };
  learning_improvement: {
    average_delta_pct: number;
    improved_skills: number;
  };
  examination_readiness: ExaminationReadiness;
}

export interface WeeklyPriority {
  item_id: string;
  skill_id: string;
  subject_key: string;
  subject_name: string;
  topic_name: string;
  objective: string;
  action_type: string;
  estimated_minutes: number;
  priority: 'high' | 'medium' | 'normal';
  reason: string;
  counts_toward_mastery: boolean;
}

export interface VerifiedAchievement {
  achievement_id: string;
  title: string;
  category: string;
  description: string;
  evidence_ids: string[];
  is_official_qualification: boolean;
}

/** A day's learning time from GET /api/v1/learner/activity/, in minutes of each kind. */
export interface ActivityDay {
  date: string;
  video_minutes: number;
  practice_minutes: number;
  assignment_minutes: number;
  live_minutes: number;
  reading_minutes: number;
}

export interface MasteryIntelligence {
  learner_id: string;
  analytics_engine?: string;
  analytics_pending?: boolean;
  notice?: string;
  policy: {
    policy_id: string;
    version: number;
    assignment_weight: number;
    exercise_weight: number;
    past_paper_weight: number;
    assignment_mastery_threshold: number;
    past_paper_mastery_threshold: number;
    overall_mastery_threshold: number;
  };
  calculated_at?: string;
  indicators?: MasteryIndicators;
  subject_matrix: SubjectMatrixRow[];
  topics: TopicHeatmapCell[];
  skills: SkillMasteryNode[];
  learning_gaps: LearningGapItem[];
  recommendations: ExplainableRec[];
  weekly_priorities: WeeklyPriority[];
  achievements: VerifiedAchievement[];
  motivational_feedback?: string[];
}

export function statusDisplay(status: MasteryStatus): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'mastered':
      return { label: 'Mastered', tone: 'good' };
    case 'proficient':
      return { label: 'Proficient', tone: 'accent' };
    case 'developing':
      return { label: 'Developing', tone: 'info' };
    case 'foundational':
      return { label: 'Foundational', tone: 'warning' };
    case 'getting_started':
      return { label: 'Getting started', tone: 'neutral' };
    case 'mastery_evidence_incomplete':
      return { label: 'Evidence incomplete', tone: 'warning' };
    case 'review_recommended':
      return { label: 'Review recommended', tone: 'warning' };
    default:
      return { label: 'Not yet assessed', tone: 'neutral' };
  }
}

export function gapCategoryLabel(category: string): string {
  const map: Record<string, string> = {
    foundational_knowledge_gap: 'Foundational prerequisite',
    conceptual_understanding_gap: 'Conceptual understanding',
    calculation_accuracy_gap: 'Calculation accuracy',
    application_gap: 'Real-life application',
    problem_solving_gap: 'Problem-solving',
    practical_competency_gap: 'Practical competency',
    insufficient_assessment_evidence: 'More evidence needed',
    revision_recommended: 'Retention review',
  };
  return map[category] ?? 'Learning gap';
}

export function formatPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${Math.round(v)}%`;
}
