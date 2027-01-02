/**
 * View-model helpers for the Teacher Mastery Heatmap & 1-Click Intervention Centre
 * (/teach/learners). Shared between live Go API data and sample preview data.
 */
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { bandOf, type Band } from '@/lib/bands';
import type { MasteryHeatmap } from '@/mock/teacher-learners';

import type { Pack } from './support-words';

export type HeatTier = 'darkGreen' | 'lightGreen' | 'yellow' | 'red' | 'none';
export type LearnerStatus = 'on_track' | 'needs_support' | 'at_risk' | 'no_data';
export type StatusFilter = 'all' | LearnerStatus;
export type CohortColorKey = 'blue' | 'green' | 'amber' | 'red';
export type InterventionKind = 'intervention_pack' | 'parent_update' | 'small_group' | 'check_in';

export interface CohortItem {
  readonly id: number;
  readonly title: string;
  readonly term: string;
  readonly colorKey: CohortColorKey;
  readonly studentCount: number;
  /** Its figures come from marked work, so they can't be typed. */
  readonly recorded: boolean;
}

/** One of the teacher's subject classes a new cohort may be on. */
export type ClassChoice = components['schemas']['TeacherLearnersPage']['classes'][number];

export interface LearnerGap {
  readonly topicId: number;
  readonly topic: string;
  readonly summary: string;
  readonly outcomes: readonly { readonly outcome: string; readonly level: string; readonly work: string; readonly at: string }[];
}

export interface CompetencyItem {
  readonly id: number;
  readonly slug: string;
  readonly label: string;
  readonly avg: number | null;
  readonly avgTone: 'green' | 'yellow' | 'red' | 'muted';
}

export type AvatarSource = number | { readonly uri: string };

export interface MasteryStudent {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  readonly avatar: AvatarSource | null;
  readonly scores: readonly (number | null)[];
  /** For each score, whether too little work is marked yet to judge the learner by it. */
  readonly soFar: readonly boolean[];
  readonly overall: number | null;
  readonly status: LearnerStatus;
  readonly weakestCompetency: string;
  readonly gaps: readonly LearnerGap[];
  /** What Maple would send them on their gap; null where none has shown, or in a class kept by hand. */
  readonly pack: Pack | null;
}

export interface InterventionItem {
  readonly id: number;
  readonly cohortId: number;
  readonly studentId: number;
  readonly studentName: string;
  readonly kind: InterventionKind;
  readonly summary: string;
  readonly competencyLabel: string;
  readonly groupName: string;
  readonly includeVideo: boolean;
  readonly includeQuestions: boolean;
  readonly autoAssign: boolean;
  readonly createdAt: string;
}

export interface GroupItem {
  readonly name: string;
  readonly competencyLabel: string;
  readonly studentIds: readonly number[];
  readonly studentNames: readonly string[];
  readonly updatedAt: string;
  /** The study squad it is, 0 for a list the teacher keeps by hand. */
  readonly squad: number;
}

export interface MasteryKPIs {
  readonly total: number;
  readonly onTrack: number;
  readonly needsSupport: number;
  readonly atRisk: number;
  readonly noData: number;
}

export interface MasteryViewModel {
  readonly cohorts: readonly CohortItem[];
  readonly activeCohort: CohortItem | null;
  readonly kpis: MasteryKPIs;
  readonly overallAvg: number | null;
  readonly competencies: readonly CompetencyItem[];
  readonly students: readonly MasteryStudent[];
  readonly interventions: readonly InterventionItem[];
  readonly groups: readonly GroupItem[];
  readonly classes: readonly ClassChoice[];
  /** The term a new cohort starts on. */
  readonly term: string;
}

const TIER_OF: Readonly<Record<Band, HeatTier>> = { ready: 'darkGreen', carry_on: 'lightGreen', practice: 'yellow', reteach: 'red', unknown: 'none' };

/** The heatmap's colour for a score, by the bands every page reads a result by. */
export const scoreTier = (score: number | null): HeatTier => TIER_OF[bandOf(score)];

