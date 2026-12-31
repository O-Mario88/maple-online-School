/**
 * Authoritative client hooks for Maple's Collaborative Academic Intelligence APIs:
 * - Centralized idempotent learning events (POST /api/v1/learning/events/)
 * - Teacher learner effort-vs-mastery support case & interventions
 * - Parent automated "Week in Learning" report & private Send Encouragement
 * The school's cohort-safe Academic Intelligence aggregate is read by lib/school/intelligence.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';
import { useIntentKey } from '@/lib/api/use-submit';
import { mockData } from '@/lib/mock';

export interface TeacherSupportCase {
  learner_id: number;
  learner_name: string;
  academic_class: string;
  subject_name: string;
  topic_name: string;
  /** The curriculum topic's number; missing from the design's sample. */
  topic_id?: string;
  /** Null until the topic has been assessed. */
  topic_mastery_pct: number | null;
  /** Python's analysis; null while the analytics engine is unavailable. */
  support_profile: {
    situation: string;
    label: string;
    interpretation: string;
    recommended_actions: string[];
    detected_patterns: string[];
  } | null;
  analytics_pending?: boolean;
  engagement: {
    active_study_minutes: number;
    books_completed: number;
    videos_completed: number;
    videos_total: number;
    live_classes_attended: number;
    live_classes_eligible: number;
    exercises_fully_passed: number;
    exercises_required: number;
    assignments_qualifying: number;
    assignments_required: number;
    study_squad_meaningful: number;
  };
  private_notes_exposed: boolean;
}

export interface ParentWeeklyReport {
  child_id: number;
  title: string;
  academic_class: string;
  achievements: {
    books_completed: number;
    notes_studied: number;
    active_learning_minutes: number;
    videos_completed: number;
    live_classes_attended: number;
    live_classes_eligible: number;
    assignments_passed: number;
    assignments_awaiting_marking: number;
    exercises_fully_passed: number;
    past_papers_passed: number;
    study_squad_contributions: number;
    new_skills_mastered: number;
  };
  academic_improvement: {
    previous_mastery_pct: number | null;
    current_mastery_pct: number | null;
    delta_pts: number | null;
  };
  parent_message: string;
  study_squad_summary: string;
  suggested_encouragement: string;
  privacy_notice: string;
  analytics_pending?: boolean;
}

const MOCK_TEACHER_CASE: TeacherSupportCase = {
  learner_id: 202,
  learner_name: 'Daniel Okello',
  academic_class: 'Senior 3',
  subject_name: 'Physics',
  topic_name: 'Motion & Calculations',
  topic_mastery_pct: 48,
  support_profile: {
    situation: 'B',
    label: 'Strong engagement, needs targeted instructional support',
    interpretation:
      'Putting in meaningful study effort (6h 20m active time, 5/5 videos, 3/3 live classes) but struggling to apply concepts independently — needs an alternative worked explanation, not more hours alone.',
    recommended_actions: [
      'Review the learner’s incorrect exercise steps on velocity-time gradients.',
      'Deliver a focused 20-minute targeted explanation or foundational check.',
      'Assign 10 fresh independent practice questions followed by reassessment.',
    ],
    detected_patterns: [
      'High video completion (5/5) paired with partial independent exercise mastery (2/5).',
    ],
  },
  engagement: {
    active_study_minutes: 380,
    books_completed: 1,
    videos_completed: 5,
    videos_total: 5,
    live_classes_attended: 3,
    live_classes_eligible: 3,
    exercises_fully_passed: 2,
    exercises_required: 5,
    assignments_qualifying: 1,
    assignments_required: 3,
    study_squad_meaningful: 4,
  },
  private_notes_exposed: false,
};

