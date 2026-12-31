/**
 * The learner's skills and exam readiness on My Plan (Edwin, 25 Dec 2026: "on my plan page not the library page"): each
 * subject's skills mastered, weakest first, and the analytics service's separate exam readiness measure. The figures
 * are the Python service's; the page only picks and orders them.
 */
import type { MasteryIntelligence } from './mastery';

export interface SubjectSkills {
  key: string;
  name: string;
  mastered: number;
  total: number;
  /** The topic the Skill Tree suggests next ("" when none). */
  next: string;
}

export interface Readiness {
  label: string;
  summary: string;
  /** Per cent of the learner's topics with assessed work, rounded. */
  coverage: number;
  /** Per cent of the past papers their skills require that are passed, rounded; null where none is required. */
  passRate: number | null;
}

export interface SkillsSummary {
  readiness?: Readiness;
  subjects: SubjectSkills[];
}

/** The most subjects the plan lists; the Skill Tree has the rest. */
const MAX_SUBJECTS = 6;

const share = (s: SubjectSkills) => s.mastered / s.total;

/**
 * Each subject's skills: the service's subject matrix, or, in the stored snapshot served while the service catches up
 * (skills only), counted from the skills that name their subject.
 */
function counted(report: MasteryIntelligence): SubjectSkills[] {
  if (report.subject_matrix.length > 0) {
    return report.subject_matrix.map((r) => ({ key: r.subject_key, name: r.subject_name, mastered: r.mastered_skills, total: r.total_skills, next: r.next_recommended_topic ?? '' }));
  }
  const bySubject = new Map<string, SubjectSkills>();
  for (const sk of report.skills) {
    if (!sk.subject_name) continue;
    const was = bySubject.get(sk.subject_key) ?? { key: sk.subject_key, name: sk.subject_name, mastered: 0, total: 0, next: '' };
    bySubject.set(sk.subject_key, { ...was, total: was.total + 1, mastered: was.mastered + (sk.status === 'mastered' ? 1 : 0) });
  }
  return [...bySubject.values()];
}

const named = (s: string) => s.trim().toLowerCase();

/**
 * What the plan shows of the report, or undefined when there is nothing to show yet. A subject in `planned` already has
 * its next focus in the plan's own table, so it isn't given a second one here.
 */
export function skillsSummary(report: MasteryIntelligence | undefined, planned: readonly string[] = []): SkillsSummary | undefined {
  if (!report) return undefined;
  const shown = new Set(planned.map(named));
  const subjects = counted(report)
    .filter((r) => r.total > 0)
    .map((r) => (shown.has(named(r.name)) ? { ...r, next: '' } : r))
    .sort((a, b) => share(a) - share(b))
    .slice(0, MAX_SUBJECTS);
  const exam = report.indicators?.examination_readiness;
  const readiness: Readiness | undefined = exam
    ? {
        label: exam.label,
        summary: exam.summary,
        coverage: Math.round(exam.topic_coverage_pct),
        passRate: exam.past_paper_pass_rate_pct == null ? null : Math.round(exam.past_paper_pass_rate_pct),
      }
    : undefined;
  if (!readiness && subjects.length === 0) return undefined;
  return readiness ? { readiness, subjects } : { subjects };
}