export function statusLabel(status: LearnerStatus): string {
  switch (status) {
    case 'on_track':
      return 'On Track';
    case 'needs_support':
      return 'Needs Support';
    case 'at_risk':
      return 'At Risk';
    case 'no_data':
      return 'Not Enough Data';
  }
}

/** A learning outcome's level below Demonstrating, in words. */
export function outcomeLevelLabel(level: string): string {
  return level === 'developing' ? 'Developing' : 'Further practice recommended';
}

export function interventionKindLabel(kind: InterventionKind): string {
  switch (kind) {
    case 'intervention_pack':
      return 'Intervention Pack';
    case 'parent_update':
      return 'Parent Update';
    case 'small_group':
      return 'Small Group';
    case 'check_in':
      return 'Check-In';
  }
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function resolveAvatarUrl(raw: string): AvatarSource | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return { uri: trimmed };
  return { uri: `${API_URL.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}` };
}

export function filterStudents(
  students: readonly MasteryStudent[],
  query: string,
  status: StatusFilter,
): MasteryStudent[] {
  const q = query.trim().toLowerCase();
  return students.filter((st) => {
    if (status !== 'all' && st.status !== status) return false;
    if (!q) return true;
    return (
      st.name.toLowerCase().includes(q) ||
      st.email.toLowerCase().includes(q) ||
      st.weakestCompetency.toLowerCase().includes(q)
    );
  });
}

