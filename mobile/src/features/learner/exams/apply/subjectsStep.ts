/**
 * Step 3 of the exam application, Subjects (Edwin's School Connect mockup 08, approved 19 Dec 2026): the last level
 * the candidate completed, what they sit and as whom, the examination's compulsory subjects and electives as the
 * curriculum keeps them, and whether the choice is eligible. The rules come from the API with the subjects, and the
 * API checks the choice again before the draft moves on.
 */
import type { components } from '@/lib/api/schema';

export type SubjectsStepInput = components['schemas']['ExamApplicationSubjects'];
export type ExamSubject = components['schemas']['ExamSubject'];
export type AcademicHistory = SubjectsStepInput['history'];

export interface SubjectsStepData {
  applicationId: number;
  reference: string;
  editable: boolean;
  /** "UCE 2027". */
  sitting: string;
  /** "UCE (Uganda Certificate of Education)". */
  examName: string;
  year: string;
  candidateType: string;
  history: AcademicHistory;
  core: ExamSubject[];
  coreLead: string;
  electives: ExamSubject[];
  electivesLead: string;
  minElectives: number;
  maxElectives: number;
  /** The saved choice by subject code; a draft always takes the compulsory subjects. */
  chosen: string[];
}

export interface SubjectsSummary {
  core: ExamSubject[];
  electives: ExamSubject[];
  total: number;
  checks: { ok: boolean; text: string }[];
  eligible: boolean;
  /** What to change first; empty when the choice is eligible. */
  reason: string;
}

export const CANDIDATE_TYPE: Record<SubjectsStepInput['candidate_category'], string> = {
  private: 'Private candidate',
  school: 'School candidate',
  resit: 'Resit candidate',
};

function countOf(n: number): string {
  return `${n} elective subject${n === 1 ? '' : 's'}`;
}

function electivesLead(min: number, max: number): string {
  if (min === max) return `Select ${countOf(max)}.`;
  return min === 0 ? `Select up to ${countOf(max)}.` : `Select at least ${min} and at most ${countOf(max)}.`;
}

export function adaptSubjectsStep(step: SubjectsStepInput): SubjectsStepData {
  const sitting = `${step.exam} ${step.year}`;
  const missingCore = step.editable ? step.core.map((x) => x.code).filter((c) => !step.chosen.includes(c)) : [];
  return {
    applicationId: step.application,
    reference: step.reference,
    editable: step.editable,
    sitting,
    examName: `${step.exam} (${step.exam_name})`,
    year: String(step.year),
    candidateType: CANDIDATE_TYPE[step.candidate_category],
    history: step.history,
    core: step.core,
    coreLead: `All core subjects are compulsory for ${sitting}.`,
    electives: step.electives,
    electivesLead: electivesLead(step.min_electives, step.max_electives),
    minElectives: step.min_electives,
    maxElectives: step.max_electives,
    chosen: [...missingCore, ...step.chosen],
  };
}

/** Whether the learner can press an elective: one whose practical the centre can't run can only be left out. */
export function canChoose(page: SubjectsStepData, chosen: string[], subject: ExamSubject): boolean {
  return page.editable && (subject.practical !== 'unavailable' || chosen.includes(subject.code));
}

/** The choice after pressing an elective; compulsory subjects stay. */
export function chooseSubject(page: SubjectsStepData, chosen: string[], code: string): string[] {
  const subject = page.electives.find((x) => x.code === code);
  if (!subject || !canChoose(page, chosen, subject)) return chosen;
  return chosen.includes(code) ? chosen.filter((c) => c !== code) : [...chosen, code];
}

export function clearElectives(page: SubjectsStepData, chosen: string[]): string[] {
  return chosen.filter((c) => !page.electives.some((x) => x.code === c));
}

function electiveReason(n: number, min: number, max: number): string {
  if (n < min) return `Take at least ${countOf(min)}.`;
  return n > max ? `Take ${countOf(max)} at most: leave out ${n - max}.` : '';
}

/** What the centre has said of its practicals; nothing when none of the subjects has one it has answered for. */
function practicalCheck(taken: readonly { practical: string }[], problem: string, missing: number): SubjectsSummary['checks'] {
  if (missing > 0) return [{ ok: false, text: problem }];
  return taken.some((x) => x.practical === 'available') ? [{ ok: true, text: 'Practical arrangements are available for all practical subjects.' }] : [];
}

export function subjectsSummary(page: SubjectsStepData, chosen: string[]): SubjectsSummary {
  const core = page.core.filter((x) => chosen.includes(x.code));
  const electives = page.electives.filter((x) => chosen.includes(x.code));
  const taken = [...core, ...electives];
  const { minElectives: min, maxElectives: max } = page;
  const coreOk = core.length === page.core.length;
  const electivesOk = electives.length >= min && electives.length <= max;
  const noLab = taken.filter((x) => x.practical === 'unavailable').map((x) => x.name);
  const noLabText = `Your centre can't run the practical for ${noLab.join(', ')}.`;
  const range = `${electives.length} (${min} – ${max})`;
  const checks = [
    { ok: true, text: `${page.sitting} is open to ${page.candidateType.toLowerCase()}s.` },
    { ok: coreOk, text: `Core subjects selected: ${core.length} / ${page.core.length}.` },
    ...(page.electives.length > 0
      ? [{ ok: electivesOk, text: electivesOk ? `Elective subjects within allowed range: ${range}.` : `Elective subjects outside the allowed range: ${range}.` }]
      : []),
    ...practicalCheck(taken, noLabText, noLab.length),
  ];
  const reason = (coreOk ? '' : 'Take every core subject.') || electiveReason(electives.length, min, max) || (noLab.length > 0 ? noLabText : '');
  return { core, electives, total: taken.length, checks, eligible: checks.every((c) => c.ok), reason };
}

/** The last completed level, as the application's academic details store it. */
export function historyPatch(h: AcademicHistory): Record<'completed_level' | 'completed_year' | 'completed_result', string> {
  return { completed_level: h.level.trim(), completed_year: h.year.trim(), completed_result: h.result.trim() };
}
