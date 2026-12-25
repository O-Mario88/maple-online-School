/**
 * The leadership parts under the Academic Structure: curriculum delivery, the Academic Intelligence Centre, the
 * co-curricular programme and guidance and counselling. Pure wording over the API's answers; the Go API and Python
 * count, and nothing here does arithmetic of its own beyond rounding a percentage for display.
 */
import type { components } from '@/lib/api/schema';
import type { ClassDelivery, SchoolDelivery } from '@/lib/curriculum/delivery';
import { type CoProgramme, unplacedLine } from '@/lib/school/cocurricular';
import { type CounselSummary, dueLine, summaryLine } from '@/lib/school/counselling';

export type Intelligence = components['schemas']['InstitutionIntelligence'];
type CohortRow = Intelligence['class_subject_breakdown'][number];

/** What the page draws under the structure. A part the person may not read, or that has not loaded, is left out. */
export interface Leadership {
  delivery?: SchoolDelivery;
  intelligence?: Intelligence;
  programme?: CoProgramme;
  counselling?: CounselSummary;
  /** The parts that could not be read, by name, so the page says so. */
  failed?: readonly string[];
}

/** What each part's controls do. A control with nothing to do is not drawn. */
export interface LeadershipActions {
  /** Opens a class's delivery, topic by topic. */
  openClass?: (classId: number) => void;
  manageProgramme?: () => void;
  /** Opens who counsels at the school, to name a teacher or take one off. */
  manageCounsellors?: () => void;
  /** Reads the failed parts again. */
  retry?: () => void;
}

/** "Could not load curriculum delivery and the counselling counts." */
export function failedLine(failed: readonly string[]): string {
  if (failed.length === 0) return '';
  const list = failed.length === 1 ? failed[0] : `${failed.slice(0, -1).join(', ')} and ${failed[failed.length - 1]}`;
  return `Could not load ${list}.`;
}

export const NOT_ASSESSED = 'Not yet assessed';
const DEFAULT_MIN_COHORT = 5;

const percent = (n: number) => `${Math.round(n)}%`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const minCohort = (i: Intelligence) => i.privacy_boundary.min_cohort_size || DEFAULT_MIN_COHORT;

export interface Kpi {
  label: string;
  value: string;
  note: string;
}

/** The centre's headline figures. While Python has not answered there are none, so nothing is invented. */
export function intelligenceKpis(i: Intelligence): Kpi[] {
  if (i.analytics_pending) return [];
  const assessed = i.learners_with_sufficient_evidence ?? 0;
  const plans = i.active_interventions ?? 0;
  const improved = i.interventions_showing_improvement ?? 0;
  return [
    { label: 'Learners', value: String(i.enrolled_learners), note: 'In the school’s subject classes' },
    { label: 'Evidence coverage', value: `${assessed} of ${i.enrolled_learners}`, note: 'Learners with enough assessed work' },
    {
      label: 'Average mastery',
      value: i.average_mastery_pct == null ? NOT_ASSESSED : percent(i.average_mastery_pct),
      note: i.average_mastery_pct == null ? 'No learner has enough assessed work yet' : `Across the ${plural(assessed, 'learner')} assessed`,
    },
    {
      label: 'Attendance',
      value: i.average_attendance_pct == null ? 'No register yet' : percent(i.average_attendance_pct),
      note: 'Lessons attended this term',
    },
    { label: 'Support plans', value: String(plans), note: improved ? `${improved} showing improvement` : 'None showing improvement yet' },
  ];
}

/** Why a class and subject has no average, or the average itself. Missing evidence is never shown as zero. */
function masteryCell(r: CohortRow, min: number): string {
  if (r.cohort_suppressed) return r.enrolled_count < min ? `Fewer than ${min} learners` : `Fewer than ${min} assessed`;
  return r.average_mastery_pct == null ? NOT_ASSESSED : percent(r.average_mastery_pct);
}

export const INTELLIGENCE_COLUMNS = ['Class', 'Subject', 'Learners', 'Assessed', 'Average mastery', 'Support plans'] as const;

/** One row for each class level and subject: its learners, how many are assessed, their average and support plans. */
export function intelligenceRows(i: Intelligence): string[][] {
  const min = minCohort(i);
  return i.class_subject_breakdown.map((r) => [r.class_name, r.subject_name, String(r.enrolled_count), `${r.assessed_count} of ${r.enrolled_count}`, masteryCell(r, min), String(r.active_interventions)]);
}

/** Said under the centre: who is counted and what is withheld. */
export function intelligenceNote(i: Intelligence): string {
  if (i.analytics_pending) return `Maple’s analytics service is not answering, so no figure is shown. ${plural(i.enrolled_learners, 'learner is', 'learners are')} in the school’s subject classes.`;
  const min = minCohort(i);
  return `Only this school’s own learners are counted; independent Maple learners are never included. A learner without enough assessed work is counted as not yet assessed, never as zero, and a class and subject with fewer than ${min} learners, or fewer than ${min} assessed, shows no average.`;
}

/** "S3 · Biology · Ms. Nambasa · 4 learners", above a class's delivery. */
export function classDeliveryLine(c: ClassDelivery): string {
  return [c.level_name, c.subject_name || 'Every subject on its level', c.teacher || 'No class teacher', plural(c.learners, 'learner')].filter(Boolean).join(' · ');
}

/** How many learners belong to no activity, under the programme. */
export function programmeLine(p: CoProgramme): string {
  return unplacedLine(p);
}

/** Counselling as its leaders may read it: counts, then each follow-up due by counsellor and day. Never a learner. */
export function counsellingLines(s: CounselSummary): string[] {
  return [summaryLine(s), ...s.follow_ups.map(dueLine)];
}

export const COUNSELLING_NOTE = 'Leaders see counts and follow-ups due only. What is said in a session, and with whom, stays with its counsellor.';
export const PROGRAMME_NOTE = 'Activities after lessons, their patrons, the classes they are open to and when they meet.';