const MOCK_PARENT_WEEKLY: ParentWeeklyReport = {
  child_id: 202,
  title: 'Daniel’s Week in Learning',
  academic_class: 'Senior 3 · Uganda NCDC',
  achievements: {
    books_completed: 1,
    notes_studied: 6,
    active_learning_minutes: 525,
    videos_completed: 9,
    live_classes_attended: 5,
    live_classes_eligible: 5,
    assignments_passed: 3,
    assignments_awaiting_marking: 1,
    exercises_fully_passed: 7,
    past_papers_passed: 2,
    study_squad_contributions: 5,
    new_skills_mastered: 3,
  },
  academic_improvement: {
    previous_mastery_pct: 66,
    current_mastery_pct: 71,
    delta_pts: 5,
  },
  parent_message:
    'Daniel has made encouraging progress in Mathematics and Biology. He is working consistently, and his teacher has recommended additional Physics practice. One submitted assignment is awaiting teacher feedback and is not yet included in mastery.',
  study_squad_summary: '5 meaningful academic contributions recorded (2 teacher-verified collaborative tasks).',
  suggested_encouragement:
    'I’m proud of the effort you’re putting into your studies, Daniel. Keep asking questions, keep practising and celebrate every improvement!',
  privacy_notice:
    'Reflects Maple activity only. Excludes private reading notes, peer Study Squad conversations, and restricted assessment answers.',
};

export function formatMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (h <= 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

/**
 * The Intervention Centre's support case for a learner. The design build shows its sample case; the real app reads the
 * learner's own record (Edwin, 17 Dec 2026: the learner intelligence figures come from the database) and never falls
 * back to the sample.
 */
export function useTeacherSupportCase(learnerId?: number) {
  const isMock = Boolean(mockData());
  return useQuery({
    queryKey: ['teacher-support-case', learnerId, isMock],
    enabled: isMock || learnerId !== undefined,
    queryFn: async (): Promise<TeacherSupportCase> => {
      if (isMock) return MOCK_TEACHER_CASE;
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/teacher/learners/${learnerId}/intelligence/`, { method: 'GET' }),
      );
      if (!res.ok) throw new Error(`Could not read the support case (${res.status}).`);
      return (await res.json()) as TeacherSupportCase;
    },
  });
}

/** What publishing an intervention really did for the learner and the parent. */
export interface PublishedIntervention {
  readonly study: string;
  readonly not_set: string;
  readonly parent_told: boolean;
}

/** The toast after an intervention is published. */
export function publishedWords(name: string, done: PublishedIntervention): string {
  const learner = done.study ? `In ${name}'s My Plan: ${done.study}` : `Kept in your record. Nothing was set for ${name}: ${done.not_set}`;
  return `${learner} ${done.parent_told ? 'Their parent was sent the summary.' : 'No parent was written to.'}`;
}

export function useCreateIntervention() {
  const intent = useIntentKey();
  const isMock = Boolean(mockData());
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      learner_id: number;
      subject_key: string;
      title: string;
      objective: string;
      support_activities: string[];
      baseline_mastery_pct: number;
      parent_summary: string;
      topic_id?: string;
    }): Promise<PublishedIntervention> => {
      if (isMock) return { study: 'Set in My Plan.', not_set: '', parent_told: true };
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/interventions/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': intent.keyFor(input) },
          body: JSON.stringify(input),
        }),
      );
      if (!res.ok) throw new Error(`Could not create intervention (${res.status}).`);
      intent.sent();
      return (await res.json()) as PublishedIntervention;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teacher-support-case'] });
    },
  });
}

/** The parent's weekly report on their child: the design's sample in the design build, the child's week otherwise. */
export function useParentWeeklyReport(childId?: number) {
  const isMock = Boolean(mockData());
  return useQuery({
    queryKey: ['parent-weekly-report', childId, isMock],
    enabled: isMock || childId !== undefined,
    queryFn: async (): Promise<ParentWeeklyReport> => {
      if (isMock) return MOCK_PARENT_WEEKLY;
      const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/parent/children/${childId}/intelligence/?tz=${tz}`, { method: 'GET' }),
      );
      if (!res.ok) throw new Error(`Could not read the weekly report (${res.status}).`);
      const body = (await res.json()) as { child_id: number; weekly_report: Omit<ParentWeeklyReport, 'child_id'> };
      return { ...body.weekly_report, child_id: body.child_id };
    },
  });
}

export function useSendEncouragement(childId?: number) {
  const isMock = Boolean(mockData());
  return useMutation({
    mutationFn: async (message: string) => {
      if (isMock) return { child_id: childId, sent: true, private: true };
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/parent/children/${childId}/encouragements/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, category: 'effort' }),
        }),
      );
      if (!res.ok) throw new Error(`Could not send encouragement (${res.status}).`);
      return res.json();
    },
  });
}
