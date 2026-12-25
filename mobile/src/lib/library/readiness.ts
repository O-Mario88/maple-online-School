/**
 * The library's view of the learner's Skill Tree and exam readiness (Edwin's audit, P2): each subject's skills mastered,
 * weakest first, and the analytics service's separate exam readiness measure. The figures are the Python service's;
 * the library only picks and orders them.
 */
import type { MasteryIntelligence } from '@/lib/mastery/mastery';

export interface SubjectSkills {
  key: string;
  name: string;
  mastered: number;
  total: number;
  /** The topic the Skill Tree suggests next ("" when none). */
  next: string;
  /** Whether the library has books in the subject, so the row can narrow Explore books to them. */
  inLibrary: boolean;
}

export interface Readiness {
  label: string;
  summary: string;
  /** Per cent of syllabus topics covered, rounded. */
  coverage: number;
  /** Per cent of past papers passed, rounded, or null before any. */
  passRate: number | null;
}

export interface SkillsSummary {
  readiness?: Readiness;
  subjects: SubjectSkills[];
}

/** The most subjects the library lists; the Skill Tree has the rest. */
const MAX_SUBJECTS = 6;

const share = (s: SubjectSkills) => s.mastered / s.total;

interface Counted {
  key: string;
  name: string;
  mastered: number;
  total: number;
  next: string;
}

/**
 * Each subject's skills: the service's subject matrix, or, in the stored snapshot served while the service catches up
 * (skills only), counted from the skills that name their subject.
 */
function counted(report: MasteryIntelligence): Counted[] {
  if (report.subject_matrix.length > 0) {
    return report.subject_matrix.map((r) => ({ key: r.subject_key, name: r.subject_name, mastered: r.mastered_skills, total: r.total_skills, next: r.next_recommended_topic ?? '' }));
  }
  const bySubject = new Map<string, Counted>();
  for (const sk of report.skills) {
    if (!sk.subject_name) continue;
    const was = bySubject.get(sk.subject_key) ?? { key: sk.subject_key, name: sk.subject_name, mastered: 0, total: 0, next: '' };
    bySubject.set(sk.subject_key, { ...was, total: was.total + 1, mastered: was.mastered + (sk.status === 'mastered' ? 1 : 0) });
  }
  return [...bySubject.values()];
}

/** What the library shows of the report, or undefined when there is nothing to show yet. */
export function skillsSummary(report: MasteryIntelligence | undefined, librarySubjects: readonly string[]): SkillsSummary | undefined {
  if (!report) return undefined;
  const known = new Set(librarySubjects.map((s) => s.trim().toLowerCase()));
  const subjects = counted(report)
    .filter((r) => r.total > 0)
    .map((r) => ({ ...r, inLibrary: known.has(r.name.trim().toLowerCase()) }))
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