export function lowestCompetencies(competencies: readonly CompetencyItem[], count = 2): CompetencyItem[] {
  return [...competencies]
    .filter((c) => c.avg !== null)
    .sort((a, b) => (a.avg ?? 100) - (b.avg ?? 100))
    .slice(0, count);
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** The heatmap's fixed parts: its tick box, its learner's name and the overall score; then one column for each topic. */
const MATRIX_ENDS = 268;
const MATRIX_COLUMN = 88;
const MATRIX_LEAST = 740;

/**
 * How wide the heatmap is drawn. Left to its words, one long topic name widens every column: with a real subject's
 * fourteen topics the first score started past the edge of a phone.
 */
export const matrixWidth = (topics: number): number => Math.max(MATRIX_LEAST, MATRIX_ENDS + topics * MATRIX_COLUMN);

export function buildMatrixCsv(vm: MasteryViewModel): string {
  const headers = ['Student', ...vm.competencies.map((c) => c.label), 'Overall (%)', 'Status'];
  const rows = vm.students.map((st) => [
    st.name,
    ...vm.competencies.map((_, i) => (st.scores[i] === null || st.scores[i] === undefined ? '' : String(st.scores[i]))),
    st.overall === null ? '' : String(st.overall),
    statusLabel(st.status),
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

export function fromApi(data: components['schemas']['TeacherLearnersPage']): MasteryViewModel {
  const cohorts: CohortItem[] = data.cohorts.map((c) => ({
    id: c.id,
    title: c.title,
    term: c.term,
    colorKey: c.color_key,
    studentCount: c.student_count,
    recorded: c.recorded,
  }));
  const activeCohort: CohortItem | null = data.active_cohort
    ? {
        id: data.active_cohort.id,
        title: data.active_cohort.title,
        term: data.active_cohort.term,
        colorKey: data.active_cohort.color_key,
        studentCount: data.active_cohort.student_count,
        recorded: data.active_cohort.recorded,
      }
    : null;
  const competencies: CompetencyItem[] = data.competencies.map((c) => ({
    id: c.id,
    slug: c.slug,
    label: c.label,
    avg: c.avg ?? null,
    avgTone: c.avg_tone,
  }));
  const students: MasteryStudent[] = data.students.map((st) => ({
    id: st.id,
    name: st.name,
    email: st.email,
    avatar: resolveAvatarUrl(st.avatar_url),
    scores: st.scores.map((s) => (s === null || s === undefined ? null : s)),
    soFar: st.so_far,
    overall: st.overall ?? null,
    status: st.status,
    weakestCompetency: st.weakest_competency,
    gaps: st.gaps.map((g) => ({ topicId: g.topic_id, topic: g.topic, summary: g.summary, outcomes: g.outcomes })),
    pack: st.pack
      ? { topicId: st.pack.topic_id, topic: st.pack.topic, video: st.pack.video, videoMinutes: st.pack.video_minutes, exercise: st.pack.exercise, questions: st.pack.questions }
      : null,
  }));
  const interventions: InterventionItem[] = data.interventions.map((iv) => ({
    id: iv.id,
    cohortId: iv.cohort_id,
    studentId: iv.student_id,
    studentName: iv.student_name,
    kind: iv.kind,
    summary: iv.summary,
    competencyLabel: iv.competency_label,
    groupName: iv.group_name,
    includeVideo: iv.include_video,
    includeQuestions: iv.include_questions,
    autoAssign: iv.auto_assign,
    createdAt: iv.created_at,
  }));
  const groups: GroupItem[] = data.groups.map((g) => ({
    name: g.name,
    competencyLabel: g.competency_label,
    studentIds: g.student_ids,
    studentNames: g.student_names,
    updatedAt: g.updated_at,
    squad: g.squad,
  }));
  return {
    cohorts,
    activeCohort,
    kpis: {
      total: data.kpis.total,
      onTrack: data.kpis.on_track,
      needsSupport: data.kpis.needs_support,
      atRisk: data.kpis.at_risk,
      noData: data.kpis.no_data,
    },
    overallAvg: data.overall_avg ?? null,
    competencies,
    students,
    interventions,
    groups,
    classes: data.classes,
    term: data.term,
  };
}

export function fromMock(m: MasteryHeatmap): MasteryViewModel {
  const colors: readonly CohortColorKey[] = ['blue', 'green', 'amber', 'red'];
  const cohorts: CohortItem[] = m.myClasses.map((cl, idx) => ({
    id: idx + 1,
    title: cl.title,
    term: m.term,
    colorKey: colors[idx % colors.length],
    studentCount: idx === 0 ? m.students.length : 6,
    recorded: false,
  }));
  const competencies: CompetencyItem[] = m.competencies.map((c, idx) => ({
    id: idx + 1,
    slug: c.key,
    label: c.singleLine,
    avg: c.avg,
    avgTone: c.avgTone,
  }));
  const statusMap: Record<'On Track' | 'Needs Support' | 'At Risk', LearnerStatus> = {
    'On Track': 'on_track',
    'Needs Support': 'needs_support',
    'At Risk': 'at_risk',
  };
  const students: MasteryStudent[] = m.students.map((st, idx) => {
    let minVal = 101;
    let weakest = '';
    st.scores.forEach((sc, cIdx) => {
      if (sc < minVal) {
        minVal = sc;
        weakest = competencies[cIdx]?.label ?? '';
      }
    });
    return {
      id: idx + 1,
      name: st.name,
      email: `${st.name.toLowerCase().replace(/[^a-z]/g, '')}@maple.school`,
      avatar: st.photo,
      scores: [...st.scores],
      soFar: st.scores.map(() => false),
      overall: st.overall,
      status: statusMap[st.status],
      weakestCompetency: weakest,
      gaps: [],
      pack: null,
    };
  });
  let onTrack = 0;
  let needsSupport = 0;
  let atRisk = 0;
  for (const st of students) {
    if (st.status === 'on_track') onTrack++;
    else if (st.status === 'needs_support') needsSupport++;
    else if (st.status === 'at_risk') atRisk++;
  }
  return {
    cohorts,
    activeCohort: cohorts[0] ?? null,
    kpis: { total: students.length, onTrack, needsSupport, atRisk, noData: 0 },
    overallAvg: m.overallAvg,
    competencies,
    students,
    interventions: [],
    groups: [],
    classes: [],
    term: m.term,
  };
}
